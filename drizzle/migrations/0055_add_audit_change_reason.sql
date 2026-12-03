ALTER TABLE public.audit_log ADD COLUMN reason text;
COMMENT ON COLUMN public.audit_log.reason IS 'Optional written reason captured from app.audit_reason for an audited change.';

CREATE OR REPLACE FUNCTION public.audit_row_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o jsonb; n jsonb; r jsonb; fields text[]; v_sub uuid; v_plan uuid; v_module text; v_state text; v_org text; q int; v_fin uuid;
BEGIN
  IF TG_OP='INSERT' THEN n:=to_jsonb(NEW); ELSIF TG_OP='UPDATE' THEN o:=to_jsonb(OLD); n:=to_jsonb(NEW); ELSE o:=to_jsonb(OLD); END IF;
  IF TG_OP='UPDATE' THEN SELECT coalesce(array_agg(k ORDER BY k),'{}') INTO fields FROM jsonb_object_keys(n)k WHERE (n->k) IS DISTINCT FROM (o->k) AND k<>'updated_at'; IF cardinality(fields)=0 THEN RETURN NEW; END IF; END IF;
  IF TG_OP IN ('INSERT','DELETE') AND TG_TABLE_NAME IN ('fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes') THEN SELECT array_agg(k ORDER BY k) INTO fields FROM jsonb_object_keys(coalesce(n,o))k WHERE k NOT IN ('id','report_id'); END IF; r:=coalesce(n,o); v_sub:=nullif(current_setting('app.submission_id',true),'')::uuid;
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
  INSERT INTO public.audit_log(table_name,record_id,org_id,action,changed_by,old_data,new_data,changed_fields,submission_id,import_batch_id,reason)
  VALUES(TG_TABLE_NAME,coalesce(r->>'id',r->>'org_id'),CASE WHEN TG_TABLE_NAME IN ('institutions','organizations') THEN r->>'id' ELSE coalesce(v_org,r->>'org_id',r->>'entity_code') END,lower(TG_OP),auth.uid(),o,n,fields,v_sub,nullif(current_setting('app.import_batch_id',true),'')::uuid,nullif(current_setting('app.audit_reason',true),''));
  RETURN coalesce(NEW,OLD);
END $function$;