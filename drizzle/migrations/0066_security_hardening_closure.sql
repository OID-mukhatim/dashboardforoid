DO $do$
DECLARE f text; d text; g text := 'IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),''admin'') THEN RAISE EXCEPTION ''forbidden''; END IF;';
BEGIN
  FOREACH f IN ARRAY ARRAY['generate_perf_reminders','generate_phase3_reminders','generate_phase4_reminders'] LOOP
    d := pg_get_functiondef(('public.'||f||'(date)')::regprocedure);
    IF position(g IN d)=0 THEN RAISE EXCEPTION 'guard not found in %', f; END IF;
    d := replace(d, g, 'IF coalesce(auth.role(),'''')<>''service_role'' AND NOT (private.is_active_user() AND private.has_role(auth.uid(),''admin'')) THEN RAISE EXCEPTION ''forbidden''; END IF;');
    EXECUTE d;
  END LOOP;
END $do$;

DROP POLICY IF EXISTS acc_read ON public.audit_log;
CREATE POLICY acc_read ON public.audit_log FOR SELECT TO authenticated USING (private.my_role() = 'admin'::app_role);
DROP POLICY IF EXISTS acc_write ON public.terminology;
CREATE POLICY acc_write ON public.terminology FOR ALL TO authenticated USING (private.my_role() = 'admin'::app_role) WITH CHECK (private.my_role() = 'admin'::app_role);

CREATE OR REPLACE FUNCTION public.partner_other_orgs_count(p_partner uuid)
 RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT CASE WHEN NOT private.is_active_user() THEN 0
    WHEN private.my_role() IN ('org_manager','org_entry') AND NOT private.partner_in_my_org(p_partner) THEN 0
    ELSE (SELECT count(DISTINCT org_id)::int FROM public.partnerships WHERE partner_id=p_partner AND org_id IS NOT NULL AND org_id IS DISTINCT FROM private.my_org()
       AND NOT private.is_test_org(org_id)) END
$function$;

DO $do$
DECLARE f text; d text; a text := 'IF private.my_role() IN (''org_manager'',''org_entry'') THEN RAISE EXCEPTION ''organization_import_forbidden''; END IF;';
BEGIN
  FOREACH f IN ARRAY ARRAY['commit_perf_import(text,int,uuid,jsonb,boolean,text)','commit_partnership_import(jsonb,text,uuid)'] LOOP
    d := pg_get_functiondef(('public.'||f)::regprocedure);
    IF position(a IN d)=0 THEN RAISE EXCEPTION 'anchor not found in %', f; END IF;
    d := regexp_replace(d, regexp_replace(a,'([().''])','\\\1','g'), a||' IF NOT private.has_role(auth.uid(),''admin'') AND NOT EXISTS(SELECT 1 FROM public.uploads WHERE id=p_upload AND uploaded_by=auth.uid()) THEN RAISE EXCEPTION ''forbidden_upload''; END IF;');
    EXECUTE d;
  END LOOP;
END $do$;

DO $do$
DECLARE d text; a text := 'v_payload := p_row - ARRAY[''id'',''created_at'',''updated_at'',''review_flags'',''code'',''legacy_code''];';
BEGIN
  d := pg_get_functiondef('public.stage_submission_item(text,text,jsonb,uuid)'::regprocedure);
  IF position(a IN d)=0 THEN RAISE EXCEPTION 'anchor not found'; END IF;
  d := replace(d, a, a||' v_payload := (SELECT coalesce(jsonb_object_agg(e.key,e.value),''{}''::jsonb) FROM jsonb_each(v_payload) e WHERE e.key IN (SELECT c.column_name::text FROM information_schema.columns c WHERE c.table_schema=''public'' AND c.table_name=p_table) AND e.key NOT IN (''created_by'',''updated_by'',''submission_id'',''approved_by'',''approved_at''));');
  EXECUTE d;
END $do$;

CREATE OR REPLACE FUNCTION private.profile_check(p_table text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN IF p_table NOT IN ('institutions','org_licenses','org_social_links','org_branches','org_memberships','org_accreditations') OR private.profile_fields(p_table) IS NULL THEN RAISE EXCEPTION 'invalid_profile_table'; END IF; END $f$;

CREATE OR REPLACE FUNCTION private.profile_live(p_table text, p_rec uuid, p_org text) RETURNS jsonb LANGUAGE plpgsql SET search_path TO 'public' AS $f$
DECLARE v jsonb; BEGIN PERFORM private.profile_check(p_table);
EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2',p_table) USING p_rec,p_org INTO v; RETURN v; END $f$;

CREATE OR REPLACE FUNCTION private.profile_deactivate(p_table text, p_reason text, p_rec uuid, p_org text) RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN PERFORM private.profile_check(p_table); IF p_table='institutions' THEN RAISE EXCEPTION 'invalid_profile_table'; END IF;
EXECUTE format('UPDATE public.%I SET is_active=false,deactivation_reason=$1 WHERE id=$2 AND org_id=$3',p_table) USING p_reason,p_rec,p_org; END $f$;

CREATE OR REPLACE FUNCTION private.profile_insert(p_table text, p_payload jsonb) RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN PERFORM private.profile_check(p_table); IF p_table='institutions' THEN RAISE EXCEPTION 'invalid_profile_table'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE NOT (k = ANY(private.profile_fields(p_table) || ARRAY['id','org_id','is_active','created_at','updated_at']))) THEN RAISE EXCEPTION 'invalid_profile_field'; END IF;
EXECUTE format('INSERT INTO public.%I SELECT x.* FROM jsonb_populate_record(NULL::public.%I,$1)x',p_table,p_table) USING p_payload; END $f$;

CREATE OR REPLACE FUNCTION private.profile_update(p_table text, p_payload jsonb, p_rec uuid, p_org text) RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $f$
DECLARE v_assign text; BEGIN PERFORM private.profile_check(p_table);
IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE NOT (k = ANY(private.profile_fields(p_table) || ARRAY['staff_updated_at']))) THEN RAISE EXCEPTION 'invalid_profile_field'; END IF;
SELECT string_agg(format('%I=x.%I',k,k),',') INTO v_assign FROM jsonb_object_keys(p_payload) k;
IF v_assign IS NULL THEN RETURN; END IF;
IF p_table='institutions' THEN EXECUTE format('UPDATE public.institutions t SET %s FROM jsonb_populate_record(NULL::public.institutions,$1)x WHERE t.id=$2',v_assign) USING p_payload,p_org;
ELSE EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1)x WHERE t.id=$2 AND t.org_id=$3',p_table,v_assign,p_table) USING p_payload,p_rec,p_org; END IF; END $f$;

REVOKE ALL ON FUNCTION private.profile_check(text), private.profile_live(text,uuid,text), private.profile_deactivate(text,text,uuid,text), private.profile_insert(text,jsonb), private.profile_update(text,jsonb,uuid,text) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.approve_institution_profile(uuid,jsonb)'::regprocedure);
  n := replace(d, 'ELSE EXECUTE format(''SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2'',i.table_name) USING i.record_id,s.org_id INTO v_live; END IF;', 'ELSE v_live:=private.profile_live(i.table_name,i.record_id,s.org_id); END IF;');
  n := replace(n, 'EXECUTE format(''UPDATE public.%I SET is_active=false,deactivation_reason=$1 WHERE id=$2 AND org_id=$3'',i.table_name) USING v_payload->>''deactivation_reason'',i.record_id,s.org_id;', 'PERFORM private.profile_deactivate(i.table_name,v_payload->>''deactivation_reason'',i.record_id,s.org_id);');
  n := replace(n, 'EXECUTE format(''INSERT INTO public.%I SELECT x.* FROM jsonb_populate_record(NULL::public.%I,$1)x'',i.table_name,i.table_name) USING v_payload;', 'PERFORM private.profile_insert(i.table_name,v_payload);');
  n := replace(n, 'EXECUTE format(''UPDATE public.institutions t SET %s FROM jsonb_populate_record(NULL::public.institutions,$1)x WHERE t.id=$2'',v_assign) USING v_payload,s.org_id;', 'PERFORM private.profile_update(''institutions'',v_payload,NULL,s.org_id);');
  n := replace(n, 'EXECUTE format(''UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1)x WHERE t.id=$2 AND t.org_id=$3'',i.table_name,v_assign,i.table_name) USING v_payload,i.record_id,s.org_id;', 'PERFORM private.profile_update(i.table_name,v_payload,i.record_id,s.org_id);');
  IF n ~* '\mEXECUTE\M' THEN RAISE EXCEPTION 'dynamic statement remains'; END IF;
  EXECUTE n;
END $do$;