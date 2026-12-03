CREATE OR REPLACE FUNCTION public.save_fin_report(p_data jsonb,p_revision text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $f$
DECLARE r fin_reports; rid uuid; t text; x jsonb; v_role public.app_role:=private.my_role(); v_q1_budget numeric; v_ids uuid[]; v_id uuid; v_assign text; v_exists boolean;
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
  v_ids:='{}'::uuid[];
  FOR x IN SELECT value FROM jsonb_array_elements(coalesce(p_data->substring(t from 5),'[]'::jsonb)) LOOP
   v_id:=nullif(x->>'id','')::uuid;
   IF v_id IS NULL THEN
    IF t='fin_lines' THEN EXECUTE format('SELECT id FROM public.%I WHERE report_id=$1 AND section=$2 AND seq=$3',t) INTO v_id USING rid,x->>'section',(x->>'seq')::int;
    ELSE EXECUTE format('SELECT id FROM public.%I WHERE report_id=$1 AND seq=$2',t) INTO v_id USING rid,(x->>'seq')::int; END IF;
   END IF;
   IF v_id IS NOT NULL THEN EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE id=$1 AND report_id=$2)',t) INTO v_exists USING v_id,rid; ELSE v_exists:=false; END IF;
   IF v_exists THEN
    x:=x-ARRAY['id','report_id'];
    SELECT string_agg(format('%I=x.%I',k,k),',') INTO v_assign FROM jsonb_object_keys(x)k;
    IF v_assign IS NOT NULL THEN EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1)x WHERE t.id=$2 AND t.report_id=$3',t,v_assign,t) USING x,v_id,rid; END IF;
   ELSE
    x:=(x-ARRAY['id','report_id'])||jsonb_build_object('id',gen_random_uuid(),'report_id',rid);
    EXECUTE format('INSERT INTO public.%I SELECT r.* FROM jsonb_populate_record(NULL::public.%I,$1) r RETURNING id',t,t) INTO v_id USING x;
   END IF;
   v_ids:=array_append(v_ids,v_id);
  END LOOP;
  EXECUTE format('DELETE FROM public.%I WHERE report_id=$1 AND id<>ALL($2)',t) USING rid,v_ids;
 END LOOP;
 IF p_data->>'source_upload_id' IS NOT NULL THEN UPDATE uploads SET status='processed',org_id=p_data->>'org_id',period=(p_data->>'quarter')||' '||(p_data->>'fiscal_year'),rows_extracted=jsonb_array_length(coalesce(p_data->'lines','[]')),extracted_summary=jsonb_build_object('fin_report_id',rid) WHERE id=(p_data->>'source_upload_id')::uuid; END IF;
 RETURN rid;
END $f$;