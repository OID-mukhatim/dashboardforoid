-- Expanded institutional profile (additive; legacy columns remain for history)
ALTER TABLE public.institutions
  ADD COLUMN IF NOT EXISTS official_name_ar text,
  ADD COLUMN IF NOT EXISTS official_name_en text,
  ADD COLUMN IF NOT EXISTS founded_on date,
  ADD COLUMN IF NOT EXISTS headquarters_address text,
  ADD COLUMN IF NOT EXISTS fields_of_work text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS fields_of_work_other text,
  ADD COLUMN IF NOT EXISTS exec_name_en text,
  ADD COLUMN IF NOT EXISTS deputy_name_en text,
  ADD COLUMN IF NOT EXISTS hq_staff_male integer CHECK (hq_staff_male IS NULL OR hq_staff_male>=0),
  ADD COLUMN IF NOT EXISTS hq_staff_female integer CHECK (hq_staff_female IS NULL OR hq_staff_female>=0),
  ADD COLUMN IF NOT EXISTS staff_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS org_structure_status text NOT NULL DEFAULT 'none' CHECK (org_structure_status IN ('approved_updated','updating','none')),
  ADD COLUMN IF NOT EXISTS org_structure_attachment text,
  ADD COLUMN IF NOT EXISTS operating_budget_3yr numeric,
  ADD COLUMN IF NOT EXISTS branches_summary text,
  ADD COLUMN IF NOT EXISTS distinction_area text;
ALTER TABLE public.institutions ADD CONSTRAINT institutions_fields_of_work_check CHECK (fields_of_work <@ ARRAY['humanitarian','educational','university']::text[]);
UPDATE public.institutions SET
  official_name_ar=coalesce(official_name_ar,name_ar), official_name_en=coalesce(official_name_en,name_en),
  headquarters_address=coalesce(headquarters_address,address), fields_of_work_other=coalesce(fields_of_work_other,sector),
  operating_budget_3yr=coalesce(operating_budget_3yr,budget), branches_summary=coalesce(branches_summary,branches),
  distinction_area=coalesce(distinction_area,excellence),
  staff_updated_at=coalesce(staff_updated_at,CASE WHEN staff_total IS NOT NULL OR staff_male IS NOT NULL OR staff_female IS NOT NULL THEN updated_at ELSE NULL END);
COMMENT ON COLUMN public.institutions.name_ar IS 'DEPRECATED: replaced by official_name_ar; display names remain in organizations';
COMMENT ON COLUMN public.institutions.name_en IS 'DEPRECATED: replaced by official_name_en; display names remain in organizations';
COMMENT ON COLUMN public.institutions.address IS 'DEPRECATED: replaced by headquarters_address';
COMMENT ON COLUMN public.institutions.budget IS 'DEPRECATED: replaced by operating_budget_3yr';
COMMENT ON COLUMN public.institutions.sector IS 'DEPRECATED: replaced by fields_of_work and fields_of_work_other';
COMMENT ON COLUMN public.institutions.excellence IS 'DEPRECATED: replaced by distinction_area';
COMMENT ON COLUMN public.institutions.branches IS 'DEPRECATED: replaced by branches_summary';

CREATE TABLE public.org_licenses(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  license_number text, issuing_authority text, issued_on date, expires_on date, attachment_path text,
  is_active boolean NOT NULL DEFAULT true, deactivation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.org_social_links(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  platform text NOT NULL CHECK (platform IN ('facebook','x','linkedin','youtube','instagram','tiktok','telegram','whatsapp','other')),
  url text NOT NULL, is_active boolean NOT NULL DEFAULT true, deactivation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.org_branches(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('branch','office','college','center','school','affiliate')),
  location text, staff_count integer CHECK (staff_count IS NULL OR staff_count>=0), notes text,
  is_active boolean NOT NULL DEFAULT true, deactivation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.org_memberships(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('union','council','network','other')), joined_year integer CHECK (joined_year IS NULL OR joined_year BETWEEN 1800 AND 2100),
  is_active boolean NOT NULL DEFAULT true, deactivation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.org_accreditations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  name text NOT NULL, issuing_authority text, issued_on date, expires_on date, attachment_path text,
  is_active boolean NOT NULL DEFAULT true, deactivation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.org_profile_attachments(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id),
  submission_id uuid REFERENCES public.submissions(id) ON DELETE SET NULL,
  file_path text NOT NULL UNIQUE, file_name text NOT NULL, uploaded_by uuid NOT NULL DEFAULT auth.uid(),
  approved boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());

GRANT SELECT ON public.org_licenses,public.org_social_links,public.org_branches,public.org_memberships,public.org_accreditations,public.org_profile_attachments TO authenticated;
GRANT INSERT ON public.org_profile_attachments TO authenticated;
GRANT ALL ON public.org_licenses,public.org_social_links,public.org_branches,public.org_memberships,public.org_accreditations,public.org_profile_attachments TO service_role;
ALTER TABLE public.org_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_social_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_accreditations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_profile_attachments ENABLE ROW LEVEL SECURITY;

INSERT INTO public.org_licenses(org_id,license_number,expires_on)
SELECT id,license_number,license_expiry FROM public.institutions
WHERE (coalesce(btrim(license_number),'')<>'' OR license_expiry IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM public.org_licenses l WHERE l.org_id=institutions.id);
INSERT INTO public.audit_log(table_name,record_id,org_id,action,changed_by,old_data,new_data,changed_fields)
SELECT 'org_licenses',l.id::text,l.org_id,'insert',NULL,NULL,jsonb_build_object('migration','existing_institution_license','license_id',l.id),ARRAY['migration']
FROM public.org_licenses l WHERE NOT EXISTS(SELECT 1 FROM public.audit_log a WHERE a.table_name='org_licenses' AND a.record_id=l.id::text AND a.action='insert');
INSERT INTO public.audit_log(table_name,record_id,org_id,action,changed_by,old_data,new_data,changed_fields)
SELECT 'institutions',id,id,'update',NULL,to_jsonb(i)-ARRAY['official_name_ar','official_name_en','headquarters_address','fields_of_work_other','operating_budget_3yr','branches_summary','distinction_area'],to_jsonb(i),ARRAY['phase3_profile_migration'] FROM public.institutions i
WHERE NOT EXISTS(SELECT 1 FROM public.audit_log a WHERE a.table_name='institutions' AND a.record_id=i.id AND a.changed_fields=ARRAY['phase3_profile_migration']);

DROP POLICY IF EXISTS acc_read ON public.institutions;
CREATE POLICY acc_read ON public.institutions FOR SELECT TO authenticated USING(private.my_role() IN ('admin','staff','viewer') OR id=private.my_org());
DO $d$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['org_licenses','org_social_links','org_branches','org_memberships','org_accreditations'] LOOP
    EXECUTE format('CREATE POLICY profile_read ON public.%I FOR SELECT TO authenticated USING(private.my_role() IN (''admin'',''staff'',''viewer'') OR org_id=private.my_org())',t);
    EXECUTE format('CREATE POLICY profile_admin_write ON public.%I FOR ALL TO authenticated USING(private.has_role(auth.uid(),''admin'')) WITH CHECK(private.has_role(auth.uid(),''admin''))',t);
    EXECUTE format('CREATE TRIGGER audit_profile_rows AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row_change()',t);
    EXECUTE format('CREATE TRIGGER set_profile_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',t);
  END LOOP;
END $d$;
CREATE POLICY attachment_read ON public.org_profile_attachments FOR SELECT TO authenticated USING(
  private.my_role() IN ('admin','staff') OR (approved AND (private.my_role()='viewer' OR org_id=private.my_org())) OR uploaded_by=auth.uid());
CREATE POLICY attachment_insert ON public.org_profile_attachments FOR INSERT TO authenticated WITH CHECK(
  uploaded_by=auth.uid() AND (private.my_role() IN ('admin','staff') OR (private.my_role() IN ('org_manager','org_entry') AND org_id=private.my_org()))
  AND (submission_id IS NULL OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.id=submission_id AND s.org_id=org_profile_attachments.org_id AND s.module='institution_profile' AND s.status IN ('draft','returned'))));
CREATE POLICY attachment_admin_delete ON public.org_profile_attachments FOR DELETE TO authenticated USING(private.has_role(auth.uid(),'admin'));
CREATE POLICY profile_attachment_read ON storage.objects FOR SELECT TO authenticated USING(
  bucket_id='institution-profile' AND EXISTS(SELECT 1 FROM public.org_profile_attachments a WHERE a.file_path=objects.name AND (
    private.my_role() IN ('admin','staff') OR (a.approved AND (private.my_role()='viewer' OR a.org_id=private.my_org())) OR a.uploaded_by=auth.uid())));
CREATE POLICY profile_attachment_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(
  bucket_id='institution-profile' AND (private.my_role() IN ('admin','staff') OR (private.my_role() IN ('org_manager','org_entry') AND (storage.foldername(name))[1]=private.my_org())));
CREATE POLICY profile_attachment_update ON storage.objects FOR UPDATE TO authenticated USING(
  bucket_id='institution-profile' AND (private.my_role() IN ('admin','staff') OR owner_id=auth.uid()::text)) WITH CHECK(
  bucket_id='institution-profile' AND (private.my_role() IN ('admin','staff') OR owner_id=auth.uid()::text));
CREATE POLICY profile_attachment_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='institution-profile' AND private.has_role(auth.uid(),'admin'));

ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_module_check;
ALTER TABLE public.submissions ADD CONSTRAINT submissions_module_check CHECK (module IN ('partnerships','kpi_goals','kpi_matrix','quarterly_report','annual_report','correction_request','fin_report','institution_profile'));
ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_document_record_check;
ALTER TABLE public.submissions ADD CONSTRAINT submissions_document_record_check CHECK ((module IN ('partnerships','institution_profile') AND record_id IS NULL) OR (module NOT IN ('partnerships','institution_profile') AND record_id IS NOT NULL));
CREATE UNIQUE INDEX submissions_profile_open ON public.submissions(org_id,module,origin) WHERE module='institution_profile' AND status IN ('draft','returned');
ALTER TABLE public.submission_items DROP CONSTRAINT IF EXISTS submission_items_table_name_check;
ALTER TABLE public.submission_items ADD CONSTRAINT submission_items_table_name_check CHECK (table_name IN ('partners','partnerships','partnership_followups','partnership_results','partnership_assessments','institutions','org_licenses','org_social_links','org_branches','org_memberships','org_accreditations'));
ALTER TABLE public.submission_items DROP CONSTRAINT IF EXISTS submission_items_action_check;
ALTER TABLE public.submission_items ADD CONSTRAINT submission_items_action_check CHECK (action IN ('insert','update','deactivate'));

CREATE OR REPLACE FUNCTION public.stage_institution_profile(p_org text,p_rows jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; r jsonb; i public.submission_items; v_table text; v_action text; v_row jsonb; v_payload jsonb; v_base jsonb:='{}'; v_live jsonb; v_id uuid; v_new uuid; k text; v_allowed text[];
BEGIN
  IF private.my_role() NOT IN ('org_manager','org_entry') OR p_org<>private.my_org() THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)=0 OR jsonb_array_length(p_rows)>50 THEN RAISE EXCEPTION 'invalid_rows'; END IF;
  SELECT * INTO s FROM public.submissions WHERE org_id=p_org AND module='institution_profile' AND origin='org' AND status IN ('draft','returned') FOR UPDATE;
  IF s.id IS NULL THEN
    IF EXISTS(SELECT 1 FROM public.submissions WHERE org_id=p_org AND module='institution_profile' AND origin='org' AND status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'submission_at_office'; END IF;
    INSERT INTO public.submissions(org_id,module,origin) VALUES(p_org,'institution_profile','org') RETURNING * INTO s;
  END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_table:=r->>'table'; v_action:=coalesce(r->>'action','update'); v_row:=coalesce(r->'row','{}'::jsonb);
    IF v_table NOT IN ('institutions','org_licenses','org_social_links','org_branches','org_memberships','org_accreditations') OR v_action NOT IN ('insert','update','deactivate') THEN RAISE EXCEPTION 'invalid_item'; END IF;
    IF v_table='institutions' AND v_action<>'update' THEN RAISE EXCEPTION 'invalid_item'; END IF;
    v_allowed:=CASE v_table
      WHEN 'institutions' THEN ARRAY['official_name_ar','official_name_en','founded','founded_on','headquarters_address','website','fields_of_work','fields_of_work_other','exec_name_ar','exec_name_en','exec_phone','exec_email','deputy_name_ar','deputy_name_en','deputy_phone','deputy_email','staff_male','staff_female','hq_staff_male','hq_staff_female','org_structure_status','org_structure_attachment','operating_budget_3yr','branches_summary','distinction_area','logo_url']
      WHEN 'org_licenses' THEN ARRAY['license_number','issuing_authority','issued_on','expires_on','attachment_path']
      WHEN 'org_social_links' THEN ARRAY['platform','url']
      WHEN 'org_branches' THEN ARRAY['name','kind','location','staff_count','notes']
      WHEN 'org_memberships' THEN ARRAY['name','kind','joined_year']
      ELSE ARRAY['name','issuing_authority','issued_on','expires_on','attachment_path'] END;
    SELECT coalesce(jsonb_object_agg(k,v_row->k),'{}'::jsonb) INTO v_payload FROM unnest(v_allowed) k WHERE v_row?k;
    IF v_action='deactivate' THEN
      IF length(btrim(coalesce(r->>'reason','')))=0 THEN RAISE EXCEPTION 'deactivation_reason_required'; END IF;
      v_payload:=jsonb_build_object('is_active',false,'deactivation_reason',btrim(r->>'reason'));
    ELSIF v_payload='{}'::jsonb THEN RAISE EXCEPTION 'no_values'; END IF;
    v_id:=nullif(v_row->>'id','')::uuid; v_live:=NULL;
    IF v_table='institutions' THEN SELECT to_jsonb(x) INTO v_live FROM public.institutions x WHERE id=p_org;
    ELSIF v_id IS NOT NULL THEN EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2',v_table) USING v_id,p_org INTO v_live;
      IF v_live IS NULL THEN RAISE EXCEPTION 'forbidden_record'; END IF;
    ELSIF v_action<>'insert' THEN RAISE EXCEPTION 'record_required'; END IF;
    IF v_action IN ('update','deactivate') THEN
      SELECT coalesce(jsonb_object_agg(k,v_live->k),'{}'::jsonb) INTO v_base FROM jsonb_object_keys(v_payload) k;
      SELECT * INTO i FROM public.submission_items WHERE submission_id=s.id AND table_name=v_table AND record_id IS NOT DISTINCT FROM v_id;
      IF i.id IS NULL THEN INSERT INTO public.submission_items(submission_id,table_name,record_id,action,payload,base_values,base_updated_at) VALUES(s.id,v_table,v_id,v_action,v_payload,v_base,(v_live->>'updated_at')::timestamptz) RETURNING * INTO i;
      ELSE UPDATE public.submission_items SET action=v_action,payload=v_payload,base_values=v_base,conflict=false,updated_at=now() WHERE id=i.id RETURNING * INTO i; END IF;
    ELSE
      v_new:=gen_random_uuid();
      INSERT INTO public.submission_items(submission_id,table_name,new_id,action,payload) VALUES(s.id,v_table,v_new,'insert',v_payload) RETURNING * INTO i;
    END IF;
  END LOOP;
  UPDATE public.submissions SET updated_at=now() WHERE id=s.id;
  RETURN s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.approve_institution_profile(p_id uuid,p_resolutions jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; i public.submission_items; v_live jsonb; v_payload jsonb; v_dec jsonb; v_conf text[]; k text; v_conflicts jsonb:='[]'; v_assign text; v_order text[]:=ARRAY['institutions','org_licenses','org_social_links','org_branches','org_memberships','org_accreditations']; t text;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id AND module='institution_profile' FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND action IN ('update','deactivate') LOOP
    IF i.table_name='institutions' THEN SELECT to_jsonb(x) INTO v_live FROM public.institutions x WHERE id=s.org_id;
    ELSE EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2',i.table_name) USING i.record_id,s.org_id INTO v_live; END IF;
    v_conf:='{}';
    IF v_live IS NULL THEN v_conf:=ARRAY['__deleted']; ELSE FOR k IN SELECT jsonb_object_keys(i.payload) LOOP IF (v_live->k) IS DISTINCT FROM (i.base_values->k) AND (v_live->k) IS DISTINCT FROM (i.payload->k) THEN v_conf:=v_conf||k; END IF; END LOOP; END IF;
    v_dec:=coalesce(p_resolutions->(i.id::text),'{}');
    IF cardinality(v_conf)>0 AND EXISTS(SELECT 1 FROM unnest(v_conf)c WHERE NOT(v_dec?c)) THEN UPDATE public.submission_items SET conflict=true WHERE id=i.id; v_conflicts:=v_conflicts||jsonb_build_object('item_id',i.id,'table',i.table_name,'record_id',i.record_id,'fields',to_jsonb(v_conf));
    ELSE UPDATE public.submission_items SET conflict=false WHERE id=i.id; END IF;
  END LOOP;
  IF jsonb_array_length(v_conflicts)>0 THEN RETURN jsonb_build_object('status','conflict','conflicts',v_conflicts); END IF;
  PERFORM set_config('app.submission_id',p_id::text,true);
  FOREACH t IN ARRAY v_order LOOP FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND table_name=t ORDER BY created_at LOOP
    v_payload:=i.payload; v_dec:=coalesce(p_resolutions->(i.id::text),'{}'); FOR k IN SELECT jsonb_object_keys(v_dec) LOOP IF v_dec->>k='current' THEN v_payload:=v_payload-k; END IF; END LOOP;
    IF i.action='deactivate' THEN EXECUTE format('UPDATE public.%I SET is_active=false,deactivation_reason=$1 WHERE id=$2 AND org_id=$3',i.table_name) USING v_payload->>'deactivation_reason',i.record_id,s.org_id;
    ELSIF i.action='insert' THEN v_payload:=v_payload||jsonb_build_object('id',i.new_id,'org_id',s.org_id,'is_active',true); EXECUTE format('INSERT INTO public.%I SELECT x.* FROM jsonb_populate_record(NULL::public.%I,$1)x',i.table_name,i.table_name) USING v_payload;
    ELSIF v_payload<>'{}'::jsonb THEN
      IF i.table_name='institutions' AND EXISTS(SELECT 1 FROM jsonb_object_keys(v_payload)k WHERE k IN ('staff_male','staff_female','hq_staff_male','hq_staff_female')) THEN v_payload:=v_payload||jsonb_build_object('staff_updated_at',now()); END IF;
      SELECT string_agg(format('%I=x.%I',k,k),',') INTO v_assign FROM jsonb_object_keys(v_payload)k;
      IF i.table_name='institutions' THEN EXECUTE format('UPDATE public.institutions t SET %s FROM jsonb_populate_record(NULL::public.institutions,$1)x WHERE t.id=$2',v_assign) USING v_payload,s.org_id;
      ELSE EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1)x WHERE t.id=$2 AND t.org_id=$3',i.table_name,v_assign,i.table_name) USING v_payload,i.record_id,s.org_id; END IF;
    END IF;
  END LOOP; END LOOP;
  UPDATE public.org_profile_attachments SET approved=true WHERE submission_id=p_id;
  UPDATE public.submissions SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_id RETURNING * INTO s;
  PERFORM private.notify_requester(s,'submission_approved','submission_approved');
  PERFORM set_config('app.submission_id','',true);
  RETURN jsonb_build_object('status','approved');
END $f$;

DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.approve_submission(uuid,jsonb)'::regprocedure);
  def:=replace(def,'IF s.module<>''partnerships'' THEN RAISE EXCEPTION ''document_approval_required''; END IF;','IF s.module NOT IN (''partnerships'',''institution_profile'') THEN RAISE EXCEPTION ''document_approval_required''; END IF; IF s.module=''institution_profile'' THEN RETURN public.approve_institution_profile(p_id,p_resolutions); END IF;');
  EXECUTE def;
END $d$;

ALTER TABLE public.fin_reports ADD COLUMN IF NOT EXISTS institution_approved_by text;
CREATE OR REPLACE FUNCTION private.fin_report_can_write(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role() WHEN 'admin' THEN true WHEN 'staff' THEN true WHEN 'developer' THEN private.is_test_org(p_org) WHEN 'org_manager' THEN p_org=private.my_org() WHEN 'org_entry' THEN p_org=private.my_org() ELSE false END $$;
CREATE OR REPLACE FUNCTION private.fin_report_visible(p_report uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS(SELECT 1 FROM public.fin_reports r WHERE r.id=p_report AND CASE private.my_role()
    WHEN 'admin' THEN true WHEN 'staff' THEN true WHEN 'developer' THEN r.status='approved' OR private.is_test_org(r.org_id)
    WHEN 'viewer' THEN r.status='approved' WHEN 'org_manager' THEN r.org_id=private.my_org() WHEN 'org_entry' THEN r.org_id=private.my_org() ELSE false END) $$;
DROP POLICY IF EXISTS acc_read ON public.fin_reports; DROP POLICY IF EXISTS acc_write ON public.fin_reports;
CREATE POLICY acc_read ON public.fin_reports FOR SELECT TO authenticated USING(private.fin_report_visible(id));
CREATE POLICY acc_write ON public.fin_reports FOR ALL TO authenticated USING(private.fin_report_can_write(org_id)) WITH CHECK(private.fin_report_can_write(org_id));
DO $d$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['fin_cash','fin_lines','fin_notes','fin_payables','fin_receivables'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS acc_write ON public.%I',t);
  EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING(private.fin_report_can_write(private.fin_report_org(report_id))) WITH CHECK(private.fin_report_can_write(private.fin_report_org(report_id)))',t);
END LOOP; END $d$;
DROP POLICY IF EXISTS acc_read ON public.fin_report_events;
CREATE POLICY acc_read ON public.fin_report_events FOR SELECT TO authenticated USING(private.fin_report_visible(report_id));
DROP POLICY IF EXISTS acc_read ON public.fin_advisor_state;
CREATE POLICY acc_read ON public.fin_advisor_state FOR SELECT TO authenticated USING(private.is_active_user());

CREATE OR REPLACE FUNCTION public.fin_submission_write_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE rid uuid; v_org text;
BEGIN
  IF current_setting('fin.transition',true)='on' OR current_setting('fin.correction',true)='on' THEN RETURN coalesce(NEW,OLD); END IF;
  rid:=CASE WHEN TG_TABLE_NAME='fin_reports' THEN coalesce(NEW.id,OLD.id) ELSE coalesce(NEW.report_id,OLD.report_id) END;
  SELECT org_id INTO v_org FROM public.fin_reports WHERE id=rid;
  IF NOT private.fin_report_can_write(v_org) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF private.my_role() IN ('org_manager','org_entry') AND EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='fin_report' AND s.record_id=rid AND s.status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'التقرير لدى المكتب؛ التعديل متاح للمراجع فقط'; END IF;
  RETURN coalesce(NEW,OLD);
END $f$;
DO $d$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['fin_reports','fin_cash','fin_lines','fin_notes','fin_payables','fin_receivables'] LOOP
  EXECUTE format('CREATE TRIGGER fin_submission_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fin_submission_write_guard()',t);
END LOOP; END $d$;

CREATE OR REPLACE FUNCTION public.save_fin_report(p_data jsonb,p_revision text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $f$
DECLARE r fin_reports; rid uuid; t text; x jsonb; v_role public.app_role:=private.my_role(); v_q1_budget numeric;
BEGIN
 IF NOT private.fin_report_can_write(p_data->>'org_id') THEN RAISE EXCEPTION 'صلاحيات غير كافية'; END IF;
 IF v_role IN ('org_manager','org_entry') AND p_data->>'source_upload_id' IS NOT NULL THEN RAISE EXCEPTION 'organization_import_forbidden'; END IF;
 IF v_role IN ('org_manager','org_entry') AND EXISTS(SELECT 1 FROM public.submissions s JOIN public.fin_reports fr ON fr.id=s.record_id WHERE s.module='fin_report' AND fr.org_id=p_data->>'org_id' AND fr.fiscal_year=(p_data->>'fiscal_year')::int AND fr.quarter=p_data->>'quarter' AND s.status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'submission_at_office'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_data->>'org_id'),(p_data->>'fiscal_year')::int);
 SELECT annual_budget INTO v_q1_budget FROM public.fin_reports WHERE org_id=p_data->>'org_id' AND fiscal_year=(p_data->>'fiscal_year')::int AND quarter='Q1' AND status='approved';
 IF p_data->>'quarter'<>'Q1' AND v_q1_budget IS NOT NULL THEN p_data:=p_data||jsonb_build_object('annual_budget',v_q1_budget); END IF;
 SELECT * INTO r FROM fin_reports WHERE org_id=p_data->>'org_id' AND fiscal_year=(p_data->>'fiscal_year')::int AND quarter=p_data->>'quarter' FOR UPDATE;
 IF r.status='approved' THEN RAISE EXCEPTION 'التقرير معتمد؛ استخدم طلب التصحيح'; END IF;
 IF r.id IS NOT NULL AND r.updated_at IS DISTINCT FROM p_revision::timestamptz THEN RAISE EXCEPTION 'تغير التقرير؛ أعد تحميل المعاينة'; END IF;
 IF r.id IS NULL THEN INSERT INTO fin_reports(org_id,fiscal_year,quarter,fiscal_type,prepared_by,reviewed_by,institution_approved_by,annual_budget,source_upload_id) VALUES(p_data->>'org_id',(p_data->>'fiscal_year')::int,p_data->>'quarter',coalesce(p_data->>'fiscal_type','calendar'),p_data->>'prepared_by',p_data->>'reviewed_by',p_data->>'institution_approved_by',(p_data->>'annual_budget')::numeric,(p_data->>'source_upload_id')::uuid) RETURNING id INTO rid;
 ELSE rid:=r.id; UPDATE fin_reports SET fiscal_type=coalesce(p_data->>'fiscal_type',fiscal_type),prepared_by=p_data->>'prepared_by',reviewed_by=p_data->>'reviewed_by',institution_approved_by=p_data->>'institution_approved_by',annual_budget=(p_data->>'annual_budget')::numeric,source_upload_id=coalesce((p_data->>'source_upload_id')::uuid,source_upload_id) WHERE id=rid; END IF;
 FOREACH t IN ARRAY ARRAY['fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes'] LOOP
  EXECUTE format('DELETE FROM public.%I WHERE report_id=$1',t) USING rid;
  FOR x IN SELECT value FROM jsonb_array_elements(coalesce(p_data->substring(t from 5),'[]'::jsonb)) LOOP
   x:=(x-ARRAY['id','report_id'])||jsonb_build_object('id',gen_random_uuid(),'report_id',rid);
   EXECUTE format('INSERT INTO public.%I SELECT r.* FROM jsonb_populate_record(NULL::public.%I,$1) r',t,t) USING x;
  END LOOP;
 END LOOP;
 IF p_data->>'source_upload_id' IS NOT NULL THEN UPDATE uploads SET status='processed',org_id=p_data->>'org_id',period=(p_data->>'quarter')||' '||(p_data->>'fiscal_year'),rows_extracted=jsonb_array_length(coalesce(p_data->'lines','[]')),extracted_summary=jsonb_build_object('fin_report_id',rid) WHERE id=(p_data->>'source_upload_id')::uuid; END IF;
 RETURN rid;
END $f$;

CREATE OR REPLACE FUNCTION private.perf_document_org(p_module text,p_record uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN p_module='fin_report' THEN (SELECT org_id FROM public.fin_reports WHERE id=p_record)
    WHEN p_module IN ('kpi_goals','kpi_matrix') THEN (SELECT org_id FROM public.perf_plans WHERE id=p_record)
    WHEN p_module IN ('quarterly_report','annual_report','correction_request') THEN (SELECT p.org_id FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE r.id=p_record) ELSE NULL END $$;
CREATE OR REPLACE FUNCTION public.submit_perf_document(p_module text,p_record uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; v_org text; v_plan public.perf_plans; v_report public.perf_reports; v_fin public.fin_reports;
BEGIN
  IF p_module NOT IN ('kpi_goals','kpi_matrix','quarterly_report','annual_report','fin_report') THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
  IF private.my_role()<>'org_manager' THEN RAISE EXCEPTION 'الإرسال لمسؤول المؤسسة فقط'; END IF;
  v_org:=private.perf_document_org(p_module,p_record);
  IF v_org IS NULL OR v_org<>private.my_org() THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  IF p_module='fin_report' THEN SELECT * INTO v_fin FROM public.fin_reports WHERE id=p_record FOR UPDATE; IF v_fin.status<>'draft' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  ELSIF p_module IN ('kpi_goals','kpi_matrix') THEN
    SELECT * INTO v_plan FROM public.perf_plans WHERE id=p_record FOR UPDATE;
    IF p_module='kpi_goals' AND v_plan.status<>'draft' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    IF p_module='kpi_matrix' AND v_plan.status<>'objectives_approved' THEN RAISE EXCEPTION 'يجب اعتماد الأهداف قبل إرسال المصفوفة'; END IF;
  ELSE
    SELECT * INTO v_report FROM public.perf_reports WHERE id=p_record FOR UPDATE; SELECT * INTO v_plan FROM public.perf_plans WHERE id=v_report.plan_id;
    IF v_report.status='approved' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    IF v_plan.status<>'matrix_approved' THEN RAISE EXCEPTION 'يجب اعتماد المصفوفة قبل إرسال التقرير'; END IF;
    IF p_module='quarterly_report' AND v_report.period NOT IN ('Q1','Q2','Q3','Q4') THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
    IF p_module='annual_report' AND v_report.period<>'annual' THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
    IF p_module='annual_report' AND NOT EXISTS(SELECT 1 FROM public.perf_reports WHERE plan_id=v_report.plan_id AND period='Q4' AND status='approved') THEN RAISE EXCEPTION 'لا يُرسل التقرير السنوي قبل اعتماد تقرير Q4'; END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_module),hashtext(p_record::text));
  SELECT * INTO s FROM public.submissions WHERE module=p_module AND record_id=p_record AND status IN ('draft','returned','submitted','reviewed') FOR UPDATE;
  IF s.id IS NOT NULL AND s.status IN ('submitted','reviewed') THEN RAISE EXCEPTION 'submission_at_office'; END IF;
  IF s.id IS NULL THEN INSERT INTO public.submissions(org_id,module,record_id,origin,status,submitted_by,submitted_at) VALUES(v_org,p_module,p_record,'org','submitted',auth.uid(),now()) RETURNING * INTO s;
  ELSE UPDATE public.submissions SET status='submitted',submitted_by=auth.uid(),submitted_at=now(),return_note=NULL,returned_by=NULL,returned_at=NULL,updated_at=now() WHERE id=s.id RETURNING * INTO s; END IF;
  PERFORM private.notify(ARRAY['admin','staff']::public.app_role[],NULL,'submission_submitted','submission_submitted',v_org,'/submissions/'||s.id);
  IF private.is_test_org(v_org) THEN PERFORM private.notify(ARRAY['developer']::public.app_role[],NULL,'submission_submitted','submission_submitted',v_org,'/submissions/'||s.id); END IF;
  RETURN s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.approve_perf_document(p_id uuid,p_snapshot jsonb DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; v_report public.perf_reports; v_fin public.fin_reports; v_id uuid;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'الاعتماد للمسؤول فقط'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') OR s.module NOT IN ('kpi_goals','kpi_matrix','quarterly_report','annual_report','fin_report') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  PERFORM set_config('app.submission_id',p_id::text,true);
  IF s.module='kpi_goals' THEN PERFORM public.transition_perf_plan(s.record_id,'objectives_approved',NULL); v_id:=s.record_id;
  ELSIF s.module='kpi_matrix' THEN PERFORM public.transition_perf_plan(s.record_id,'matrix_approved',NULL); v_id:=s.record_id;
  ELSIF s.module='fin_report' THEN SELECT * INTO v_fin FROM public.fin_reports WHERE id=s.record_id; PERFORM public.transition_fin_report(s.record_id,true,v_fin.updated_at::text,p_snapshot,NULL); v_id:=s.record_id;
  ELSE SELECT * INTO v_report FROM public.perf_reports WHERE id=s.record_id; v_id:=public.approve_perf_report(v_report.plan_id,v_report.period,p_snapshot); END IF;
  UPDATE public.submissions SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=s.id RETURNING * INTO s;
  PERFORM private.notify_requester(s,'submission_approved','submission_approved');
  PERFORM set_config('app.submission_id','',true);
  RETURN v_id;
END $f$;

CREATE OR REPLACE FUNCTION public.request_perf_correction(p_report uuid,p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.perf_reports; p public.perf_plans; f public.fin_reports; s public.submissions; v_org text;
BEGIN
  IF private.my_role()<>'org_manager' THEN RAISE EXCEPTION 'طلب التصحيح لمسؤول المؤسسة فقط'; END IF;
  IF length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'سبب التصحيح مطلوب (10 أحرف على الأقل)'; END IF;
  SELECT * INTO f FROM public.fin_reports WHERE id=p_report;
  IF f.id IS NOT NULL THEN v_org:=f.org_id; IF f.status<>'approved' OR v_org<>private.my_org() THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  ELSE SELECT * INTO r FROM public.perf_reports WHERE id=p_report; SELECT * INTO p FROM public.perf_plans WHERE id=r.plan_id; v_org:=p.org_id;
    IF r.id IS NULL OR r.status<>'approved' OR v_org<>private.my_org() THEN RAISE EXCEPTION 'forbidden_record'; END IF; END IF;
  IF EXISTS(SELECT 1 FROM public.submissions WHERE module='correction_request' AND record_id=p_report AND status IN ('draft','submitted','returned','reviewed')) THEN RAISE EXCEPTION 'correction_request_open'; END IF;
  INSERT INTO public.submissions(org_id,module,record_id,origin,status,request_note,submitted_by,submitted_at) VALUES(v_org,'correction_request',p_report,'org','submitted',btrim(p_reason),auth.uid(),now()) RETURNING * INTO s;
  PERFORM private.notify(ARRAY['admin']::public.app_role[],NULL,'correction_requested','correction_requested',v_org,'/submissions/'||s.id);
  RETURN s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.correct_fin_report(p_report uuid,p_value numeric,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.fin_reports;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF length(btrim(coalesce(p_reason,'')))<10 OR p_value<0 THEN RAISE EXCEPTION 'سبب التصحيح مطلوب (10 أحرف على الأقل)'; END IF;
  SELECT * INTO r FROM public.fin_reports WHERE id=p_report AND status='approved' FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  INSERT INTO public.fin_report_events(report_id,from_status,to_status,reason,previous_snapshot,changed_by) VALUES(r.id,'approved','approved',btrim(p_reason),r.snapshot,auth.uid());
  PERFORM set_config('fin.correction','on',true);
  UPDATE public.fin_reports SET annual_budget=p_value WHERE id=r.id;
  UPDATE public.fin_reports SET annual_budget=p_value WHERE org_id=r.org_id AND fiscal_year=r.fiscal_year AND quarter<>'Q1' AND status='draft';
  PERFORM set_config('fin.correction','off',true);
END $f$;
CREATE OR REPLACE FUNCTION public.resolve_correction_request(p_id uuid,p_decision text,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; r public.perf_reports; f public.fin_reports;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_decision NOT IN ('corrected','reopened','rejected') OR length(btrim(coalesce(p_note,'')))=0 THEN RAISE EXCEPTION 'response_required'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id AND module='correction_request' FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  SELECT * INTO f FROM public.fin_reports WHERE id=s.record_id;
  IF f.id IS NOT NULL THEN
    IF p_decision='corrected' AND NOT EXISTS(SELECT 1 FROM public.fin_report_events e WHERE e.report_id=f.id AND e.changed_at>=s.created_at AND e.from_status='approved' AND e.to_status='approved') THEN RAISE EXCEPTION 'correction_required'; END IF;
    IF p_decision='reopened' AND f.status<>'draft' THEN RAISE EXCEPTION 'reopen_required'; END IF;
  ELSE
    SELECT * INTO r FROM public.perf_reports WHERE id=s.record_id;
    IF p_decision='corrected' AND NOT EXISTS(SELECT 1 FROM public.perf_corrections c WHERE c.plan_id=r.plan_id AND c.period=r.period AND c.changed_at>=s.created_at) THEN RAISE EXCEPTION 'correction_required'; END IF;
    IF p_decision='reopened' AND r.status<>'draft' THEN RAISE EXCEPTION 'reopen_required'; END IF;
  END IF;
  UPDATE public.submissions SET status='approved',resolution=p_decision,response_note=btrim(p_note),approved_by=auth.uid(),approved_at=now(),closed_at=now(),updated_at=now() WHERE id=s.id RETURNING * INTO s;
  PERFORM private.notify_requester(s,'correction_resolved','correction_resolved');
END $f$;

CREATE OR REPLACE FUNCTION public.audit_row_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE o jsonb; n jsonb; r jsonb; fields text[]; v_sub uuid; v_plan uuid; v_module text; v_state text; v_org text; q int; v_fin uuid;
BEGIN
  IF TG_OP='INSERT' THEN n:=to_jsonb(NEW); ELSIF TG_OP='UPDATE' THEN o:=to_jsonb(OLD); n:=to_jsonb(NEW); ELSE o:=to_jsonb(OLD); END IF;
  IF TG_OP='UPDATE' THEN SELECT coalesce(array_agg(k ORDER BY k),'{}') INTO fields FROM jsonb_object_keys(n)k WHERE (n->k) IS DISTINCT FROM (o->k) AND k<>'updated_at'; IF cardinality(fields)=0 THEN RETURN NEW; END IF; END IF;
  r:=coalesce(n,o); v_sub:=nullif(current_setting('app.submission_id',true),'')::uuid;
  IF v_sub IS NULL AND private.my_role() IN ('admin','staff') THEN
    IF TG_TABLE_NAME='fin_reports' THEN SELECT id INTO v_sub FROM public.submissions WHERE module='fin_report' AND record_id=(r->>'id')::uuid AND status IN ('submitted','reviewed') LIMIT 1;
    ELSIF TG_TABLE_NAME IN ('fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes') THEN v_fin:=(r->>'report_id')::uuid; SELECT id INTO v_sub FROM public.submissions WHERE module='fin_report' AND record_id=v_fin AND status IN ('submitted','reviewed') LIMIT 1;
    ELSIF TG_TABLE_NAME='perf_plans' THEN v_plan:=r->>'id'; SELECT status INTO v_state FROM public.perf_plans WHERE id=v_plan; v_module:=CASE v_state WHEN 'draft' THEN 'kpi_goals' WHEN 'objectives_approved' THEN 'kpi_matrix' ELSE NULL END; IF v_module IS NOT NULL THEN SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=v_plan AND status IN ('submitted','reviewed') LIMIT 1; END IF;
    ELSIF TG_TABLE_NAME='perf_kpis' THEN v_plan:=r->>'plan_id'; SELECT status INTO v_state FROM public.perf_plans WHERE id=v_plan;
      IF v_state IN ('draft','objectives_approved') THEN v_module:=CASE v_state WHEN 'draft' THEN 'kpi_goals' ELSE 'kpi_matrix' END; SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=v_plan AND status IN ('submitted','reviewed') LIMIT 1;
      ELSIF v_state='matrix_approved' THEN FOR q IN 1..4 LOOP IF v_sub IS NULL AND ('q'||q||'_actual')=ANY(coalesce(fields,'{}')) THEN SELECT s.id INTO v_sub FROM public.perf_reports pr JOIN public.submissions s ON s.record_id=pr.id AND s.module='quarterly_report' AND s.status IN ('submitted','reviewed') WHERE pr.plan_id=v_plan AND pr.period='Q'||q LIMIT 1; END IF; END LOOP; END IF;
    ELSIF TG_TABLE_NAME='perf_activities' THEN SELECT s.id INTO v_sub FROM public.perf_reports pr JOIN public.submissions s ON s.record_id=pr.id AND s.module='quarterly_report' AND s.status IN ('submitted','reviewed') WHERE pr.plan_id=(r->>'plan_id')::uuid AND pr.period=r->>'quarter' LIMIT 1;
    ELSIF TG_TABLE_NAME='perf_reports' THEN v_module:=CASE WHEN r->>'period'='annual' THEN 'annual_report' ELSE 'quarterly_report' END; SELECT id INTO v_sub FROM public.submissions WHERE module=v_module AND record_id=(r->>'id')::uuid AND status IN ('submitted','reviewed') LIMIT 1; END IF;
  END IF;
  IF TG_TABLE_NAME='perf_plans' THEN SELECT org_id INTO v_org FROM public.perf_plans WHERE id=(r->>'id')::uuid;
  ELSIF TG_TABLE_NAME IN ('perf_kpis','perf_activities','perf_reports') THEN SELECT org_id INTO v_org FROM public.perf_plans WHERE id=(r->>'plan_id')::uuid;
  ELSIF TG_TABLE_NAME='fin_reports' THEN v_org:=r->>'org_id';
  ELSIF TG_TABLE_NAME IN ('fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes') THEN SELECT org_id INTO v_org FROM public.fin_reports WHERE id=(r->>'report_id')::uuid; END IF;
  INSERT INTO public.audit_log(table_name,record_id,org_id,action,changed_by,old_data,new_data,changed_fields,submission_id,import_batch_id)
  VALUES(TG_TABLE_NAME,coalesce(r->>'id',r->>'org_id'),CASE WHEN TG_TABLE_NAME IN ('institutions','organizations') THEN r->>'id' ELSE coalesce(v_org,r->>'org_id',r->>'entity_code') END,lower(TG_OP),auth.uid(),o,n,fields,v_sub,nullif(current_setting('app.import_batch_id',true),'')::uuid);
  RETURN coalesce(NEW,OLD);
END $f$;

DROP POLICY IF EXISTS acc_insert ON public.uploads;
CREATE POLICY acc_insert ON public.uploads FOR INSERT TO authenticated WITH CHECK(private.can_edit_org(org_id));
DROP POLICY IF EXISTS uploads_insert ON storage.objects;
CREATE POLICY uploads_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='uploads' AND (private.is_office() OR private.my_role()='developer'));
DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.commit_partnership_import(jsonb,text,uuid)'::regprocedure);
  def:=replace(def,'PERFORM pg_advisory_xact_lock(hashtext(''partnership-import''));','PERFORM pg_advisory_xact_lock(hashtext(''partnership-import'')); IF private.my_role() IN (''org_manager'',''org_entry'') THEN RAISE EXCEPTION ''organization_import_forbidden''; END IF;');
  EXECUTE def;
  def:=pg_get_functiondef('public.commit_perf_import(text,integer,uuid,jsonb,boolean,text)'::regprocedure);
  def:=replace(def,'IF NOT private.perf_org_scope(p_org) THEN RAISE EXCEPTION ''غير مصرح لك بالاستيراد لهذه المؤسسة''; END IF;','IF private.my_role() IN (''org_manager'',''org_entry'') THEN RAISE EXCEPTION ''organization_import_forbidden''; END IF; IF NOT private.perf_org_scope(p_org) THEN RAISE EXCEPTION ''غير مصرح لك بالاستيراد لهذه المؤسسة''; END IF;');
  EXECUTE def;
END $d$;

REVOKE EXECUTE ON FUNCTION public.stage_institution_profile(text,jsonb),public.approve_institution_profile(uuid,jsonb),public.correct_fin_report(uuid,numeric,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.stage_institution_profile(text,jsonb),public.approve_institution_profile(uuid,jsonb),public.correct_fin_report(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;
