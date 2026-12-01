DO $d$ DECLARE def text; sig text; BEGIN
 FOREACH sig IN ARRAY ARRAY['public.perf_submission_write_guard()','public.perf_kpi_definition_guard()','public.perf_actuals_lock_guard()','public.perf_activities_lock_guard()','public.perf_report_status_guard()','public.perf_formula_metadata_guard()'] LOOP
  def:=pg_get_functiondef(sig::regprocedure);
  def:=regexp_replace(def,E'BEGIN\n',E'BEGIN\n IF auth.role()=''service_role'' THEN RETURN coalesce(NEW,OLD); END IF;\n','');
  EXECUTE def;
 END LOOP;
END $d$;