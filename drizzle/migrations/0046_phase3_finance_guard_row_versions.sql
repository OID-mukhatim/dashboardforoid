DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.fin_submission_write_guard()'::regprocedure);
  def:=replace(def,'rid:=CASE WHEN TG_TABLE_NAME=''fin_reports'' THEN coalesce(NEW.id,OLD.id) ELSE coalesce(NEW.report_id,OLD.report_id) END;','IF TG_TABLE_NAME=''fin_reports'' THEN IF TG_OP=''DELETE'' THEN rid:=OLD.id; ELSE rid:=NEW.id; END IF; ELSE IF TG_OP=''DELETE'' THEN rid:=OLD.report_id; ELSE rid:=NEW.report_id; END IF; END IF;');
  EXECUTE def;
END $d$;