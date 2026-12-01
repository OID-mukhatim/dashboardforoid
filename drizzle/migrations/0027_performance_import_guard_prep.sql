DO $d$ DECLARE def text; sig text; BEGIN
  FOREACH sig IN ARRAY ARRAY['public.perf_submission_write_guard()','public.perf_kpi_definition_guard()','public.perf_actuals_lock_guard()','public.perf_activities_lock_guard()','public.perf_report_status_guard()'] LOOP
    def:=pg_get_functiondef(sig::regprocedure);
    def:=regexp_replace(def,E'BEGIN\n',E'BEGIN\n IF current_setting(''perf.import_undo'',true)=''on'' THEN RETURN coalesce(NEW,OLD); END IF;\n','');
    EXECUTE def;
  END LOOP;
  def:=pg_get_functiondef('public.mutate_perf_kpis(uuid,text,jsonb)'::regprocedure);
  def:=replace(def,'IF NOT (private.can_edit_org(private.perf_plan_org(p_plan))) THEN RAISE EXCEPTION ''غير مصرح لك بتعديل أو اعتماد المؤشرات''; END IF;','IF NOT private.perf_org_scope(private.perf_plan_org(p_plan)) THEN RAISE EXCEPTION ''غير مصرح لك بتعديل أو اعتماد المؤشرات''; END IF;');
  EXECUTE def;
END $d$;

CREATE OR REPLACE FUNCTION public.perf_formula_metadata_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $f$
DECLARE v_org text;
BEGIN
 IF current_setting('perf.import_undo',true)='on' THEN RETURN coalesce(NEW,OLD); END IF;
 SELECT org_id INTO v_org FROM public.perf_plans WHERE id=NEW.plan_id;
 IF TG_OP='INSERT' OR NEW.calculation_formula IS DISTINCT FROM OLD.calculation_formula THEN
  IF nullif(btrim(NEW.calculation_formula),'') IS NOT NULL AND NOT private.perf_org_scope(v_org) THEN RAISE EXCEPTION 'غير مصرح لك بتعديل المؤشرات'; END IF;
  NEW.calc_formula_status:=CASE WHEN nullif(trim(NEW.calculation_formula),'') IS NULL THEN 'none' ELSE 'suggested' END;
  NEW.calc_formula_approved_by:=NULL; NEW.calc_formula_approved_at:=NULL;
 ELSIF NEW.calc_formula_status IS DISTINCT FROM OLD.calc_formula_status THEN
  IF NEW.calc_formula_status='approved' AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'الاعتماد للمسؤول فقط'; END IF;
  IF NOT private.perf_org_scope(v_org) THEN RAISE EXCEPTION 'غير مصرح لك بتعديل المؤشرات'; END IF;
  IF NEW.calc_formula_status='approved' THEN
   IF nullif(trim(NEW.calculation_formula),'') IS NULL THEN RAISE EXCEPTION 'formula_required'; END IF;
   NEW.calc_formula_approved_by:=auth.uid(); NEW.calc_formula_approved_at:=clock_timestamp();
  ELSE NEW.calc_formula_approved_by:=NULL; NEW.calc_formula_approved_at:=NULL; END IF;
 ELSE NEW.calc_formula_approved_by:=OLD.calc_formula_approved_by; NEW.calc_formula_approved_at:=OLD.calc_formula_approved_at; END IF;
 IF NEW.calc_formula_status<>'approved' THEN NEW.calc_formula_approved_by:=NULL; NEW.calc_formula_approved_at:=NULL; END IF;
 RETURN NEW;
END $f$;