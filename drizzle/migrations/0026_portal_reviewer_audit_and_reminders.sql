CREATE OR REPLACE FUNCTION public.audit_row_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE o jsonb; n jsonb; r jsonb; fields text[]; v_sub uuid; v_plan uuid; v_module text; v_report uuid; v_state text; v_org text; q int;
BEGIN
  IF TG_OP = 'INSERT' THEN n := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN o := to_jsonb(OLD); n := to_jsonb(NEW);
  ELSE o := to_jsonb(OLD); END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(k ORDER BY k), '{}') INTO fields FROM jsonb_object_keys(n) k WHERE (n -> k) IS DISTINCT FROM (o -> k) AND k <> 'updated_at';
    IF cardinality(fields) = 0 THEN RETURN NEW; END IF;
  END IF;
  r := coalesce(n, o);
  v_sub:=nullif(current_setting('app.submission_id', true),'')::uuid;
  IF v_sub IS NULL AND private.my_role() IN ('admin','staff') THEN
    IF TG_TABLE_NAME='perf_plans' THEN
      v_plan:=r->>'id'; SELECT status INTO v_state FROM public.perf_plans WHERE id=v_plan;
      v_module:=CASE v_state WHEN 'draft' THEN 'kpi_goals' WHEN 'objectives_approved' THEN 'kpi_matrix' ELSE NULL END;
      IF v_module IS NOT NULL THEN SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=v_plan AND status IN ('submitted','reviewed') LIMIT 1; END IF;
    ELSIF TG_TABLE_NAME='perf_kpis' THEN
      v_plan:=r->>'plan_id'; SELECT status INTO v_state FROM public.perf_plans WHERE id=v_plan;
      IF v_state IN ('draft','objectives_approved') THEN
        v_module:=CASE v_state WHEN 'draft' THEN 'kpi_goals' ELSE 'kpi_matrix' END;
        SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=v_plan AND status IN ('submitted','reviewed') LIMIT 1;
      ELSIF v_state='matrix_approved' THEN
        FOR q IN 1..4 LOOP
          IF v_sub IS NULL AND ('q'||q||'_actual')=ANY(coalesce(fields,'{}')) THEN
            SELECT s.id INTO v_sub FROM public.perf_reports pr JOIN public.submissions s ON s.record_id=pr.id AND s.module='quarterly_report' AND s.status IN ('submitted','reviewed') WHERE pr.plan_id=v_plan AND pr.period='Q'||q LIMIT 1;
          END IF;
        END LOOP;
      END IF;
    ELSIF TG_TABLE_NAME='perf_activities' THEN
      SELECT s.id INTO v_sub FROM public.perf_reports pr JOIN public.submissions s ON s.record_id=pr.id AND s.module='quarterly_report' AND s.status IN ('submitted','reviewed') WHERE pr.plan_id=(r->>'plan_id')::uuid AND pr.period=r->>'quarter' LIMIT 1;
    ELSIF TG_TABLE_NAME='perf_reports' THEN
      v_module:=CASE WHEN r->>'period'='annual' THEN 'annual_report' ELSE 'quarterly_report' END;
      SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=(r->>'id')::uuid AND status IN ('submitted','reviewed') LIMIT 1;
    END IF;
  END IF;
  IF TG_TABLE_NAME IN ('perf_plans') THEN v_org:=r->>'id'; SELECT org_id INTO v_org FROM public.perf_plans WHERE id=v_plan OR id=(r->>'id')::uuid;
  ELSIF TG_TABLE_NAME IN ('perf_kpis','perf_activities','perf_reports') THEN SELECT org_id INTO v_org FROM public.perf_plans WHERE id=(r->>'plan_id')::uuid; END IF;
  INSERT INTO public.audit_log (table_name, record_id, org_id, action, changed_by, old_data, new_data, changed_fields, submission_id, import_batch_id)
  VALUES (TG_TABLE_NAME, coalesce(r ->> 'id', r ->> 'org_id'),
    CASE WHEN TG_TABLE_NAME IN ('institutions','organizations') THEN r ->> 'id' ELSE coalesce(v_org,r ->> 'org_id', r ->> 'entity_code') END,
    lower(TG_OP), auth.uid(), o, n, fields, v_sub, nullif(current_setting('app.import_batch_id', true),'')::uuid);
  RETURN coalesce(NEW, OLD);
END $f$;

CREATE OR REPLACE FUNCTION public.return_submission(p_id uuid, p_note text, p_item_notes jsonb DEFAULT '{}') RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; k text;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF s.status='submitted' AND NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF s.status='reviewed' AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF length(btrim(coalesce(p_note,'')))=0 THEN RAISE EXCEPTION 'return_note_required'; END IF;
  IF s.module='partnerships' AND EXISTS (SELECT 1 FROM public.submissions WHERE org_id=s.org_id AND module=s.module AND origin=s.origin AND status IN ('draft','returned') AND id<>p_id) THEN RAISE EXCEPTION 'open_draft_exists'; END IF;
  FOR k IN SELECT jsonb_object_keys(coalesce(p_item_notes,'{}')) LOOP
    UPDATE public.submission_items SET item_note=nullif(btrim(p_item_notes->>k),'') WHERE id=k::uuid AND submission_id=p_id;
  END LOOP;
  UPDATE public.submissions SET status='returned', returned_by=auth.uid(), returned_at=now(), return_note=btrim(p_note), updated_at=now() WHERE id=p_id RETURNING * INTO s;
  PERFORM private.notify_requester(s, 'submission_returned', 'submission_returned');
END $f$;

DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.approve_submission(uuid,jsonb)'::regprocedure);
  def:=replace(def,'IF s.id IS NULL OR s.status NOT IN (''submitted'',''reviewed'') THEN RAISE EXCEPTION ''invalid_transition''; END IF;','IF s.id IS NULL OR s.status NOT IN (''submitted'',''reviewed'') THEN RAISE EXCEPTION ''invalid_transition''; END IF; IF s.module<>''partnerships'' THEN RAISE EXCEPTION ''document_approval_required''; END IF;');
  EXECUTE def;
END $d$;

CREATE OR REPLACE FUNCTION public.generate_perf_reminders(p_today date DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE o record; q int; v_ends date[]; v_end date; v_report public.perf_reports; v_sent boolean; v_key text; v_count int:=0; v_date date:=coalesce(p_today,current_date);
BEGIN
  IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  FOR o IN SELECT ay.org_id,ay.active_year,ay.fiscal_type FROM public.org_active_years ay JOIN public.organizations g ON g.id=ay.org_id WHERE g.status='active' LOOP
    IF o.fiscal_type='academic' THEN
      v_ends:=ARRAY[make_date(o.active_year,11,30),(make_date(o.active_year+1,3,1)-1)::date,make_date(o.active_year+1,5,31),make_date(o.active_year+1,8,31)];
    ELSE
      v_ends:=ARRAY[make_date(o.active_year,3,31),make_date(o.active_year,6,30),make_date(o.active_year,9,30),make_date(o.active_year,12,31)];
    END IF;
    FOR q IN 1..4 LOOP
      v_end:=v_ends[q];
      IF v_date<v_end THEN CONTINUE; END IF;
      SELECT * INTO v_report FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE p.org_id=o.org_id AND p.plan_year=o.active_year AND r.period='Q'||q;
      v_sent:=coalesce(v_report.status='approved' OR v_report.submitted_at IS NOT NULL,false) OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='quarterly_report' AND s.record_id=v_report.id AND s.status IN ('submitted','reviewed','approved'));
      IF NOT v_sent THEN
        v_key:='perf:'||o.org_id||':'||o.active_year||':Q'||q||':ready';
        INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key)
        SELECT ur.user_id,'report_ready','report_ready',o.org_id||' Q'||q,'/portal',v_key FROM public.user_roles ur
        WHERE ur.org_id=o.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
          AND NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=ur.user_id AND n.dedupe_key=v_key);
        GET DIAGNOSTICS v_count=ROW_COUNT;
        IF v_date>=v_end+23 THEN
          v_key:='perf:'||o.org_id||':'||o.active_year||':Q'||q||':due';
          INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key)
          SELECT ur.user_id,'report_due','report_due',o.org_id||' Q'||q,'/portal',v_key FROM public.user_roles ur
          WHERE ur.org_id=o.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
            AND NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=ur.user_id AND n.dedupe_key=v_key);
        END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN v_count;
END $f$;
REVOKE EXECUTE ON FUNCTION public.generate_perf_reminders(date) FROM anon,public;
GRANT EXECUTE ON FUNCTION public.generate_perf_reminders(date) TO authenticated;