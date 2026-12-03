DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.stage_institution_profile(text,jsonb)'::regprocedure);
  def:=replace(def,'v_new:=gen_random_uuid();
      INSERT INTO public.submission_items(submission_id,table_name,new_id,action,payload) VALUES(s.id,v_table,v_new,''insert'',v_payload) RETURNING * INTO i;','v_new:=coalesce(v_id,gen_random_uuid());
      SELECT * INTO i FROM public.submission_items WHERE submission_id=s.id AND table_name=v_table AND new_id=v_new;
      IF i.id IS NULL THEN INSERT INTO public.submission_items(submission_id,table_name,new_id,action,payload) VALUES(s.id,v_table,v_new,''insert'',v_payload) RETURNING * INTO i;
      ELSE UPDATE public.submission_items SET payload=payload||v_payload,updated_at=now() WHERE id=i.id RETURNING * INTO i; END IF;');
  EXECUTE def;
END $d$;