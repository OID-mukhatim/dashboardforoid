CREATE OR REPLACE FUNCTION public.my_finance_alert_source() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_org text;
BEGIN
 IF private.my_role() IS NULL OR private.my_role() NOT IN ('org_manager','org_entry') THEN RAISE EXCEPTION 'forbidden'; END IF;
 v_org:=private.my_org(); IF v_org IS NULL THEN RAISE EXCEPTION 'forbidden'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(to_jsonb(r)||jsonb_build_object('receivables',(SELECT coalesce(jsonb_agg(to_jsonb(c)),'[]') FROM public.fin_receivables c WHERE c.report_id=r.id),'payables',(SELECT coalesce(jsonb_agg(to_jsonb(c)),'[]') FROM public.fin_payables c WHERE c.report_id=r.id),'lines','[]'::jsonb,'cash','[]'::jsonb,'notes','[]'::jsonb)),'[]') FROM public.fin_reports r WHERE r.org_id=v_org);
END $$;
REVOKE ALL ON FUNCTION public.my_finance_alert_source() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.my_finance_alert_source() TO authenticated;
