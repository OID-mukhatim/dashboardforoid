DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.stage_institution_profile(text,jsonb)'::regprocedure);
  changed:=replace(def,'ELSIF v_id IS NOT NULL THEN EXECUTE format','ELSIF v_id IS NOT NULL AND v_action<>''insert'' THEN EXECUTE format');
  IF changed=def THEN RAISE EXCEPTION 'insert identifier insertion point not found'; END IF;
  EXECUTE changed;
END $d$;