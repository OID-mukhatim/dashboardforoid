-- A) tighten existing role checks
DO $d$ DECLARE f record; def text; BEGIN
  FOR f IN SELECT * FROM (VALUES
    ('public.commit_perf_import(text,integer,uuid,jsonb,boolean,text)', 'private.can_edit_org(p_org)'),
    ('public.perf_plan_status_guard()', 'private.has_role(auth.uid(),''admin''::app_role)'),
    ('public.perf_formula_metadata_guard()', 'private.can_edit_org(private.perf_plan_org(NEW.plan_id))'),
    ('public.mutate_perf_kpis(uuid,text,jsonb)', 'private.can_edit_org(private.perf_plan_org(p_plan))'),
    ('public.perf_correct(uuid,text,text,uuid,text,jsonb,text)', 'private.has_role(auth.uid(),''admin''::app_role)'),
    ('public.save_fin_report(jsonb,text)', 'private.can_edit_org(p_data->>''org_id'')'),
    ('public.resolve_partner_review(uuid,jsonb,boolean)', 'private.has_role(auth.uid(),''admin''::app_role)'),
    ('public.write_partnership_row(text,jsonb)', 'private.has_role(auth.uid(),''admin''::app_role)')
  ) v(sig, repl) LOOP
    def := pg_get_functiondef(f.sig::regprocedure);
    def := regexp_replace(def, 'private\.has_role\(auth\.uid\(\),\s*''developer''(::(public\.)?app_role)?\)', f.repl, 'g');
    EXECUTE def;
  END LOOP;
END $d$;
-- formula approval is admin-only
DO $d$ DECLARE def text; BEGIN
  def := pg_get_functiondef('public.perf_formula_metadata_guard()'::regprocedure);
  def := replace(def, 'IF NEW.calc_formula_status=''approved'' THEN', 'IF NEW.calc_formula_status=''approved'' THEN IF NOT private.has_role(auth.uid(),''admin''::app_role) THEN RAISE EXCEPTION ''الاعتماد للمسؤول فقط''; END IF;');
  EXECUTE def;
END $d$;

-- B) tables
CREATE TABLE public.import_batches(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), upload_type text NOT NULL, org_id text REFERENCES public.organizations(id),
  file_name text, file_hash text, upload_id uuid REFERENCES public.uploads(id) ON DELETE SET NULL,
  imported_by uuid DEFAULT auth.uid(), at timestamptz NOT NULL DEFAULT now(),
  accepted_rows int NOT NULL DEFAULT 0, rejected_rows int NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','reverted','approved')));
CREATE TABLE public.submissions(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  module text NOT NULL DEFAULT 'partnerships' CHECK (module IN ('partnerships')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','returned','reviewed','approved')),
  origin text NOT NULL CHECK (origin IN ('org','office')), import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE SET NULL,
  created_by uuid DEFAULT auth.uid(), submitted_by uuid, submitted_at timestamptz, reviewed_by uuid, reviewed_at timestamptz,
  approved_by uuid, approved_at timestamptz, returned_by uuid, returned_at timestamptz, return_note text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX submissions_one_open ON public.submissions(org_id, module, origin) WHERE status IN ('draft','returned');
CREATE TABLE public.submission_items(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  table_name text NOT NULL CHECK (table_name IN ('partners','partnerships','partnership_followups','partnership_results','partnership_assessments')),
  record_id uuid, new_id uuid, action text NOT NULL CHECK (action IN ('insert','update')),
  payload jsonb NOT NULL DEFAULT '{}', base_values jsonb NOT NULL DEFAULT '{}', base_updated_at timestamptz,
  item_note text, conflict boolean NOT NULL DEFAULT false, import_batch_id uuid REFERENCES public.import_batches(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX submission_items_sub ON public.submission_items(submission_id);
CREATE TABLE public.notifications(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, type text NOT NULL, title text NOT NULL,
  body text, link text, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX notifications_user ON public.notifications(user_id, created_at DESC);

GRANT SELECT ON public.import_batches, public.submissions, public.submission_items TO authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.import_batches, public.submissions, public.submission_items, public.notifications TO service_role;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.submission_visible(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT private.is_office() OR (private.my_role()='developer' AND private.is_test_org(p_org)) OR (private.my_role() IN ('org_manager','org_entry') AND p_org=private.my_org())
$$;
GRANT EXECUTE ON FUNCTION private.submission_visible(text) TO authenticated;
CREATE POLICY acc_read ON public.submissions FOR SELECT TO authenticated USING (private.submission_visible(org_id));
CREATE POLICY acc_read ON public.submission_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.submissions s WHERE s.id=submission_id AND private.submission_visible(s.org_id)));
CREATE POLICY acc_read ON public.import_batches FOR SELECT TO authenticated USING (private.is_office() OR (private.my_role()='developer' AND private.is_test_org(org_id)) OR (imported_by=auth.uid() AND private.is_active_user()));
CREATE POLICY acc_own ON public.notifications FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY acc_own_update ON public.notifications FOR UPDATE TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());

CREATE TRIGGER audit_submissions AFTER INSERT OR UPDATE OR DELETE ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();
CREATE TRIGGER audit_import_batches AFTER INSERT OR UPDATE OR DELETE ON public.import_batches FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- C) helpers
CREATE OR REPLACE FUNCTION private.notify(p_roles public.app_role[], p_org text, p_type text, p_title text, p_body text, p_link text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  INSERT INTO public.notifications(user_id,type,title,body,link)
  SELECT user_id,p_type,p_title,p_body,p_link FROM public.user_roles
  WHERE role = ANY(p_roles) AND is_active AND (expires_at IS NULL OR expires_at>now()) AND (p_org IS NULL OR org_id=p_org)
$$;
CREATE OR REPLACE FUNCTION private.notify_requester(s public.submissions, p_type text, p_title text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF s.origin='org' THEN PERFORM private.notify(ARRAY['org_manager','org_entry']::public.app_role[], s.org_id, p_type, p_title, s.org_id, '/portal');
  ELSIF s.created_by IS NOT NULL THEN INSERT INTO public.notifications(user_id,type,title,body,link) VALUES (s.created_by,p_type,p_title,s.org_id,'/submissions/'||s.id); END IF;
END $$;
CREATE OR REPLACE FUNCTION private.can_stage(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role() WHEN 'admin' THEN true WHEN 'staff' THEN true WHEN 'developer' THEN private.is_test_org(p_org)
    WHEN 'org_manager' THEN p_org=private.my_org() WHEN 'org_entry' THEN p_org=private.my_org() ELSE false END
$$;
CREATE OR REPLACE FUNCTION private.can_handle_sub(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT private.is_office() OR (private.my_role()='developer' AND private.is_test_org(p_org))
$$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;

-- D) staging
CREATE OR REPLACE FUNCTION public.stage_submission_item(p_org text, p_table text, p_row jsonb, p_batch uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_origin text; v_sub public.submissions; v_live jsonb; v_id uuid; v_item public.submission_items; v_payload jsonb; v_base jsonb; v_porg text; k text;
BEGIN
  IF NOT private.can_stage(p_org) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_table NOT IN ('partners','partnerships','partnership_followups','partnership_results','partnership_assessments') THEN RAISE EXCEPTION 'invalid_table'; END IF;
  v_origin := CASE WHEN private.my_role() IN ('org_manager','org_entry') THEN 'org' ELSE 'office' END;
  v_payload := p_row - ARRAY['id','created_at','updated_at','review_flags','code','legacy_code'];
  IF v_payload = '{}'::jsonb THEN RAISE EXCEPTION 'no_values'; END IF;
  v_id := nullif(p_row->>'id','')::uuid;
  IF v_id IS NOT NULL THEN EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1', p_table) USING v_id INTO v_live; END IF;

  -- open draft for this org/module/origin (lock while at the office)
  SELECT * INTO v_sub FROM public.submissions WHERE org_id=p_org AND module='partnerships' AND origin=v_origin AND status IN ('draft','returned') FOR UPDATE;
  IF v_sub.id IS NULL THEN
    IF EXISTS (SELECT 1 FROM public.submissions WHERE org_id=p_org AND module='partnerships' AND origin=v_origin AND status IN ('submitted','reviewed')) THEN
      RAISE EXCEPTION 'submission_at_office'; END IF;
    INSERT INTO public.submissions(org_id,module,origin,import_batch_id) VALUES (p_org,'partnerships',v_origin,p_batch) RETURNING * INTO v_sub;
  END IF;

  -- ownership checks
  IF p_table='partnerships' THEN
    IF v_live IS NOT NULL AND v_live->>'org_id' IS DISTINCT FROM p_org THEN RAISE EXCEPTION 'forbidden_record'; END IF;
    IF v_payload ? 'org_id' AND v_payload->>'org_id' IS DISTINCT FROM p_org THEN RAISE EXCEPTION 'forbidden_record'; END IF;
    IF v_live IS NULL THEN v_payload := v_payload || jsonb_build_object('org_id',p_org); END IF;
  ELSIF p_table='partners' THEN
    IF v_live IS NOT NULL AND private.my_role() IN ('org_manager','org_entry') AND NOT private.partner_in_my_org(v_id)
       AND NOT EXISTS (SELECT 1 FROM public.submission_items i WHERE i.submission_id=v_sub.id AND i.table_name='partnerships' AND i.payload->>'partner_id'=v_id::text) THEN
      RAISE EXCEPTION 'forbidden_record'; END IF;
  ELSE
    v_porg := private.partnership_org(coalesce(nullif(v_payload->>'partnership_id','')::uuid, nullif(v_live->>'partnership_id','')::uuid));
    IF v_porg IS NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.submission_items i WHERE i.submission_id=v_sub.id AND i.table_name='partnerships' AND i.new_id::text=coalesce(v_payload->>'partnership_id',v_live->>'partnership_id')) THEN
        RAISE EXCEPTION 'forbidden_record'; END IF;
    ELSIF v_porg <> p_org THEN RAISE EXCEPTION 'forbidden_record'; END IF;
    IF v_live IS NOT NULL AND v_payload ? 'partnership_id' AND v_payload->>'partnership_id' IS DISTINCT FROM v_live->>'partnership_id' THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  END IF;

  IF v_live IS NOT NULL THEN
    SELECT * INTO v_item FROM public.submission_items WHERE submission_id=v_sub.id AND table_name=p_table AND record_id=v_id;
    v_base := '{}';
    FOR k IN SELECT jsonb_object_keys(v_payload) LOOP
      IF v_item.id IS NULL OR NOT (v_item.base_values ? k) THEN v_base := v_base || jsonb_build_object(k, v_live->k); END IF;
    END LOOP;
    IF v_item.id IS NULL THEN
      INSERT INTO public.submission_items(submission_id,table_name,record_id,action,payload,base_values,base_updated_at,import_batch_id)
      VALUES (v_sub.id,p_table,v_id,'update',v_payload,v_base,(v_live->>'updated_at')::timestamptz,p_batch) RETURNING * INTO v_item;
    ELSE
      UPDATE public.submission_items SET payload=payload||v_payload, base_values=base_values||v_base, conflict=false, updated_at=now(), import_batch_id=coalesce(p_batch,import_batch_id)
      WHERE id=v_item.id RETURNING * INTO v_item;
    END IF;
  ELSE
    v_id := coalesce(v_id, gen_random_uuid());
    SELECT * INTO v_item FROM public.submission_items WHERE submission_id=v_sub.id AND table_name=p_table AND new_id=v_id;
    IF v_item.id IS NULL THEN
      INSERT INTO public.submission_items(submission_id,table_name,new_id,action,payload,import_batch_id)
      VALUES (v_sub.id,p_table,v_id,'insert',v_payload,p_batch) RETURNING * INTO v_item;
    ELSE
      UPDATE public.submission_items SET payload=payload||v_payload, updated_at=now() WHERE id=v_item.id RETURNING * INTO v_item;
    END IF;
  END IF;
  UPDATE public.submissions SET updated_at=now() WHERE id=v_sub.id;
  RETURN v_item.id;
END $$;

CREATE OR REPLACE FUNCTION public.discard_submission_item(p_item uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions;
BEGIN
  SELECT s2.* INTO s FROM public.submissions s2 JOIN public.submission_items i ON i.submission_id=s2.id WHERE i.id=p_item FOR UPDATE OF s2;
  IF s.id IS NULL OR NOT private.can_stage(s.org_id) OR s.status NOT IN ('draft','returned') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF (s.origin='org') <> (private.my_role() IN ('org_manager','org_entry')) THEN RAISE EXCEPTION 'forbidden'; END IF;
  DELETE FROM public.submission_items WHERE id=p_item;
END $$;

-- E) transitions
CREATE OR REPLACE FUNCTION public.submit_submission(p_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('draft','returned') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.submission_items WHERE submission_id=p_id) THEN RAISE EXCEPTION 'empty_submission'; END IF;
  IF s.origin='org' THEN
    IF NOT (private.my_role()='org_manager' AND s.org_id=private.my_org()) THEN RAISE EXCEPTION 'forbidden'; END IF;
    UPDATE public.submissions SET status='submitted', submitted_by=auth.uid(), submitted_at=now(), updated_at=now() WHERE id=p_id;
    PERFORM private.notify(ARRAY['admin','staff']::public.app_role[], NULL, 'submission_submitted', 'submission_submitted', s.org_id, '/submissions/'||p_id);
    IF private.is_test_org(s.org_id) THEN PERFORM private.notify(ARRAY['developer']::public.app_role[], NULL, 'submission_submitted', 'submission_submitted', s.org_id, '/submissions/'||p_id); END IF;
    RETURN 'submitted';
  END IF;
  IF NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.submissions SET status='reviewed', submitted_by=auth.uid(), submitted_at=now(), reviewed_by=auth.uid(), reviewed_at=now(), updated_at=now() WHERE id=p_id;
  PERFORM private.notify(ARRAY['admin']::public.app_role[], NULL, 'submission_reviewed', 'submission_reviewed', s.org_id, '/submissions/'||p_id);
  RETURN 'reviewed';
END $$;

CREATE OR REPLACE FUNCTION public.review_submission(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status<>'submitted' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.submissions SET status='reviewed', reviewed_by=auth.uid(), reviewed_at=now(), updated_at=now() WHERE id=p_id;
  PERFORM private.notify(ARRAY['admin']::public.app_role[], NULL, 'submission_reviewed', 'submission_reviewed', s.org_id, '/submissions/'||p_id);
END $$;

CREATE OR REPLACE FUNCTION public.return_submission(p_id uuid, p_note text, p_item_notes jsonb DEFAULT '{}') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions; k text;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF s.status='submitted' AND NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF s.status='reviewed' AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF length(btrim(coalesce(p_note,'')))=0 THEN RAISE EXCEPTION 'return_note_required'; END IF;
  IF EXISTS (SELECT 1 FROM public.submissions WHERE org_id=s.org_id AND module=s.module AND origin=s.origin AND status IN ('draft','returned') AND id<>p_id) THEN RAISE EXCEPTION 'open_draft_exists'; END IF;
  FOR k IN SELECT jsonb_object_keys(coalesce(p_item_notes,'{}')) LOOP
    UPDATE public.submission_items SET item_note=nullif(btrim(p_item_notes->>k),'') WHERE id=k::uuid AND submission_id=p_id;
  END LOOP;
  UPDATE public.submissions SET status='returned', returned_by=auth.uid(), returned_at=now(), return_note=btrim(p_note), updated_at=now() WHERE id=p_id RETURNING * INTO s;
  PERFORM private.notify_requester(s, 'submission_returned', 'submission_returned');
END $$;

CREATE OR REPLACE FUNCTION public.approve_submission(p_id uuid, p_resolutions jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions; i public.submission_items; v_live jsonb; v_conf text[]; v_dec jsonb; v_payload jsonb; k text; v_conflicts jsonb := '[]'; v_order text[] := ARRAY['partners','partnerships','partnership_followups','partnership_results','partnership_assessments']; t text;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('partnership-import'));
  -- pass 1: conflicts
  FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND action='update' LOOP
    EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1', i.table_name) USING i.record_id INTO v_live;
    v_conf := '{}';
    IF v_live IS NULL THEN v_conf := ARRAY['__deleted'];
    ELSE
      FOR k IN SELECT jsonb_object_keys(i.payload) LOOP
        IF (v_live->k) IS DISTINCT FROM (i.base_values->k) AND (v_live->k) IS DISTINCT FROM (i.payload->k) THEN v_conf := v_conf || k; END IF;
      END LOOP;
    END IF;
    v_dec := coalesce(p_resolutions->(i.id::text), '{}');
    IF cardinality(v_conf)>0 AND EXISTS (SELECT 1 FROM unnest(v_conf) c WHERE NOT (v_dec ? c)) THEN
      UPDATE public.submission_items SET conflict=true WHERE id=i.id;
      v_conflicts := v_conflicts || jsonb_build_object('item_id',i.id,'table',i.table_name,'record_id',i.record_id,'fields',to_jsonb(v_conf),
        'current',(SELECT jsonb_object_agg(c, v_live->c) FROM unnest(v_conf) c),'proposed',(SELECT jsonb_object_agg(c, i.payload->c) FROM unnest(v_conf) c));
    ELSE
      UPDATE public.submission_items SET conflict=false WHERE id=i.id;
    END IF;
  END LOOP;
  IF jsonb_array_length(v_conflicts)>0 THEN RETURN jsonb_build_object('status','conflict','conflicts',v_conflicts); END IF;
  -- pass 2: apply in one transaction
  PERFORM set_config('app.submission_id', p_id::text, true);
  FOREACH t IN ARRAY v_order LOOP
    FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND table_name=t ORDER BY created_at LOOP
      v_payload := i.payload;
      v_dec := coalesce(p_resolutions->(i.id::text), '{}');
      FOR k IN SELECT jsonb_object_keys(v_dec) LOOP IF v_dec->>k='current' THEN v_payload := v_payload - k; END IF; END LOOP;
      IF i.action='update' THEN
        IF v_payload <> '{}'::jsonb THEN PERFORM public.write_partnership_row(t, v_payload || jsonb_build_object('id',i.record_id)); END IF;
      ELSE
        PERFORM public.write_partnership_row(t, v_payload || jsonb_build_object('id',i.new_id));
      END IF;
    END LOOP;
  END LOOP;
  UPDATE public.submissions SET status='approved', approved_by=auth.uid(), approved_at=now(), updated_at=now() WHERE id=p_id RETURNING * INTO s;
  UPDATE public.import_batches SET status='approved' WHERE id IN (SELECT DISTINCT import_batch_id FROM public.submission_items WHERE submission_id=p_id AND import_batch_id IS NOT NULL);
  PERFORM private.notify_requester(s, 'submission_approved', 'submission_approved');
  PERFORM set_config('app.submission_id', '', true);
  RETURN jsonb_build_object('status','approved');
END $$;

-- F) import batches for partnerships
CREATE OR REPLACE FUNCTION public.revert_import_batch(p_batch uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE b public.import_batches;
BEGIN
  SELECT * INTO b FROM public.import_batches WHERE id=p_batch FOR UPDATE;
  IF b.id IS NULL OR b.status<>'active' THEN RAISE EXCEPTION 'invalid_batch'; END IF;
  IF NOT (private.has_role(auth.uid(),'admin') OR b.imported_by=auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF b.upload_type<>'partnerships' THEN RAISE EXCEPTION 'unsupported_batch'; END IF;
  IF EXISTS (SELECT 1 FROM public.submission_items i JOIN public.submissions s ON s.id=i.submission_id WHERE i.import_batch_id=p_batch AND s.status NOT IN ('draft','returned')) THEN
    RAISE EXCEPTION 'batch_at_office'; END IF;
  DELETE FROM public.submission_items WHERE import_batch_id=p_batch;
  UPDATE public.import_batches SET status='reverted' WHERE id=p_batch;
END $$;

CREATE OR REPLACE FUNCTION public.commit_partnership_import(p_payload jsonb, p_revision text, p_upload uuid) RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $f$
DECLARE t text; r jsonb; v_org text; v_batch uuid; v_count int := 0; v_file text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('partnership-import'));
  IF public.partnership_revision()<>p_revision THEN RAISE EXCEPTION 'stale_preview'; END IF;
  IF private.has_role(auth.uid(),'admin') THEN
    FOREACH t IN ARRAY ARRAY['partners','partnerships','partnership_followups','partnership_results','partnership_assessments'] LOOP
      FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->t,'[]')) LOOP PERFORM public.write_partnership_row(t,r); END LOOP;
    END LOOP;
    UPDATE public.uploads SET status='processed',rows_extracted=jsonb_array_length(COALESCE(p_payload->'partnerships','[]')) WHERE id=p_upload;
    RETURN;
  END IF;
  -- everyone else: the import becomes a draft request, one organisation per file
  SELECT min(value->>'org_id'), count(DISTINCT value->>'org_id') FILTER (WHERE value->>'org_id' IS NOT NULL) INTO v_org, v_count FROM jsonb_array_elements(COALESCE(p_payload->'partnerships','[]'));
  IF v_count<>1 THEN RAISE EXCEPTION 'import_single_org_required'; END IF;
  IF NOT private.can_stage(v_org) THEN RAISE EXCEPTION 'import_org_mismatch'; END IF;
  SELECT file_name INTO v_file FROM public.uploads WHERE id=p_upload;
  INSERT INTO public.import_batches(upload_type,org_id,file_name,upload_id) VALUES ('partnerships',v_org,v_file,p_upload) RETURNING id INTO v_batch;
  v_count := 0;
  FOREACH t IN ARRAY ARRAY['partners','partnerships','partnership_followups','partnership_results','partnership_assessments'] LOOP
    FOR r IN SELECT value FROM jsonb_array_elements(COALESCE(p_payload->t,'[]')) LOOP
      PERFORM public.stage_submission_item(v_org, t, r, v_batch); v_count := v_count+1;
    END LOOP;
  END LOOP;
  UPDATE public.import_batches SET accepted_rows=v_count WHERE id=v_batch;
  UPDATE public.uploads SET status='processed',rows_extracted=jsonb_array_length(COALESCE(p_payload->'partnerships','[]')),extracted_summary=jsonb_build_object('import_batch_id',v_batch) WHERE id=p_upload;
END $f$;

-- G) portal lookups and profile
CREATE OR REPLACE FUNCTION public.search_partners(q text) RETURNS TABLE(id uuid, name_ar text, name_en text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT p.id, p.name_ar, p.name_en FROM public.partners p
  WHERE private.is_active_user() AND length(btrim(coalesce(q,'')))>=2
    AND (p.name_ar ILIKE '%'||btrim(q)||'%' OR p.name_en ILIKE '%'||btrim(q)||'%' OR EXISTS (SELECT 1 FROM unnest(p.aliases) a WHERE a ILIKE '%'||btrim(q)||'%'))
  ORDER BY coalesce(p.name_ar,p.name_en) LIMIT 20
$$;
CREATE OR REPLACE FUNCTION public.partner_other_orgs_count(p_partner uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN NOT private.is_active_user() THEN 0 ELSE
    (SELECT count(DISTINCT org_id)::int FROM public.partnerships WHERE partner_id=p_partner AND org_id IS NOT NULL AND org_id IS DISTINCT FROM private.my_org()
       AND NOT private.is_test_org(org_id)) END
$$;
CREATE OR REPLACE FUNCTION public.set_my_language(p_lang text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.user_roles SET preferred_lang=p_lang WHERE user_id=auth.uid() AND p_lang IN ('ar','en')
$$;
CREATE OR REPLACE FUNCTION public.clear_password_change() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.user_roles SET must_change_password=false WHERE user_id=auth.uid()
$$;
CREATE OR REPLACE FUNCTION public.mark_notifications_read() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE public.notifications SET read_at=now() WHERE user_id=auth.uid() AND read_at IS NULL
$$;
-- admin cannot lock themselves out
CREATE OR REPLACE FUNCTION public.user_roles_self_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF OLD.user_id=auth.uid() AND OLD.role='admin' AND (NEW.role<>'admin' OR NOT NEW.is_active OR NEW.expires_at IS NOT NULL) THEN RAISE EXCEPTION 'self_lockout'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER user_roles_self_guard BEFORE UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.user_roles_self_guard();
CREATE TRIGGER audit_user_roles AFTER INSERT OR UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

REVOKE EXECUTE ON FUNCTION public.stage_submission_item(text,text,jsonb,uuid), public.discard_submission_item(uuid), public.submit_submission(uuid), public.review_submission(uuid), public.return_submission(uuid,text,jsonb), public.approve_submission(uuid,jsonb), public.revert_import_batch(uuid), public.search_partners(text), public.partner_other_orgs_count(uuid), public.set_my_language(text), public.clear_password_change(), public.mark_notifications_read() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.stage_submission_item(text,text,jsonb,uuid), public.discard_submission_item(uuid), public.submit_submission(uuid), public.review_submission(uuid), public.return_submission(uuid,text,jsonb), public.approve_submission(uuid,jsonb), public.revert_import_batch(uuid), public.search_partners(text), public.partner_other_orgs_count(uuid), public.set_my_language(text), public.clear_password_change(), public.mark_notifications_read() TO authenticated;