ALTER POLICY acc_read ON public.document_extractions TO authenticated USING (private.my_role()='admin' OR (private.my_role() IN ('staff','developer') AND kind='institutional_matrix') OR (private.my_role()='developer' AND entity_code='TESTORG'));
ALTER POLICY acc_read ON public.financial_reports TO authenticated USING (private.can_read_all() AND (status='approved' OR private.my_role() IN ('admin','staff','developer') OR private.can_edit_org(org_id)));
CREATE OR REPLACE FUNCTION public.perf_correct(p_plan uuid, p_period text, p_table text, p_record uuid, p_field text, p_value jsonb, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_old jsonb; v_id uuid:=p_record; a public.perf_activities; v_number numeric;
BEGIN
 IF private.my_role() IS DISTINCT FROM 'admin'::public.app_role THEN RAISE EXCEPTION 'صلاحيات غير كافية'; END IF;
 IF p_table IS NULL OR p_table NOT IN ('perf_kpis','perf_activities') THEN RAISE EXCEPTION 'جدول غير مسموح'; END IF;
 IF p_field IS NULL OR (p_table='perf_kpis' AND p_field NOT IN ('q1_actual','q2_actual','q3_actual','q4_actual')) OR (p_table='perf_activities' AND p_field NOT IN ('insert','update','delete')) THEN RAISE EXCEPTION 'حقل غير مسموح'; END IF;
 IF p_table='perf_activities' AND p_field IN ('insert','update') THEN
  IF jsonb_typeof(p_value) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'قيم نشاط غير صالحة'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_value) AS k(field) WHERE field NOT IN ('id','plan_id','quarter','activity_type','title','target_group','implementer','beneficiaries','planned','achieved','kpi_id','kpi_code','notes')) THEN RAISE EXCEPTION 'حقل نشاط غير مسموح'; END IF;
 END IF;
 IF length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'سبب التصحيح مطلوب (10 أحرف على الأقل)'; END IF;
 PERFORM set_config('perf.correction','on',true);
 IF p_table='perf_kpis' THEN
  SELECT to_jsonb(k)->p_field INTO v_old FROM public.perf_kpis k WHERE id=p_record AND plan_id=p_plan;
  IF NOT FOUND THEN RAISE EXCEPTION 'المؤشر غير موجود'; END IF;
  v_number:=CASE WHEN p_value IS NULL OR jsonb_typeof(p_value)='null' THEN NULL ELSE (p_value#>>'{}')::numeric END;
  CASE p_field
   WHEN 'q1_actual' THEN UPDATE public.perf_kpis SET q1_actual=v_number WHERE id=p_record;
   WHEN 'q2_actual' THEN UPDATE public.perf_kpis SET q2_actual=v_number WHERE id=p_record;
   WHEN 'q3_actual' THEN UPDATE public.perf_kpis SET q3_actual=v_number WHERE id=p_record;
   WHEN 'q4_actual' THEN UPDATE public.perf_kpis SET q4_actual=v_number WHERE id=p_record;
   ELSE RAISE EXCEPTION 'حقل غير مسموح';
  END CASE;
 ELSIF p_table='perf_activities' THEN
  IF p_field='delete' THEN
   DELETE FROM public.perf_activities WHERE id=p_record AND plan_id=p_plan RETURNING to_jsonb(perf_activities.*) INTO v_old;
  ELSIF p_field='insert' THEN
   a:=jsonb_populate_record(NULL::public.perf_activities,p_value||jsonb_build_object('plan_id',p_plan,'id',gen_random_uuid()));
   INSERT INTO public.perf_activities SELECT a.* RETURNING id INTO v_id;
  ELSIF p_field='update' THEN
   SELECT to_jsonb(x) INTO v_old FROM public.perf_activities x WHERE id=p_record AND plan_id=p_plan;
   IF v_old IS NULL THEN RAISE EXCEPTION 'النشاط غير موجود'; END IF;
   a:=jsonb_populate_record(NULL::public.perf_activities,v_old||(p_value-'id'-'plan_id'));
   UPDATE public.perf_activities SET quarter=a.quarter,activity_type=a.activity_type,title=a.title,target_group=a.target_group,implementer=a.implementer,beneficiaries=a.beneficiaries,planned=a.planned,achieved=a.achieved,kpi_id=a.kpi_id,kpi_code=a.kpi_code,notes=a.notes WHERE id=p_record;
  END IF;
 END IF;
 INSERT INTO public.perf_corrections(plan_id,period,table_name,record_id,field,old_value,new_value,reason,changed_by) VALUES(p_plan,p_period,p_table,v_id,p_field,v_old,p_value,btrim(p_reason),auth.uid());
 PERFORM set_config('perf.correction','off',true);
 RETURN v_id;
END $$;
DO $$
DECLARE original text; revised text; needle text;
BEGIN
 SELECT pg_get_functiondef(oid) INTO original FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='commit_perf_import';
 needle:=E' IF plan.status=''draft'' THEN\n  FOR item IN SELECT value FROM jsonb_array_elements(coalesce(p_payload->''activities'',''[]'')) LOOP';
 revised:=replace(original,needle,E' IF plan.status IN (''draft'',''matrix_approved'') THEN\n  FOR item IN SELECT value FROM jsonb_array_elements(coalesce(p_payload->''activities'',''[]'')) LOOP\n   IF EXISTS(SELECT 1 FROM public.perf_reports r WHERE r.plan_id=plan.id AND (r.period=item->>''quarter'' OR r.period=''annual'') AND (r.status=''approved'' OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.record_id=r.id AND s.module IN (''quarterly_report'',''annual_report'') AND s.status IN (''submitted'',''reviewed'')))) THEN RAISE EXCEPTION ''quarter_locked:%'',item->>''quarter''; END IF;');
 IF revised=original THEN RAISE EXCEPTION 'activity import block not found'; END IF;
 needle:=E'  SELECT * INTO rep FROM jsonb_populate_record(NULL::public.perf_reports,p_payload->''report'');';
 revised:=replace(revised,needle,E' END IF;\n IF plan.status=''draft'' THEN\n  SELECT * INTO rep FROM jsonb_populate_record(NULL::public.perf_reports,p_payload->''report'');');
 IF position(needle IN original)=0 THEN RAISE EXCEPTION 'report import block not found'; END IF;
 EXECUTE revised;
END $$;