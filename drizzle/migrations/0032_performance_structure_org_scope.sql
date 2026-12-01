DO $d$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public.mutate_perf_kpis(uuid,text,jsonb)'::regprocedure);
 def:=replace(def,'IF NOT (coalesce(private.has_role(auth.uid(),''admin''::public.app_role),false) OR coalesce(private.can_edit_org(private.perf_plan_org(p_plan)),false)) THEN RAISE EXCEPTION ''غير مصرح لك بتعديل أو اعتماد المؤشرات''; END IF;','IF NOT private.perf_org_scope(private.perf_plan_org(p_plan)) THEN RAISE EXCEPTION ''غير مصرح لك بتعديل أو اعتماد المؤشرات''; END IF;');
 EXECUTE def;
END $d$;