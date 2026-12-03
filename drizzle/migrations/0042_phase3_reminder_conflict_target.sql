DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.generate_phase3_reminders(date)'::regprocedure);
  def:=replace(def,'ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING','ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING');
  EXECUTE def;
END $d$;