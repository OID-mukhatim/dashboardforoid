CREATE OR REPLACE FUNCTION private.profile_fields(p_table text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT CASE p_table
WHEN 'institutions' THEN ARRAY['official_name_ar','official_name_en','founded','founded_on','headquarters_address','website','fields_of_work','fields_of_work_other','exec_name_ar','exec_name_en','exec_phone','exec_email','deputy_name_ar','deputy_name_en','deputy_phone','deputy_email','staff_male','staff_female','hq_staff_male','hq_staff_female','org_structure_status','org_structure_attachment','operating_budget_3yr','branches_summary','distinction_area','logo_url']
WHEN 'org_licenses' THEN ARRAY['license_number','issuing_authority','issued_on','expires_on','attachment_path']
WHEN 'org_social_links' THEN ARRAY['platform','url']
WHEN 'org_branches' THEN ARRAY['name','kind','location','staff_count','notes']
WHEN 'org_memberships' THEN ARRAY['name','kind','joined_year']
WHEN 'org_accreditations' THEN ARRAY['name','issuing_authority','issued_on','expires_on','attachment_path'] ELSE NULL END $$;
REVOKE ALL ON FUNCTION private.profile_fields(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.profile_fields(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.stage_institution_profile(p_org text,p_rows jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions; r jsonb; i public.submission_items; v_table text; v_action text; v_row jsonb; v_payload jsonb; v_base jsonb:='{}'; v_live jsonb; v_id uuid; v_new uuid; v_allowed text[];
BEGIN
IF NOT private.is_active_user() OR coalesce(private.my_role() NOT IN ('org_manager','org_entry'),true) OR p_org IS DISTINCT FROM private.my_org() THEN RAISE EXCEPTION 'forbidden'; END IF;
IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows)=0 OR jsonb_array_length(p_rows)>50 THEN RAISE EXCEPTION 'invalid_rows'; END IF;
SELECT * INTO s FROM public.submissions WHERE org_id=p_org AND module='institution_profile' AND origin='org' AND status IN ('draft','returned') FOR UPDATE;
IF s.id IS NULL THEN
IF EXISTS(SELECT 1 FROM public.submissions WHERE org_id=p_org AND module='institution_profile' AND origin='org' AND status IN ('submitted','reviewed')) THEN RAISE EXCEPTION 'submission_at_office'; END IF;
INSERT INTO public.submissions(org_id,module,origin) VALUES(p_org,'institution_profile','org') RETURNING * INTO s;
END IF;
FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
v_table:=r->>'table'; v_action:=coalesce(r->>'action','update'); v_row:=coalesce(r->'row','{}'::jsonb); v_allowed:=private.profile_fields(v_table);
IF v_allowed IS NULL OR coalesce(v_action NOT IN ('insert','update','deactivate'),true) OR (v_table='institutions' AND v_action<>'update') THEN RAISE EXCEPTION 'invalid_item'; END IF;
IF jsonb_typeof(v_row) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(v_row) AS input(key) WHERE input.key<>'id' AND NOT(input.key=ANY(v_allowed))) THEN RAISE EXCEPTION 'invalid_profile_field'; END IF;
SELECT coalesce(jsonb_object_agg(allowed.key,v_row->allowed.key),'{}'::jsonb) INTO v_payload FROM unnest(v_allowed) AS allowed(key) WHERE v_row?allowed.key;
IF v_action='deactivate' THEN
IF length(btrim(coalesce(r->>'reason','')))=0 THEN RAISE EXCEPTION 'deactivation_reason_required'; END IF;
v_payload:=jsonb_build_object('is_active',false,'deactivation_reason',btrim(r->>'reason'));
ELSIF v_payload='{}'::jsonb THEN RAISE EXCEPTION 'no_values'; END IF;
v_id:=nullif(v_row->>'id','')::uuid; v_live:=NULL;
IF v_table='institutions' THEN SELECT to_jsonb(x) INTO v_live FROM public.institutions x WHERE id=p_org;
ELSIF v_id IS NOT NULL AND v_action<>'insert' THEN EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2',v_table) USING v_id,p_org INTO v_live;
IF v_live IS NULL THEN RAISE EXCEPTION 'forbidden_record'; END IF;
ELSIF v_action<>'insert' THEN RAISE EXCEPTION 'record_required'; END IF;
IF v_action IN ('update','deactivate') THEN
SELECT coalesce(jsonb_object_agg(allowed.key,v_live->allowed.key),'{}'::jsonb) INTO v_base FROM jsonb_object_keys(v_payload) AS allowed(key);
SELECT * INTO i FROM public.submission_items WHERE submission_id=s.id AND table_name=v_table AND record_id IS NOT DISTINCT FROM v_id;
IF i.id IS NULL THEN INSERT INTO public.submission_items(submission_id,table_name,record_id,action,payload,base_values,base_updated_at) VALUES(s.id,v_table,v_id,v_action,v_payload,v_base,(v_live->>'updated_at')::timestamptz) RETURNING * INTO i;
ELSE UPDATE public.submission_items SET action=v_action,payload=v_payload,base_values=v_base,conflict=false,updated_at=now() WHERE id=i.id RETURNING * INTO i; END IF;
ELSE
v_new:=coalesce(v_id,gen_random_uuid());
SELECT * INTO i FROM public.submission_items WHERE submission_id=s.id AND table_name=v_table AND new_id=v_new;
IF i.id IS NULL THEN INSERT INTO public.submission_items(submission_id,table_name,new_id,action,payload) VALUES(s.id,v_table,v_new,'insert',v_payload) RETURNING * INTO i;
ELSE UPDATE public.submission_items SET payload=payload||v_payload,updated_at=now() WHERE id=i.id RETURNING * INTO i; END IF;
END IF;
END LOOP;
UPDATE public.submissions SET updated_at=now() WHERE id=s.id; RETURN s.id;
END $$;
CREATE OR REPLACE FUNCTION public.approve_institution_profile(p_id uuid,p_resolutions jsonb DEFAULT '{}'::jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.submissions; i public.submission_items; v_live jsonb; v_payload jsonb; v_dec jsonb; v_conf text[]; k text; v_conflicts jsonb:='[]'; v_assign text; v_order text[]:=ARRAY['institutions','org_licenses','org_social_links','org_branches','org_memberships','org_accreditations']; t text;
BEGIN
IF NOT private.is_active_user() OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
SELECT * INTO s FROM public.submissions WHERE id=p_id AND module='institution_profile' FOR UPDATE;
IF s.id IS NULL OR s.status NOT IN ('submitted','reviewed') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id LOOP
IF private.profile_fields(i.table_name) IS NULL OR i.action NOT IN ('insert','update','deactivate') OR (i.table_name='institutions' AND i.action<>'update') THEN RAISE EXCEPTION 'invalid_profile_table'; END IF;
IF jsonb_typeof(i.payload) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(i.payload) AS input(key) WHERE NOT(input.key=ANY(CASE WHEN i.action='deactivate' THEN ARRAY['is_active','deactivation_reason'] ELSE private.profile_fields(i.table_name) END))) THEN RAISE EXCEPTION 'invalid_profile_field'; END IF;
IF i.action='deactivate' AND (length(btrim(coalesce(i.payload->>'deactivation_reason','')))=0 OR i.payload->'is_active' IS DISTINCT FROM 'false'::jsonb) THEN RAISE EXCEPTION 'invalid_deactivation'; END IF;
IF i.action='insert' AND i.new_id IS NULL THEN RAISE EXCEPTION 'record_required'; END IF;
IF i.table_name<>'institutions' AND i.action<>'insert' AND i.record_id IS NULL THEN RAISE EXCEPTION 'record_required'; END IF;
END LOOP;
FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND action IN ('update','deactivate') LOOP
IF i.table_name='institutions' THEN SELECT to_jsonb(x) INTO v_live FROM public.institutions x WHERE id=s.org_id;
ELSE EXECUTE format('SELECT to_jsonb(x) FROM public.%I x WHERE id=$1 AND org_id=$2',i.table_name) USING i.record_id,s.org_id INTO v_live; END IF;
v_conf:='{}';
IF v_live IS NULL THEN v_conf:=ARRAY['__deleted']; ELSE FOR k IN SELECT jsonb_object_keys(i.payload) LOOP IF (v_live->k) IS DISTINCT FROM (i.base_values->k) AND (v_live->k) IS DISTINCT FROM (i.payload->k) THEN v_conf:=v_conf||k; END IF; END LOOP; END IF;
v_dec:=coalesce(p_resolutions->(i.id::text),'{}');
IF cardinality(v_conf)>0 AND EXISTS(SELECT 1 FROM unnest(v_conf)c WHERE NOT(v_dec?c)) THEN UPDATE public.submission_items SET conflict=true WHERE id=i.id; v_conflicts:=v_conflicts||jsonb_build_object('item_id',i.id,'table',i.table_name,'record_id',i.record_id,'fields',to_jsonb(v_conf)); ELSE UPDATE public.submission_items SET conflict=false WHERE id=i.id; END IF;
END LOOP;
IF jsonb_array_length(v_conflicts)>0 THEN RETURN jsonb_build_object('status','conflict','conflicts',v_conflicts); END IF;
PERFORM set_config('app.submission_id',p_id::text,true);
FOREACH t IN ARRAY v_order LOOP FOR i IN SELECT * FROM public.submission_items WHERE submission_id=p_id AND table_name=t ORDER BY created_at LOOP
v_payload:=i.payload; v_dec:=coalesce(p_resolutions->(i.id::text),'{}'); FOR k IN SELECT jsonb_object_keys(v_dec) LOOP IF v_dec->>k='current' THEN v_payload:=v_payload-k; END IF; END LOOP;
IF i.action='deactivate' THEN EXECUTE format('UPDATE public.%I SET is_active=false,deactivation_reason=$1 WHERE id=$2 AND org_id=$3',i.table_name) USING v_payload->>'deactivation_reason',i.record_id,s.org_id;
ELSIF i.action='insert' THEN v_payload:=v_payload||jsonb_build_object('id',i.new_id,'org_id',s.org_id,'is_active',true,'created_at',now(),'updated_at',now()); EXECUTE format('INSERT INTO public.%I SELECT x.* FROM jsonb_populate_record(NULL::public.%I,$1)x',i.table_name,i.table_name) USING v_payload;
ELSIF v_payload<>'{}'::jsonb THEN
IF i.table_name='institutions' AND EXISTS(SELECT 1 FROM jsonb_object_keys(v_payload) AS allowed(key) WHERE allowed.key IN ('staff_male','staff_female','hq_staff_male','hq_staff_female')) THEN v_payload:=v_payload||jsonb_build_object('staff_updated_at',now()); END IF;
SELECT string_agg(format('%I=x.%I',allowed.key,allowed.key),',') INTO v_assign FROM jsonb_object_keys(v_payload) AS allowed(key);
IF i.table_name='institutions' THEN EXECUTE format('UPDATE public.institutions t SET %s FROM jsonb_populate_record(NULL::public.institutions,$1)x WHERE t.id=$2',v_assign) USING v_payload,s.org_id;
ELSE EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1)x WHERE t.id=$2 AND t.org_id=$3',i.table_name,v_assign,i.table_name) USING v_payload,i.record_id,s.org_id; END IF;
END IF;
END LOOP; END LOOP;
UPDATE public.org_profile_attachments SET approved=true WHERE submission_id=p_id;
UPDATE public.submissions SET status='approved',approved_by=auth.uid(),approved_at=now(),updated_at=now() WHERE id=p_id RETURNING * INTO s;
PERFORM private.notify_requester(s,'submission_approved','submission_approved'); PERFORM set_config('app.submission_id','',true); RETURN jsonb_build_object('status','approved');
END $$;