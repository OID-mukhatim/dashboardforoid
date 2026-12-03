DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.fin_report_guard()'::regprocedure);
  changed:=replace(def,'current_setting(''fin.transition'',true) IS DISTINCT FROM ''on''','current_setting(''fin.transition'',true) IS DISTINCT FROM ''on'' AND current_setting(''fin.correction'',true) IS DISTINCT FROM ''on''');
  IF changed=def THEN RAISE EXCEPTION 'guard insertion point not found'; END IF;
  EXECUTE changed;
END $d$;