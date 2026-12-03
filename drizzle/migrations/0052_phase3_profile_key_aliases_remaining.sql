DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.stage_institution_profile(text,jsonb)'::regprocedure);
  changed:=replace(def,'SELECT coalesce(jsonb_object_agg(k,v_live->k),''{}''::jsonb) INTO v_base FROM jsonb_object_keys(v_payload) k;','SELECT coalesce(jsonb_object_agg(allowed.key,v_live->allowed.key),''{}''::jsonb) INTO v_base FROM jsonb_object_keys(v_payload) AS allowed(key);');
  IF changed=def THEN RAISE EXCEPTION 'base key insertion point not found'; END IF;
  EXECUTE changed;
  def:=pg_get_functiondef('public.approve_institution_profile(uuid,jsonb)'::regprocedure);
  changed:=replace(def,'SELECT string_agg(format(''%I=x.%I'',k,k),'','') INTO v_assign FROM jsonb_object_keys(v_payload)k;','SELECT string_agg(format(''%I=x.%I'',allowed.key,allowed.key),'','') INTO v_assign FROM jsonb_object_keys(v_payload) AS allowed(key);');
  IF changed=def THEN RAISE EXCEPTION 'assignment key insertion point not found'; END IF;
  EXECUTE changed;
END $d$;