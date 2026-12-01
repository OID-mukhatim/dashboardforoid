DROP POLICY IF EXISTS acc_insert ON public.uploads;
CREATE POLICY acc_insert ON public.uploads FOR INSERT TO authenticated WITH CHECK(private.can_edit_org(org_id) OR (private.my_role()='developer' AND data_type='مفاتيح الترجمة') OR (private.my_role() IN ('org_manager','org_entry') AND org_id=private.my_org() AND data_type IN ('partnerships','قالب متابعة الأداء')));
CREATE OR REPLACE FUNCTION public.import_translation_keys(p_upload uuid,p_rows jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE r jsonb; v_batch uuid; v_rev jsonb:='[]'; v_before jsonb; v_row public.terminology; v_file text;
BEGIN
 IF private.my_role() NOT IN ('admin','developer') THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)>2000 THEN RAISE EXCEPTION 'invalid_rows'; END IF;
 SELECT file_name INTO v_file FROM public.uploads WHERE id=p_upload AND data_type='مفاتيح الترجمة'; IF v_file IS NULL THEN RAISE EXCEPTION 'invalid_upload'; END IF;
 INSERT INTO public.import_batches(upload_type,org_id,file_name,upload_id) VALUES('translation',NULL,v_file,p_upload) RETURNING id INTO v_batch;
 PERFORM set_config('app.import_batch_id',v_batch::text,true);
 FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  IF nullif(btrim(r->>'key'),'') IS NULL OR nullif(btrim(r->>'ar'),'') IS NULL OR nullif(btrim(r->>'en'),'') IS NULL THEN RAISE EXCEPTION 'invalid_translation_row'; END IF;
  SELECT to_jsonb(t) INTO v_before FROM public.terminology t WHERE key=r->>'key';
  INSERT INTO public.terminology(key,ar,en,category,notes,updated_by) VALUES(btrim(r->>'key'),btrim(r->>'ar'),btrim(r->>'en'),'interface',nullif(btrim(r->>'new'),''),auth.uid())
  ON CONFLICT(key) DO UPDATE SET ar=EXCLUDED.ar,en=EXCLUDED.en,category=EXCLUDED.category,notes=EXCLUDED.notes,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING * INTO v_row;
  v_rev:=v_rev||jsonb_build_array(jsonb_build_object('table','terminology','id',v_row.id,'action',CASE WHEN v_before IS NULL THEN 'insert' ELSE 'update' END,'before',v_before,'after',to_jsonb(v_row)));
 END LOOP;
 UPDATE public.import_batches SET accepted_rows=jsonb_array_length(p_rows),reversal_data=v_rev WHERE id=v_batch;
 UPDATE public.uploads SET status='processed',rows_extracted=jsonb_array_length(p_rows),extracted_summary=jsonb_build_object('import_batch_id',v_batch) WHERE id=p_upload;
 PERFORM set_config('app.import_batch_id','',true);
 RETURN v_batch;
END $f$;
DO $d$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public.revert_import_batch(uuid)'::regprocedure);
 def:=replace(def,'IF b.upload_type<>''performance'' THEN RAISE EXCEPTION ''unsupported_batch''; END IF;','IF b.upload_type NOT IN (''performance'',''translation'') THEN RAISE EXCEPTION ''unsupported_batch''; END IF;');
 EXECUTE def;
END $d$;
REVOKE EXECUTE ON FUNCTION public.import_translation_keys(uuid,jsonb) FROM anon,public;
GRANT EXECUTE ON FUNCTION public.import_translation_keys(uuid,jsonb) TO authenticated;