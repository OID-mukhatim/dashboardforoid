DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.fin_submission_write_guard()'::regprocedure);
  def:=replace(def,'IF current_setting(''fin.transition'',true)=''on'' OR current_setting(''fin.correction'',true)=''on'' THEN RETURN coalesce(NEW,OLD); END IF;','IF current_user IN (''service_role'',''postgres'') OR current_setting(''fin.transition'',true)=''on'' OR current_setting(''fin.correction'',true)=''on'' THEN RETURN coalesce(NEW,OLD); END IF;');
  EXECUTE def;
END $d$;