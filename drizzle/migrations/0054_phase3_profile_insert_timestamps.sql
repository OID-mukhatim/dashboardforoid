DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.approve_institution_profile(uuid,jsonb)'::regprocedure);
  changed:=replace(def,'jsonb_build_object(''id'',i.new_id,''org_id'',s.org_id,''is_active'',true)','jsonb_build_object(''id'',i.new_id,''org_id'',s.org_id,''is_active'',true,''created_at'',now(),''updated_at'',now())');
  IF changed=def THEN RAISE EXCEPTION 'insert timestamp insertion point not found'; END IF;
  EXECUTE changed;
END $d$;