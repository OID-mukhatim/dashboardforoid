DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.stage_institution_profile(text,jsonb)'::regprocedure);
  changed:=replace(def,'SELECT coalesce(jsonb_object_agg(k,v_row->k),''{}''::jsonb) INTO v_payload FROM unnest(v_allowed) k WHERE v_row?k;','SELECT coalesce(jsonb_object_agg(allowed.key,v_row->allowed.key),''{}''::jsonb) INTO v_payload FROM unnest(v_allowed) AS allowed(key) WHERE v_row ? allowed.key;');
  IF changed=def THEN RAISE EXCEPTION 'stage key insertion point not found'; END IF;
  EXECUTE changed;
  def:=pg_get_functiondef('public.approve_institution_profile(uuid,jsonb)'::regprocedure);
  changed:=replace(def,'EXISTS(SELECT 1 FROM jsonb_object_keys(v_payload)k WHERE k IN (''staff_male'',''staff_female'',''hq_staff_male'',''hq_staff_female''))','EXISTS(SELECT 1 FROM jsonb_object_keys(v_payload) AS allowed(key) WHERE allowed.key IN (''staff_male'',''staff_female'',''hq_staff_male'',''hq_staff_female''))');
  EXECUTE changed;
END $d$;