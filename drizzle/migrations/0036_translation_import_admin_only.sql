DROP POLICY IF EXISTS acc_insert ON public.uploads;
CREATE POLICY acc_insert ON public.uploads FOR INSERT TO authenticated WITH CHECK((private.can_edit_org(org_id) AND (data_type<>'مفاتيح الترجمة' OR private.my_role()='admin')) OR (private.my_role() IN ('org_manager','org_entry') AND org_id=private.my_org() AND data_type IN ('partnerships','قالب متابعة الأداء')));
DO $d$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public.import_translation_keys(uuid,jsonb)'::regprocedure);
 def:=replace(def,'IF private.my_role() NOT IN (''admin'',''developer'') THEN','IF private.my_role() IS DISTINCT FROM ''admin'' THEN');
 IF position('IS DISTINCT FROM ''admin''' in def)=0 THEN RAISE EXCEPTION 'role check not replaced'; END IF;
 EXECUTE def;
END $d$;