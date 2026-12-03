ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS org_id text,
  ADD COLUMN IF NOT EXISTS params jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.notifications n
SET org_id = COALESCE(n.org_id, u.org_id),
    params = CASE WHEN n.params = '{}'::jsonb THEN jsonb_strip_nulls(jsonb_build_object('body',NULLIF(n.body,''),'orgId',u.org_id,'uploadId',CASE WHEN n.dedupe_key LIKE 'extraction_pending:%' THEN substring(n.dedupe_key from 19) ELSE NULL END)) ELSE n.params END
FROM public.uploads u
WHERE n.dedupe_key = 'extraction_pending:'||u.id::text;

UPDATE public.notifications n
SET org_id = body,
    params = CASE WHEN params = '{}'::jsonb THEN jsonb_build_object('orgId',body) ELSE params END
WHERE org_id IS NULL AND EXISTS(SELECT 1 FROM public.organizations o WHERE o.id=n.body);

CREATE OR REPLACE FUNCTION private.is_test_account(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='public' AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=p_user AND (ur.display_name LIKE 'test-%' OR ur.org_id='TESTORG'))
$$;

CREATE OR REPLACE FUNCTION private.notify_user(p_user uuid,p_org text,p_type text,p_title text,p_link text,p_dedupe text,p_params jsonb DEFAULT '{}'::jsonb,p_test_context boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_test boolean;
BEGIN
  v_test:=COALESCE(p_test_context,CASE WHEN p_org IS NOT NULL THEN private.is_test_org(p_org) ELSE NULL END);
  INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key,org_id,params)
  SELECT ur.user_id,p_type,p_title,'',p_link,p_dedupe,p_org,COALESCE(p_params,'{}'::jsonb)
  FROM public.user_roles ur
  WHERE ur.user_id=p_user AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
    AND (p_org IS NULL OR ur.org_id IS NULL OR ur.org_id=p_org)
    AND (v_test IS NULL OR v_test=private.is_test_account(ur.user_id))
  ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION private.notify_v2(p_roles public.app_role[],p_org text,p_type text,p_title text,p_link text,p_dedupe text,p_params jsonb DEFAULT '{}'::jsonb,p_test_context boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_test boolean;
BEGIN
  v_test:=COALESCE(p_test_context,CASE WHEN p_org IS NOT NULL THEN private.is_test_org(p_org) ELSE NULL END);
  INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key,org_id,params)
  SELECT ur.user_id,p_type,p_title,'',p_link,p_dedupe,p_org,COALESCE(p_params,'{}'::jsonb)
  FROM public.user_roles ur
  WHERE ur.role=ANY(p_roles) AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
    AND (p_org IS NULL OR ur.role NOT IN ('org_manager','org_entry') OR ur.org_id=p_org)
    AND (v_test IS NULL OR v_test=private.is_test_account(ur.user_id))
  ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION private.notify(p_roles public.app_role[],p_org text,p_type text,p_title text,p_body text,p_link text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path='public' AS $$
  SELECT private.notify_v2(p_roles,p_org,p_type,p_title,p_link,'legacy:'||p_type||':'||COALESCE(p_org,'')||':'||p_link,jsonb_strip_nulls(jsonb_build_object('body',NULLIF(p_body,''),'orgId',p_org)),NULL)
$$;

CREATE OR REPLACE FUNCTION private.notify_requester(s public.submissions,p_type text,p_title text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_link text; v_tab text; v_time text; v_key text; v_params jsonb;
BEGIN
  v_tab:=CASE s.module WHEN 'partnerships' THEN 'partnerships' WHEN 'institution_profile' THEN 'profile' WHEN 'kpi_goals' THEN 'plan' WHEN 'kpi_matrix' THEN 'plan' WHEN 'quarterly_report' THEN 'reports' WHEN 'annual_report' THEN 'reports' WHEN 'fin_report' THEN 'finance' WHEN 'correction_request' THEN CASE WHEN EXISTS(SELECT 1 FROM public.fin_reports f WHERE f.id=s.record_id) THEN 'finance' ELSE 'reports' END ELSE 'home' END;
  v_link:=CASE WHEN s.origin='org' THEN '/portal?tab='||v_tab||'&submission='||s.id ELSE '/submissions/'||s.id END;
  v_time:=COALESCE(CASE p_type WHEN 'submission_returned' THEN s.returned_at::text WHEN 'submission_approved' THEN s.approved_at::text WHEN 'correction_resolved' THEN s.closed_at::text ELSE s.updated_at::text END,s.id::text);
  v_key:='submission:'||s.id||':'||p_type||':'||v_time;
  v_params:=jsonb_strip_nulls(jsonb_build_object('orgId',s.org_id,'submissionId',s.id,'recordId',s.record_id,'module',s.module,'note',CASE WHEN p_type='submission_returned' THEN s.return_note ELSE NULL END,'resolution',s.resolution));
  IF s.origin='org' THEN
    PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],s.org_id,p_type,p_title,v_link,v_key,v_params);
  ELSIF s.created_by IS NOT NULL THEN
    PERFORM private.notify_user(s.created_by,s.org_id,p_type,p_title,v_link,v_key,v_params);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.submit_submission(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE s public.submissions;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status NOT IN ('draft','returned') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.submission_items WHERE submission_id=p_id) THEN RAISE EXCEPTION 'empty_submission'; END IF;
  IF s.origin='org' THEN
    IF NOT (private.my_role()='org_manager' AND s.org_id=private.my_org()) THEN RAISE EXCEPTION 'forbidden'; END IF;
    UPDATE public.submissions SET status='submitted',submitted_by=auth.uid(),submitted_at=now(),updated_at=now() WHERE id=p_id RETURNING * INTO s;
    PERFORM private.notify_v2(ARRAY['admin','staff']::public.app_role[],s.org_id,'submission_submitted','submission_submitted','/submissions/'||p_id,'submission:'||p_id||':submitted:'||s.submitted_at,jsonb_build_object('orgId',s.org_id,'submissionId',s.id,'module',s.module));
    RETURN 'submitted';
  END IF;
  IF NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.submissions SET status='reviewed',submitted_by=auth.uid(),submitted_at=now(),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() WHERE id=p_id RETURNING * INTO s;
  PERFORM private.notify_v2(ARRAY['admin']::public.app_role[],s.org_id,'submission_reviewed','submission_reviewed','/submissions/'||p_id,'submission:'||p_id||':reviewed:'||s.reviewed_at,jsonb_build_object('orgId',s.org_id,'submissionId',s.id,'module',s.module));
  RETURN 'reviewed';
END $$;

CREATE OR REPLACE FUNCTION public.submit_perf_document(p_module text,p_record uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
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
  PERFORM private.notify_v2(ARRAY['admin','staff']::public.app_role[],v_org,'submission_submitted','submission_submitted','/submissions/'||s.id,'submission:'||s.id||':submitted:'||s.submitted_at,jsonb_build_object('orgId',v_org,'submissionId',s.id,'recordId',p_record,'module',p_module));
  RETURN s.id;
END $$;

CREATE OR REPLACE FUNCTION public.review_submission(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE s public.submissions;
BEGIN
  SELECT * INTO s FROM public.submissions WHERE id=p_id FOR UPDATE;
  IF s.id IS NULL OR s.status<>'submitted' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF NOT private.can_handle_sub(s.org_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE public.submissions SET status='reviewed',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() WHERE id=p_id RETURNING * INTO s;
  PERFORM private.notify_v2(ARRAY['admin']::public.app_role[],s.org_id,'submission_reviewed','submission_reviewed','/submissions/'||p_id,'submission:'||p_id||':reviewed:'||s.reviewed_at,jsonb_build_object('orgId',s.org_id,'submissionId',s.id,'module',s.module));
END $$;

CREATE OR REPLACE FUNCTION public.request_perf_correction(p_report uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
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
  PERFORM private.notify_v2(ARRAY['admin']::public.app_role[],v_org,'correction_requested','correction_requested','/submissions/'||s.id,'submission:'||s.id||':correction_requested:'||s.submitted_at,jsonb_build_object('orgId',v_org,'submissionId',s.id,'recordId',p_report,'module',s.module));
  RETURN s.id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_approve_perf_plan(p_plan uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE p public.perf_plans;
BEGIN
  IF NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'الاعتماد للمسؤول فقط'; END IF;
  SELECT * INTO p FROM public.perf_plans WHERE id=p_plan FOR UPDATE;
  IF p.id IS NULL OR p.status='matrix_approved' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  IF p.status='draft' THEN PERFORM public.transition_perf_plan(p.id,'objectives_approved',NULL); END IF;
  PERFORM public.transition_perf_plan(p.id,'matrix_approved',NULL);
  SELECT * INTO p FROM public.perf_plans WHERE id=p_plan;
  PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],p.org_id,'plan_approved','plan_approved','/portal?tab=plan&record='||p.id,'plan:'||p.id||':approved:'||p.updated_at,jsonb_build_object('orgId',p.org_id,'recordId',p.id,'module','kpi_matrix'));
END $$;

CREATE OR REPLACE FUNCTION public.extraction_pending_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_key text; v_org text;
BEGIN
  IF NEW.approval_status='pending_approval' AND NEW.upload_id IS NOT NULL THEN
    SELECT org_id INTO v_org FROM public.uploads WHERE id=NEW.upload_id;
    v_key:='extraction_pending:'||NEW.upload_id;
    PERFORM private.notify_v2(ARRAY['admin']::public.app_role[],v_org,'extraction_pending','extraction_pending','/upload?upload='||NEW.upload_id,v_key,jsonb_strip_nulls(jsonb_build_object('orgId',v_org,'uploadId',NEW.upload_id,'fileName',NEW.file_name)));
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.set_extraction_approval(p_upload uuid,p_decision text,p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_count integer; v_uploader uuid; v_file text; v_from text; v_org text; v_type text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'admin only'; END IF;
  IF p_decision NOT IN ('approve','reject','revoke') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  IF p_decision IN ('reject','revoke') AND length(btrim(COALESCE(p_reason,'')))<10 THEN RAISE EXCEPTION 'reason_required'; END IF;
  v_from:=CASE p_decision WHEN 'revoke' THEN 'approved' ELSE 'pending_approval' END;
  PERFORM set_config('app.extraction_approval','on',true);
  IF p_decision='approve' THEN
    UPDATE public.document_extractions SET approval_status='approved',approved_by=auth.uid(),approved_at=now(),approval_reason=NULLIF(btrim(COALESCE(p_reason,'')),'') WHERE upload_id=p_upload AND approval_status IN ('pending_approval','rejected');
  ELSE
    UPDATE public.document_extractions SET approval_status=CASE p_decision WHEN 'reject' THEN 'rejected' ELSE 'pending_approval' END,approved_by=NULL,approved_at=NULL,approval_reason=btrim(p_reason) WHERE upload_id=p_upload AND approval_status=v_from;
  END IF;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  PERFORM set_config('app.extraction_approval','',true);
  IF v_count=0 THEN RAISE EXCEPTION 'nothing_to_change'; END IF;
  SELECT uploaded_by,file_name,org_id INTO v_uploader,v_file,v_org FROM public.uploads WHERE id=p_upload;
  UPDATE public.notifications SET read_at=now() WHERE dedupe_key='extraction_pending:'||p_upload AND read_at IS NULL;
  v_type:='extraction_'||CASE p_decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END;
  IF v_uploader IS NOT NULL THEN
    PERFORM private.notify_user(v_uploader,v_org,v_type,v_type,'/upload?upload='||p_upload,'extraction:'||p_upload||':'||p_decision,jsonb_strip_nulls(jsonb_build_object('orgId',v_org,'uploadId',p_upload,'fileName',v_file,'decision',p_decision,'reason',NULLIF(btrim(COALESCE(p_reason,'')),''))));
  END IF;
  RETURN v_count;
END $$;

REVOKE EXECUTE ON FUNCTION private.is_test_account(uuid) FROM PUBLIC,anon;
REVOKE EXECUTE ON FUNCTION private.notify_user(uuid,text,text,text,text,text,jsonb,boolean) FROM PUBLIC,anon;
REVOKE EXECUTE ON FUNCTION private.notify_v2(public.app_role[],text,text,text,text,text,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.is_test_account(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION private.notify_user(uuid,text,text,text,text,text,jsonb,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION private.notify_v2(public.app_role[],text,text,text,text,text,jsonb,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.open_notification(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE n public.notifications; s public.submissions; u public.uploads;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_active_user() THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO n FROM public.notifications WHERE id=p_id AND user_id=auth.uid();
  IF n.id IS NULL THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  UPDATE public.notifications SET read_at=COALESCE(read_at,now()) WHERE id=n.id;
  IF n.params ? 'submissionId' THEN
    SELECT * INTO s FROM public.submissions WHERE id=(n.params->>'submissionId')::uuid;
    IF s.id IS NULL OR NOT (s.org_id=private.my_org() OR private.can_handle_sub(s.org_id)) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  ELSIF n.params ? 'uploadId' THEN
    SELECT * INTO u FROM public.uploads WHERE id=(n.params->>'uploadId')::uuid;
    IF u.id IS NULL OR NOT (u.uploaded_by=auth.uid() OR private.has_role(auth.uid(),'admin')) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  ELSIF n.org_id IS NOT NULL AND private.my_org() IS NOT NULL AND n.org_id<>private.my_org() THEN
    RETURN jsonb_build_object('status','unavailable');
  END IF;
  IF n.link IS NULL OR n.link NOT LIKE '/%' THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  RETURN jsonb_build_object('status','available','link',n.link);
END $$;

REVOKE EXECUTE ON FUNCTION public.open_notification(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_notification(uuid) TO authenticated,service_role;
