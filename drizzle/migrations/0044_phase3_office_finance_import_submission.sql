CREATE OR REPLACE FUNCTION public.submit_office_fin_report(p_record uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r public.fin_reports; s public.submissions;
BEGIN
  IF private.my_role()<>'staff' THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO r FROM public.fin_reports WHERE id=p_record FOR UPDATE;
  IF r.id IS NULL OR r.status<>'draft' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
  SELECT * INTO s FROM public.submissions WHERE module='fin_report' AND record_id=p_record AND origin='office' AND status IN ('draft','returned','submitted','reviewed') FOR UPDATE;
  IF s.id IS NULL THEN
    INSERT INTO public.submissions(org_id,module,record_id,origin,status,submitted_by,submitted_at,reviewed_by,reviewed_at) VALUES(r.org_id,'fin_report',p_record,'office','reviewed',auth.uid(),now(),auth.uid(),now()) RETURNING * INTO s;
  ELSIF s.status IN ('submitted','reviewed') THEN RAISE EXCEPTION 'submission_at_office';
  ELSE UPDATE public.submissions SET status='reviewed',submitted_by=auth.uid(),submitted_at=now(),reviewed_by=auth.uid(),reviewed_at=now(),return_note=NULL,updated_at=now() WHERE id=s.id RETURNING * INTO s; END IF;
  PERFORM private.notify(ARRAY['admin']::public.app_role[],NULL,'submission_reviewed','submission_reviewed',r.org_id,'/submissions/'||s.id);
  RETURN s.id;
END $f$;
REVOKE EXECUTE ON FUNCTION public.submit_office_fin_report(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_office_fin_report(uuid) TO authenticated;