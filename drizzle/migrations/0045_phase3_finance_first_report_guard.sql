DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.fin_submission_write_guard()'::regprocedure);
  def:=replace(def,'SELECT org_id INTO v_org FROM public.fin_reports WHERE id=rid;','IF TG_TABLE_NAME=''fin_reports'' AND TG_OP=''INSERT'' THEN v_org:=NEW.org_id; ELSE SELECT org_id INTO v_org FROM public.fin_reports WHERE id=rid; END IF;');
  EXECUTE def;
END $d$;