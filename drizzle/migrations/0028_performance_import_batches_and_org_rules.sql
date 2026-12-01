CREATE OR REPLACE FUNCTION public.commit_perf_import(p_org text,p_year integer,p_upload uuid,p_payload jsonb,p_allow_definitions boolean,p_revision text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE plan public.perf_plans; item jsonb; a public.perf_activities; rep public.perf_reports; rows jsonb:='[]'; existing_id uuid; v_batch uuid; v_rev jsonb:='[]'; v_before jsonb; v_after jsonb; v_before_kpis jsonb:='[]'; v_kpi public.perf_kpis; v_id uuid; v_file text; q int; v_locked boolean; v_report_id uuid; v_annual_stats jsonb; v_plan_new boolean:=false;
BEGIN
 IF NOT private.perf_org_scope(p_org) THEN RAISE EXCEPTION 'غير مصرح لك بالاستيراد لهذه المؤسسة'; END IF;
 IF private.my_role() IN ('org_manager','org_entry') AND p_org<>private.my_org() THEN RAISE EXCEPTION 'import_org_mismatch'; END IF;
 SELECT file_name INTO v_file FROM public.uploads WHERE id=p_upload AND data_type='قالب متابعة الأداء';
 IF v_file IS NULL THEN RAISE EXCEPTION 'invalid_upload'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_org),p_year);
 SELECT * INTO plan FROM public.perf_plans WHERE org_id=p_org AND plan_year=p_year FOR UPDATE;
 IF (plan.id IS NOT NULL AND plan.updated_at IS DISTINCT FROM p_revision::timestamptz) OR (plan.id IS NULL AND p_revision IS NOT NULL) THEN RAISE EXCEPTION 'stale_preview'; END IF;
 IF plan.id IS NOT NULL AND EXISTS(SELECT 1 FROM public.submissions s WHERE s.record_id=plan.id AND s.module=CASE plan.status WHEN 'draft' THEN 'kpi_goals' WHEN 'objectives_approved' THEN 'kpi_matrix' ELSE 'kpi_matrix' END AND s.status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'document_at_office'; END IF;
 IF plan.id IS NOT NULL THEN
  SELECT r.id INTO v_report_id FROM public.perf_reports r WHERE r.plan_id=plan.id AND r.period=p_payload->>'period';
  IF v_report_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.submissions s WHERE s.record_id=v_report_id AND s.module='quarterly_report' AND s.status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'document_at_office'; END IF;
 END IF;
 INSERT INTO public.import_batches(upload_type,org_id,file_name,upload_id) VALUES('performance',p_org,v_file,p_upload) RETURNING id INTO v_batch;
 PERFORM set_config('app.import_batch_id',v_batch::text,true);
 IF plan.id IS NULL THEN
  INSERT INTO public.perf_plans(org_id,plan_year,fiscal_type) SELECT p_org,p_year,fiscal_type FROM public.organizations WHERE id=p_org AND status='active' RETURNING * INTO plan;
  v_plan_new:=true;
 END IF;
 IF plan.id IS NULL THEN RAISE EXCEPTION 'unknown_organization'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'kpis') x GROUP BY x->>'code' HAVING count(*)>1) THEN RAISE EXCEPTION 'duplicate_code'; END IF;
 IF plan.status='draft' THEN
  IF (SELECT count(DISTINCT x->>'perspective') FROM jsonb_array_elements(p_payload->'kpis') x)<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'kpis') x GROUP BY x->>'perspective' HAVING abs(sum((x->>'weight')::numeric)-25)>0.000001) THEN RAISE EXCEPTION 'matrix_incomplete'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(k)),'[]') INTO v_before_kpis FROM public.perf_kpis k WHERE plan_id=plan.id;
  FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'kpis') LOOP
   SELECT id INTO existing_id FROM public.perf_kpis WHERE plan_id=plan.id AND code=item->>'code';
   rows:=rows||jsonb_build_array((item-'id')||jsonb_build_object('id',existing_id));
  END LOOP;
  FOR item IN SELECT value FROM jsonb_array_elements(v_before_kpis) LOOP
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_payload->'kpis') x WHERE x->>'code'=item->>'code') THEN rows:=rows||jsonb_build_array(item); END IF;
  END LOOP;
  SELECT * INTO plan FROM public.perf_plans WHERE id=plan.id;
  PERFORM public.mutate_perf_kpis(plan.id,plan.updated_at::text,rows);
  FOR v_kpi IN SELECT * FROM public.perf_kpis WHERE plan_id=plan.id LOOP
   SELECT value INTO v_before FROM jsonb_array_elements(v_before_kpis) x WHERE x.value->>'id'=v_kpi.id::text;
   v_after:=to_jsonb(v_kpi);
   IF v_before IS DISTINCT FROM v_after THEN v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_kpis','id',v_kpi.id,'action',CASE WHEN v_before IS NULL THEN 'insert' ELSE 'update' END,'before',v_before,'after',v_after)); END IF;
  END LOOP;
 ELSIF plan.status='objectives_approved' THEN
  FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'kpis') LOOP
   SELECT * INTO v_kpi FROM public.perf_kpis WHERE plan_id=plan.id AND code=item->>'code';
   IF v_kpi.id IS NULL OR (v_kpi.objective,v_kpi.name,v_kpi.perspective,v_kpi.seq,v_kpi.code) IS DISTINCT FROM (item->>'objective',item->>'name',item->>'perspective',(item->>'seq')::integer,item->>'code') THEN RAISE EXCEPTION 'الأهداف معتمدة — تغيير التعريف مرفوض'; END IF;
   v_before:=to_jsonb(v_kpi);
   UPDATE public.perf_kpis SET measurement=item->>'measurement',role=item->>'role',unit=item->>'unit',polarity=item->>'polarity',calc_method=item->>'calc_method',weight=(item->>'weight')::numeric,baseline=(item->>'baseline')::numeric,annual_target=(item->>'annual_target')::numeric,q1_plan=(item->>'q1_plan')::numeric,q2_plan=(item->>'q2_plan')::numeric,q3_plan=(item->>'q3_plan')::numeric,q4_plan=(item->>'q4_plan')::numeric,description=item->>'description',department=item->>'department',calculation_formula=item->>'calculation_formula',data_sources=item->>'data_sources',related_kpis=item->>'related_kpis',enablers=item->>'enablers',notes=item->>'notes' WHERE id=v_kpi.id RETURNING * INTO v_kpi;
   v_after:=to_jsonb(v_kpi);
   IF v_before IS DISTINCT FROM v_after THEN v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_kpis','id',v_kpi.id,'action','update','before',v_before,'after',v_after)); END IF;
  END LOOP;
 ELSE
  FOR item IN SELECT value FROM jsonb_array_elements(p_payload->'kpis') LOOP
   SELECT * INTO v_kpi FROM public.perf_kpis WHERE plan_id=plan.id AND code=item->>'code';
   IF v_kpi.id IS NULL THEN RAISE EXCEPTION 'identity_missing'; END IF;
   IF (to_jsonb(v_kpi)-ARRAY['id','plan_id','q1_actual','q2_actual','q3_actual','q4_actual','description','department','calculation_formula','calc_formula_status','calc_formula_approved_by','calc_formula_approved_at','data_sources','related_kpis','enablers','notes']) IS DISTINCT FROM (item-ARRAY['id','plan_id','q1_actual','q2_actual','q3_actual','q4_actual','description','department','calculation_formula','calc_formula_status','calc_formula_approved_by','calc_formula_approved_at','data_sources','related_kpis','enablers','notes']) THEN RAISE EXCEPTION 'المصفوفة معتمدة — تغيير التعريف مرفوض'; END IF;
   v_before:=to_jsonb(v_kpi);
   FOR q IN 1..4 LOOP
    v_locked:=public.perf_quarter_locked(plan.id,'Q'||q) OR NOT private.perf_quarter_can_write(plan.id,'Q'||q);
    IF NOT v_locked THEN EXECUTE format('UPDATE public.perf_kpis SET q%s_actual=$1 WHERE id=$2',q) USING (item->>('q'||q||'_actual'))::numeric,v_kpi.id; END IF;
   END LOOP;
   UPDATE public.perf_kpis SET description=item->>'description',department=item->>'department',calculation_formula=item->>'calculation_formula',data_sources=item->>'data_sources',related_kpis=item->>'related_kpis',enablers=item->>'enablers',notes=item->>'notes' WHERE id=v_kpi.id RETURNING * INTO v_kpi;
   v_after:=to_jsonb(v_kpi);
   IF v_before IS DISTINCT FROM v_after THEN v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_kpis','id',v_kpi.id,'action','update','before',v_before,'after',v_after)); END IF;
  END LOOP;
 END IF;
 IF plan.status='draft' THEN
  FOR item IN SELECT value FROM jsonb_array_elements(coalesce(p_payload->'activities','[]')) LOOP
   SELECT * INTO a FROM public.perf_activities WHERE plan_id=plan.id AND quarter=item->>'quarter' AND activity_type=item->>'activity_type' AND title=item->>'title' LIMIT 1;
   IF a.id IS NULL THEN
    SELECT * INTO a FROM jsonb_populate_record(NULL::public.perf_activities,item||jsonb_build_object('id',gen_random_uuid(),'plan_id',plan.id,'kpi_id',NULL));
    INSERT INTO public.perf_activities SELECT a.* RETURNING * INTO a; v_before:=NULL; v_after:=to_jsonb(a); v_id:=a.id;
    v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_activities','id',v_id,'action','insert','before',v_before,'after',v_after));
   ELSE
    v_before:=to_jsonb(a);
    UPDATE public.perf_activities SET target_group=item->>'target_group',implementer=item->>'implementer',beneficiaries=(item->>'beneficiaries')::numeric,planned=(item->>'planned')::numeric,achieved=(item->>'achieved')::numeric,kpi_code=item->>'kpi_code',kpi_id=NULL,notes=item->>'notes' WHERE id=a.id RETURNING * INTO a;
    v_after:=to_jsonb(a); IF v_before IS DISTINCT FROM v_after THEN v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_activities','id',a.id,'action','update','before',v_before,'after',v_after)); END IF;
   END IF;
  END LOOP;
  SELECT * INTO rep FROM jsonb_populate_record(NULL::public.perf_reports,p_payload->'report');
  v_annual_stats:=rep.annual_stats;
  SELECT to_jsonb(r) INTO v_before FROM public.perf_reports r WHERE plan_id=plan.id AND period=rep.period;
  INSERT INTO public.perf_reports(id,plan_id,period,executive_summary,planned_beneficiaries,annual_stats,achievements,challenges,proposals) VALUES(gen_random_uuid(),plan.id,rep.period,rep.executive_summary,rep.planned_beneficiaries,CASE WHEN rep.period='annual' THEN rep.annual_stats ELSE '[]'::jsonb END,rep.achievements,rep.challenges,rep.proposals)
  ON CONFLICT(plan_id,period) DO UPDATE SET executive_summary=EXCLUDED.executive_summary,planned_beneficiaries=EXCLUDED.planned_beneficiaries,annual_stats=EXCLUDED.annual_stats,achievements=EXCLUDED.achievements,challenges=EXCLUDED.challenges,proposals=EXCLUDED.proposals RETURNING * INTO rep;
  v_after:=to_jsonb(rep); v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_reports','id',rep.id,'action',CASE WHEN v_before IS NULL THEN 'insert' ELSE 'update' END,'before',v_before,'after',v_after));
  IF rep.period<>'annual' AND jsonb_array_length(coalesce(v_annual_stats,'[]'::jsonb))>0 AND NOT EXISTS(SELECT 1 FROM public.perf_reports r WHERE r.plan_id=plan.id AND r.period='annual' AND r.status='approved') THEN
   SELECT to_jsonb(r) INTO v_before FROM public.perf_reports r WHERE plan_id=plan.id AND period='annual';
   INSERT INTO public.perf_reports(id,plan_id,period,annual_stats,achievements,challenges,proposals) VALUES(gen_random_uuid(),plan.id,'annual',v_annual_stats,'[]'::jsonb,'[]'::jsonb,'[]'::jsonb) ON CONFLICT(plan_id,period) DO UPDATE SET annual_stats=EXCLUDED.annual_stats RETURNING * INTO rep;
   v_after:=to_jsonb(rep); v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_reports','id',rep.id,'action',CASE WHEN v_before IS NULL THEN 'insert' ELSE 'update' END,'before',v_before,'after',v_after));
  END IF;
 END IF;
 SELECT to_jsonb(p) INTO v_before FROM public.perf_plans p WHERE id=plan.id;
 UPDATE public.perf_plans SET prepared_by=p_payload->>'prepared_by',approved_by=CASE WHEN status='draft' THEN p_payload->>'approved_by' ELSE approved_by END,source_upload_id=p_upload WHERE id=plan.id RETURNING * INTO plan;
 v_after:=to_jsonb(plan);
 IF v_plan_new THEN v_rev:=jsonb_build_array(jsonb_build_object('table','perf_plans','id',plan.id,'action','insert','before',NULL,'after',v_after))||v_rev;
 ELSIF v_before IS DISTINCT FROM v_after THEN v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','perf_plans','id',plan.id,'action','update','before',v_before,'after',v_after)); END IF;
 UPDATE public.import_batches SET reversal_data=v_rev,accepted_rows=(SELECT count(*) FROM jsonb_array_elements(v_rev)),rejected_rows=coalesce((p_payload->'import_meta'->>'rejected')::integer,0) WHERE id=v_batch;
 UPDATE public.uploads SET status='processed',org_id=p_org,period=p_payload->>'period',rows_extracted=jsonb_array_length(p_payload->'kpis'),extracted_summary=jsonb_build_object('plan_id',plan.id,'year',p_year,'import_batch_id',v_batch) WHERE id=p_upload;
 PERFORM set_config('app.import_batch_id','',true);
 RETURN plan.id;
END $f$;

CREATE OR REPLACE FUNCTION public.revert_import_batch(p_batch uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE b public.import_batches; item jsonb; v_current jsonb; v_assign text; i integer; v_plan uuid;
BEGIN
 SELECT * INTO b FROM public.import_batches WHERE id=p_batch FOR UPDATE;
 IF b.id IS NULL OR b.status<>'active' THEN RAISE EXCEPTION 'invalid_batch'; END IF;
 IF NOT (private.has_role(auth.uid(),'admin') OR b.imported_by=auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF b.upload_type='partnerships' THEN
  IF EXISTS(SELECT 1 FROM public.submission_items si JOIN public.submissions s ON s.id=si.submission_id WHERE si.import_batch_id=p_batch AND s.status NOT IN ('draft','returned')) THEN RAISE EXCEPTION 'batch_at_office'; END IF;
  DELETE FROM public.submission_items WHERE import_batch_id=p_batch; UPDATE public.import_batches SET status='reverted' WHERE id=p_batch; RETURN;
 END IF;
 IF b.upload_type<>'performance' THEN RAISE EXCEPTION 'unsupported_batch'; END IF;
 SELECT (extracted_summary->>'plan_id')::uuid INTO v_plan FROM public.uploads WHERE id=b.upload_id;
 IF v_plan IS NOT NULL AND EXISTS(SELECT 1 FROM public.submissions s WHERE s.org_id=b.org_id AND s.status IN ('submitted','reviewed','approved') AND (s.record_id=v_plan OR s.record_id IN(SELECT id FROM public.perf_reports WHERE plan_id=v_plan)) AND s.created_at>=b.at) THEN RAISE EXCEPTION 'batch_document_sent'; END IF;
 PERFORM set_config('perf.import_undo','on',true);
 i:=jsonb_array_length(b.reversal_data)-1;
 WHILE i>=0 LOOP
  item:=b.reversal_data->i;
  EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1',item->>'table') USING (item->>'id')::uuid INTO v_current;
  IF v_current IS DISTINCT FROM item->'after' THEN RAISE EXCEPTION 'batch_record_changed: % %',item->>'table',item->>'id'; END IF;
  IF item->>'action'='insert' THEN EXECUTE format('DELETE FROM public.%I WHERE id=$1',item->>'table') USING (item->>'id')::uuid;
  ELSE
   SELECT string_agg(format('%I=x.%I',key,key),',') INTO v_assign FROM jsonb_object_keys(item->'before');
   EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1) x WHERE t.id=$2',item->>'table',v_assign,item->>'table') USING item->'before',(item->>'id')::uuid;
  END IF;
  i:=i-1;
 END LOOP;
 UPDATE public.import_batches SET status='reverted' WHERE id=p_batch;
 PERFORM set_config('perf.import_undo','off',true);
END $f$;
REVOKE EXECUTE ON FUNCTION public.commit_perf_import(text,integer,uuid,jsonb,boolean,text),public.revert_import_batch(uuid) FROM anon,public;
GRANT EXECUTE ON FUNCTION public.commit_perf_import(text,integer,uuid,jsonb,boolean,text),public.revert_import_batch(uuid) TO authenticated;