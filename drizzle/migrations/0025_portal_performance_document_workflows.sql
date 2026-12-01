ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS record_id uuid,
  ADD COLUMN IF NOT EXISTS request_note text,
  ADD COLUMN IF NOT EXISTS response_note text,
  ADD COLUMN IF NOT EXISTS resolution text,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz;
ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS submissions_module_check;
ALTER TABLE public.submissions ADD CONSTRAINT submissions_module_check CHECK (module IN ('partnerships','kpi_goals','kpi_matrix','quarterly_report','annual_report','correction_request'));
ALTER TABLE public.submissions ADD CONSTRAINT submissions_document_record_check CHECK ((module='partnerships' AND record_id IS NULL) OR (module<>'partnerships' AND record_id IS NOT NULL));
DROP INDEX IF EXISTS public.submissions_one_open;
CREATE UNIQUE INDEX submissions_one_open ON public.submissions(org_id,module,origin) WHERE module='partnerships' AND status IN ('draft','returned');
CREATE UNIQUE INDEX submissions_document_open ON public.submissions(record_id,module) WHERE module<>'partnerships' AND status IN ('draft','submitted','returned','reviewed');
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS dedupe_key text;
CREATE UNIQUE INDEX notifications_dedupe_key ON public.notifications(user_id,dedupe_key) WHERE dedupe_key IS NOT NULL;
ALTER TABLE public.perf_reports ADD COLUMN IF NOT EXISTS office_comment text;
ALTER TABLE public.import_batches ADD COLUMN IF NOT EXISTS reversal_data jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION private.perf_org_scope(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role()
    WHEN 'admin' THEN true WHEN 'staff' THEN true
    WHEN 'developer' THEN private.is_test_org(p_org)
    WHEN 'org_manager' THEN p_org=private.my_org()
    WHEN 'org_entry' THEN p_org=private.my_org()
    ELSE false END
$$;
CREATE OR REPLACE FUNCTION private.perf_document_org(p_module text,p_record uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE
    WHEN p_module IN ('kpi_goals','kpi_matrix') THEN (SELECT org_id FROM public.perf_plans WHERE id=p_record)
    WHEN p_module IN ('quarterly_report','annual_report','correction_request') THEN (SELECT p.org_id FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE r.id=p_record)
    ELSE NULL END
$$;
CREATE OR REPLACE FUNCTION private.perf_document_can_write(p_module text,p_record uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role()
    WHEN 'admin' THEN true WHEN 'staff' THEN true
    WHEN 'developer' THEN private.is_test_org(private.perf_document_org(p_module,p_record))
    WHEN 'org_manager' THEN private.perf_document_org(p_module,p_record)=private.my_org() AND NOT EXISTS(SELECT 1 FROM public.submissions s WHERE s.module=p_module AND s.record_id=p_record AND s.status IN ('submitted','reviewed'))
    WHEN 'org_entry' THEN private.perf_document_org(p_module,p_record)=private.my_org() AND NOT EXISTS(SELECT 1 FROM public.submissions s WHERE s.module=p_module AND s.record_id=p_record AND s.status IN ('submitted','reviewed'))
    ELSE false END
$$;
CREATE OR REPLACE FUNCTION private.perf_plan_stage_module(p_plan uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE status WHEN 'draft' THEN 'kpi_goals' WHEN 'objectives_approved' THEN 'kpi_matrix' ELSE NULL END FROM public.perf_plans WHERE id=p_plan
$$;
CREATE OR REPLACE FUNCTION private.perf_plan_stage_can_write(p_plan uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN private.perf_plan_stage_module(p_plan) IS NULL THEN private.perf_org_scope(private.perf_plan_org(p_plan)) ELSE private.perf_document_can_write(private.perf_plan_stage_module(p_plan),p_plan) END
$$;
CREATE OR REPLACE FUNCTION private.perf_quarter_can_write(p_plan uuid,p_quarter text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE WHEN r.id IS NULL THEN private.perf_org_scope(p.org_id) ELSE private.perf_document_can_write('quarterly_report',r.id) END
  FROM public.perf_plans p LEFT JOIN public.perf_reports r ON r.plan_id=p.id AND r.period=p_quarter WHERE p.id=p_plan
$$;
CREATE OR REPLACE FUNCTION private.perf_report_visible(p_report uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role()
    WHEN 'admin' THEN true WHEN 'staff' THEN true
    WHEN 'org_manager' THEN p.org_id=private.my_org()
    WHEN 'org_entry' THEN p.org_id=private.my_org()
    WHEN 'developer' THEN r.status='approved' OR private.is_test_org(p.org_id)
    WHEN 'viewer' THEN r.status='approved'
    ELSE false END
  FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE r.id=p_report
$$;
CREATE OR REPLACE FUNCTION private.perf_plan_visible(p_plan uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT CASE private.my_role()
    WHEN 'admin' THEN true WHEN 'staff' THEN true
    WHEN 'org_manager' THEN p.org_id=private.my_org()
    WHEN 'org_entry' THEN p.org_id=private.my_org()
    WHEN 'developer' THEN p.status<>'draft' OR private.is_test_org(p.org_id)
    WHEN 'viewer' THEN p.status<>'draft'
    ELSE false END
  FROM public.perf_plans p WHERE p.id=p_plan
$$;

CREATE OR REPLACE FUNCTION public.submit_perf_document(p_module text,p_record uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; v_org text; v_plan public.perf_plans; v_report public.perf_reports;
BEGIN
  IF p_module NOT IN ('kpi_goals','kpi_matrix','quarterly_report','annual_report') THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
  IF private.my_role()<>'org_manager' THEN RAISE EXCEPTION 'الإرسال لمسؤول المؤسسة فقط'; END IF;
  v_org:=private.perf_document_org(p_module,p_record);
  IF v_org IS NULL OR v_org<>private.my_org() THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  IF p_module IN ('kpi_goals','kpi_matrix') THEN
    SELECT * INTO v_plan FROM public.perf_plans WHERE id=p_record FOR UPDATE;
    IF p_module='kpi_goals' AND v_plan.status<>'draft' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    IF p_module='kpi_matrix' AND v_plan.status<>'objectives_approved' THEN RAISE EXCEPTION 'يجب اعتماد الأهداف قبل إرسال المصفوفة'; END IF;
  ELSE
    SELECT * INTO v_report FROM public.perf_reports WHERE id=p_record FOR UPDATE;
    SELECT * INTO v_plan FROM public.perf_plans WHERE id=v_report.plan_id;
    IF v_report.status='approved' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
    IF v_plan.status<>'matrix_approved' THEN RAISE EXCEPTION 'يجب اعتماد المصفوفة قبل إرسال التقرير'; END IF;
    IF p_module='quarterly_report' AND v_report.period NOT IN ('Q1','Q2','Q3','Q4') THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
    IF p_module='annual_report' AND v_report.period<>'annual' THEN RAISE EXCEPTION 'invalid_document_type'; END IF;
    IF p_module='annual_report' AND NOT EXISTS(SELECT 1 FROM public.perf_reports WHERE plan_id=v_report.plan_id AND period='Q4' AND status='approved') THEN RAISE EXCEPTION 'لا يُرسل التقرير السنوي قبل اعتماد تقرير Q4'; END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_module),hashtext(p_record::text));
  SELECT * INTO s FROM public.submissions WHERE module=p_module AND record_id=p_record AND status IN ('draft','returned','submitted','reviewed') FOR UPDATE;
  IF s.id IS NOT NULL AND s.status IN ('submitted','reviewed') THEN RAISE EXCEPTION 'submission_at_office'; END IF;
  IF s.id IS NULL THEN
    INSERT INTO public.submissions(org_id,module,record_id,origin,status,submitted_by,submitted_at)
    VALUES(v_org,p_module,p_record,'org','submitted',auth.uid(),now()) RETURNING * INTO s;
  ELSE
    UPDATE public.submissions SET status='submitted',submitted_by=auth.uid(),submitted_at=now(),return_note=NULL,returned_by=NULL,returned_at=NULL,updated_at=now() WHERE id=s.id RETURNING * INTO s;
  END IF;
  PERFORM private.notify(ARRAY['admin','staff']::public.app_role[],NULL,'submission_submitted','submission_submitted',v_org,'/submissions/'||s.id);
  IF private.is_test_org(v_org) THEN PERFORM private.notify(ARRAY['developer']::public.app_role[],NULL,'submission_submitted','submission_submitted',v_org,'/submissions/'||s.id); END IF;
  RETURN s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.sync_perf_document_submission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
BEGIN
  IF NEW.module IN ('quarterly_report','annual_report') AND NEW.record_id IS NOT NULL THEN
    PERFORM set_config('perf.document_tx','on',true);
    IF NEW.status IN ('submitted','reviewed') THEN UPDATE public.perf_reports SET submitted_at=coalesce(NEW.submitted_at,now()) WHERE id=NEW.record_id;
    ELSIF NEW.status='returned' THEN UPDATE public.perf_reports SET submitted_at=NULL WHERE id=NEW.record_id; END IF;
    PERFORM set_config('perf.document_tx','off',true);
  END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER sync_perf_document_submission AFTER INSERT OR UPDATE OF status,submitted_at ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.sync_perf_document_submission();

CREATE OR REPLACE FUNCTION public.approve_perf_document(p_id uuid,p_snapshot jsonb DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; v_report public.perf_reports; v_id uuid;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'الاعتماد للمسؤول فقط'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') OR s.module NOT IN ('kpi_goals','kpi_matrix','quarterly_report','annual_report') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  PERFORM set_config('app.submission_id',p_id::text,true);
  IF s.module='kpi_goals' THEN PERFORM public.transition_perf_plan(s.record_id,'objectives_approved',NULL); v_id:=s.record_id;
  ELSIF s.module='kpi_matrix' THEN PERFORM public.transition_perf_plan(s.record_id,'matrix_approved',NULL); v_id:=s.record_id;
  ELSE
    SELECT * INTO v_report FROM public.perf_reports WHERE id=s.record_id;
    v_id:=public.approve_perf_report(v_report.plan_id,v_report.period,p_snapshot);
  END IF;
  UPDATE public.submissions SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=s.id RETURNING * INTO s;
  PERFORM private.notify_requester(s,'submission_approved','submission_approved');
  PERFORM set_config('app.submission_id','',true);
  RETURN v_id;
END $f$;

CREATE OR REPLACE FUNCTION public.admin_approve_perf_plan(p_plan uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE p public.perf_plans;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'الاعتماد للمسؤول فقط'; END IF;
  SELECT * INTO p FROM public.perf_plans WHERE id=p_plan FOR UPDATE;
  IF p.id IS NULL OR p.status='matrix_approved' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF p.status='draft' THEN PERFORM public.transition_perf_plan(p.id,'objectives_approved',NULL); END IF;
  PERFORM public.transition_perf_plan(p.id,'matrix_approved',NULL);
  PERFORM private.notify(ARRAY['org_manager','org_entry']::public.app_role[],p.org_id,'plan_approved','plan_approved',p.org_id,'/portal');
END $f$;

CREATE OR REPLACE FUNCTION public.request_perf_correction(p_report uuid,p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.perf_reports; p public.perf_plans; s public.submissions;
BEGIN
  IF private.my_role()<>'org_manager' THEN RAISE EXCEPTION 'طلب التصحيح لمسؤول المؤسسة فقط'; END IF;
  IF length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'سبب التصحيح مطلوب (10 أحرف على الأقل)'; END IF;
  SELECT * INTO r FROM public.perf_reports WHERE id=p_report; SELECT * INTO p FROM public.perf_plans WHERE id=r.plan_id;
  IF r.id IS NULL OR r.status<>'approved' OR p.org_id<>private.my_org() THEN RAISE EXCEPTION 'forbidden_record'; END IF;
  IF EXISTS(SELECT 1 FROM public.submissions WHERE module='correction_request' AND record_id=p_report AND status IN ('draft','submitted','returned','reviewed')) THEN RAISE EXCEPTION 'correction_request_open'; END IF;
  INSERT INTO public.submissions(org_id,module,record_id,origin,status,request_note,submitted_by,submitted_at)
  VALUES(p.org_id,'correction_request',p_report,'org','submitted',btrim(p_reason),auth.uid(),now()) RETURNING * INTO s;
  PERFORM private.notify(ARRAY['admin']::public.app_role[],NULL,'correction_requested','correction_requested',p.org_id,'/submissions/'||s.id);
  RETURN s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.resolve_correction_request(p_id uuid,p_decision text,p_note text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions; r public.perf_reports;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF p_decision NOT IN ('corrected','reopened','rejected') OR length(btrim(coalesce(p_note,'')))=0 THEN RAISE EXCEPTION 'response_required'; END IF;
  SELECT * INTO s FROM public.submissions WHERE id=p_id AND module='correction_request' FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  SELECT * INTO r FROM public.perf_reports WHERE id=s.record_id;
  IF p_decision='corrected' AND NOT EXISTS(SELECT 1 FROM public.perf_corrections c WHERE c.plan_id=r.plan_id AND c.period=r.period AND c.changed_at>=s.created_at) THEN RAISE EXCEPTION 'correction_required'; END IF;
  IF p_decision='reopened' AND r.status<>'draft' THEN RAISE EXCEPTION 'reopen_required'; END IF;
  UPDATE public.submissions SET status='approved',resolution=p_decision,response_note=btrim(p_note),approved_by=auth.uid(),approved_at=now(),closed_at=now(),updated_at=now() WHERE id=s.id RETURNING * INTO s;
  PERFORM private.notify_requester(s,'correction_resolved','correction_resolved');
END $f$;

CREATE OR REPLACE FUNCTION public.submission_reviewer_changes(p_id uuid) RETURNS TABLE(table_name text,record_id text,changed_fields text[],old_data jsonb,new_data jsonb,changed_by uuid,changed_by_name text,changed_at timestamptz) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE s public.submissions;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id;
  IF s.id IS NULL OR NOT private.submission_visible(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  RETURN QUERY SELECT a.table_name,a.record_id,a.changed_fields,a.old_data,a.new_data,a.changed_by,coalesce(ur.display_name,a.changed_by::text),a.changed_at
    FROM public.audit_log a LEFT JOIN public.user_roles ur ON ur.user_id=a.changed_by
    WHERE a.submission_id=p_id AND a.action IN ('insert','update','delete') ORDER BY a.changed_at;
END $f$;

CREATE OR REPLACE FUNCTION public.perf_submission_write_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r jsonb; oldr jsonb; v_plan uuid; v_state text; q int; v_module text;
BEGIN
  IF current_setting('perf.document_tx',true)='on' OR current_setting('perf.correction',true)='on' OR current_setting('perf.report_tx',true)='on' THEN RETURN coalesce(NEW,OLD); END IF;
  r:=to_jsonb(NEW); oldr:=to_jsonb(OLD);
  IF TG_TABLE_NAME='perf_plans' THEN
    IF TG_OP='UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    IF NOT private.perf_plan_stage_can_write(coalesce(NEW.id,OLD.id)) THEN RAISE EXCEPTION 'الوثيقة لدى المكتب أو غير متاحة للتعديل'; END IF;
  ELSIF TG_TABLE_NAME='perf_kpis' THEN
    v_plan:=coalesce(NEW.plan_id,OLD.plan_id); SELECT status INTO v_state FROM public.perf_plans WHERE id=v_plan;
    IF v_state='matrix_approved' THEN
      FOR q IN 1..4 LOOP
        IF (r->>('q'||q||'_actual')) IS DISTINCT FROM (oldr->>('q'||q||'_actual')) AND NOT private.perf_quarter_can_write(v_plan,'Q'||q) THEN RAISE EXCEPTION 'تقرير الربع لدى المكتب أو غير متاح للتعديل'; END IF;
      END LOOP;
    ELSIF NOT private.perf_plan_stage_can_write(v_plan) THEN RAISE EXCEPTION 'الوثيقة لدى المكتب أو غير متاحة للتعديل'; END IF;
  ELSIF TG_TABLE_NAME='perf_activities' THEN
    IF TG_OP IN ('UPDATE','DELETE') AND NOT private.perf_quarter_can_write(OLD.plan_id,OLD.quarter) THEN RAISE EXCEPTION 'تقرير الربع لدى المكتب أو غير متاح للتعديل'; END IF;
    IF TG_OP IN ('INSERT','UPDATE') AND NOT private.perf_quarter_can_write(NEW.plan_id,NEW.quarter) THEN RAISE EXCEPTION 'تقرير الربع لدى المكتب أو غير متاح للتعديل'; END IF;
  ELSIF TG_TABLE_NAME='perf_reports' THEN
    v_module:=CASE WHEN coalesce(NEW.period,OLD.period)='annual' THEN 'annual_report' ELSE 'quarterly_report' END;
    IF TG_OP='UPDATE' AND NEW.office_comment IS DISTINCT FROM OLD.office_comment AND private.my_role() NOT IN ('admin','staff') THEN RAISE EXCEPTION 'تعليق المكتب للمكتب فقط'; END IF;
    IF TG_OP='UPDATE' AND NOT private.perf_document_can_write(v_module,OLD.id) THEN RAISE EXCEPTION 'التقرير لدى المكتب أو غير متاح للتعديل'; END IF;
    IF TG_OP='INSERT' AND NOT private.perf_org_scope(private.perf_plan_org(NEW.plan_id)) THEN RAISE EXCEPTION 'forbidden'; END IF;
  END IF;
  RETURN coalesce(NEW,OLD);
END $f$;
CREATE TRIGGER perf_submission_plan_guard BEFORE UPDATE OR DELETE ON public.perf_plans FOR EACH ROW EXECUTE FUNCTION public.perf_submission_write_guard();
CREATE TRIGGER perf_submission_kpi_guard BEFORE INSERT OR UPDATE OR DELETE ON public.perf_kpis FOR EACH ROW EXECUTE FUNCTION public.perf_submission_write_guard();
CREATE TRIGGER perf_submission_activity_guard BEFORE INSERT OR UPDATE OR DELETE ON public.perf_activities FOR EACH ROW EXECUTE FUNCTION public.perf_submission_write_guard();
CREATE TRIGGER perf_submission_report_guard BEFORE INSERT OR UPDATE ON public.perf_reports FOR EACH ROW EXECUTE FUNCTION public.perf_submission_write_guard();

DROP POLICY IF EXISTS acc_read ON public.perf_plans; DROP POLICY IF EXISTS acc_write ON public.perf_plans;
DROP POLICY IF EXISTS acc_read ON public.perf_kpis; DROP POLICY IF EXISTS acc_write ON public.perf_kpis;
DROP POLICY IF EXISTS acc_read ON public.perf_activities; DROP POLICY IF EXISTS acc_write ON public.perf_activities;
DROP POLICY IF EXISTS acc_read ON public.perf_reports; DROP POLICY IF EXISTS acc_write ON public.perf_reports;
CREATE POLICY acc_read ON public.perf_plans FOR SELECT TO authenticated USING(private.perf_plan_visible(id));
CREATE POLICY acc_write ON public.perf_plans FOR ALL TO authenticated USING(private.perf_org_scope(org_id)) WITH CHECK(private.perf_org_scope(org_id));
CREATE POLICY acc_read ON public.perf_kpis FOR SELECT TO authenticated USING(private.perf_plan_visible(plan_id));
CREATE POLICY acc_write ON public.perf_kpis FOR ALL TO authenticated USING(private.perf_org_scope(private.perf_plan_org(plan_id))) WITH CHECK(private.perf_org_scope(private.perf_plan_org(plan_id)));
CREATE POLICY acc_read ON public.perf_activities FOR SELECT TO authenticated USING(private.perf_plan_visible(plan_id));
CREATE POLICY acc_write ON public.perf_activities FOR ALL TO authenticated USING(private.perf_org_scope(private.perf_plan_org(plan_id))) WITH CHECK(private.perf_org_scope(private.perf_plan_org(plan_id)));
CREATE POLICY acc_read ON public.perf_reports FOR SELECT TO authenticated USING(private.perf_report_visible(id));
CREATE POLICY acc_write ON public.perf_reports FOR ALL TO authenticated USING(private.perf_org_scope(private.perf_plan_org(plan_id))) WITH CHECK(private.perf_org_scope(private.perf_plan_org(plan_id)));
DROP POLICY IF EXISTS acc_insert ON public.uploads;
CREATE POLICY acc_insert ON public.uploads FOR INSERT TO authenticated WITH CHECK(private.can_edit_org(org_id) OR (private.my_role() IN ('org_manager','org_entry') AND org_id=private.my_org() AND data_type IN ('partnerships','قالب متابعة الأداء')));

REVOKE EXECUTE ON FUNCTION public.submit_perf_document(text,uuid),public.approve_perf_document(uuid,jsonb),public.admin_approve_perf_plan(uuid),public.request_perf_correction(uuid,text),public.resolve_correction_request(uuid,text,text),public.submission_reviewer_changes(uuid) FROM anon,public;
GRANT EXECUTE ON FUNCTION public.submit_perf_document(text,uuid),public.approve_perf_document(uuid,jsonb),public.admin_approve_perf_plan(uuid),public.request_perf_correction(uuid,text),public.resolve_correction_request(uuid,text,text),public.submission_reviewer_changes(uuid) TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;