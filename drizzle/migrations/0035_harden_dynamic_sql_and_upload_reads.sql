CREATE OR REPLACE FUNCTION private.row_json(p_table text, p_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  CASE p_table
    WHEN 'partners' THEN SELECT to_jsonb(t) INTO r FROM public.partners t WHERE id=p_id;
    WHEN 'partnerships' THEN SELECT to_jsonb(t) INTO r FROM public.partnerships t WHERE id=p_id;
    WHEN 'partnership_followups' THEN SELECT to_jsonb(t) INTO r FROM public.partnership_followups t WHERE id=p_id;
    WHEN 'partnership_results' THEN SELECT to_jsonb(t) INTO r FROM public.partnership_results t WHERE id=p_id;
    WHEN 'partnership_assessments' THEN SELECT to_jsonb(t) INTO r FROM public.partnership_assessments t WHERE id=p_id;
    WHEN 'perf_plans' THEN SELECT to_jsonb(t) INTO r FROM public.perf_plans t WHERE id=p_id;
    WHEN 'perf_kpis' THEN SELECT to_jsonb(t) INTO r FROM public.perf_kpis t WHERE id=p_id;
    WHEN 'perf_activities' THEN SELECT to_jsonb(t) INTO r FROM public.perf_activities t WHERE id=p_id;
    WHEN 'perf_reports' THEN SELECT to_jsonb(t) INTO r FROM public.perf_reports t WHERE id=p_id;
    WHEN 'terminology' THEN SELECT to_jsonb(t) INTO r FROM public.terminology t WHERE id=p_id;
    ELSE RAISE EXCEPTION 'invalid_table';
  END CASE;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.delete_import_row(p_table text, p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  CASE p_table
    WHEN 'perf_plans' THEN DELETE FROM public.perf_plans WHERE id=p_id;
    WHEN 'perf_kpis' THEN DELETE FROM public.perf_kpis WHERE id=p_id;
    WHEN 'perf_activities' THEN DELETE FROM public.perf_activities WHERE id=p_id;
    WHEN 'perf_reports' THEN DELETE FROM public.perf_reports WHERE id=p_id;
    WHEN 'terminology' THEN DELETE FROM public.terminology WHERE id=p_id;
    ELSE RAISE EXCEPTION 'invalid_table';
  END CASE;
END $$;

CREATE OR REPLACE FUNCTION private.restore_import_row(p_table text, p_id uuid, p_before jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_assign text; v_tbl regclass;
BEGIN
  IF p_table NOT IN ('perf_plans','perf_kpis','perf_activities','perf_reports','terminology') THEN RAISE EXCEPTION 'invalid_table'; END IF;
  v_tbl := ('public.'||p_table)::regclass;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_before) k(key) WHERE NOT EXISTS (
      SELECT 1 FROM pg_attribute a WHERE a.attrelid=v_tbl AND a.attname=k.key AND a.attnum>0 AND NOT a.attisdropped)) THEN
    RAISE EXCEPTION 'invalid_column';
  END IF;
  SELECT string_agg(format('%I=x.%I',a.attname,a.attname),',') INTO v_assign
    FROM pg_attribute a WHERE a.attrelid=v_tbl AND a.attnum>0 AND NOT a.attisdropped AND p_before ? a.attname;
  IF v_assign IS NULL THEN RETURN; END IF;
  EXECUTE format('UPDATE %s t SET %s FROM jsonb_populate_record(NULL::%s,$1) x WHERE t.id=$2', v_tbl, v_assign, v_tbl) USING p_before, p_id;
END $$;

REVOKE ALL ON FUNCTION private.row_json(text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.delete_import_row(text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.restore_import_row(text,uuid,jsonb) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE d text; n text;
BEGIN
  -- approve_submission
  d := pg_get_functiondef('public.approve_submission(uuid,jsonb)'::regprocedure);
  n := replace(d, $s$EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1', i.table_name) USING i.record_id INTO v_live;$s$,
                  $s$v_live := private.row_json(i.table_name, i.record_id);$s$);
  IF n = d THEN RAISE EXCEPTION 'approve_submission patch failed'; END IF; EXECUTE n;

  -- stage_submission_item
  d := pg_get_functiondef('public.stage_submission_item(text,text,jsonb,uuid)'::regprocedure);
  n := replace(d, $s$EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1', p_table) USING v_id INTO v_live;$s$,
                  $s$v_live := private.row_json(p_table, v_id);$s$);
  IF n = d THEN RAISE EXCEPTION 'stage_submission_item patch failed'; END IF; EXECUTE n;

  -- commit_perf_import
  d := pg_get_functiondef('public.commit_perf_import(text,integer,uuid,jsonb,boolean,text)'::regprocedure);
  n := replace(d, $s$EXECUTE format('UPDATE public.perf_kpis SET q%s_actual=$1 WHERE id=$2',q) USING (item->>('q'||q||'_actual'))::numeric,v_kpi.id;$s$,
                  $s$UPDATE public.perf_kpis SET q1_actual=CASE WHEN q=1 THEN (item->>'q1_actual')::numeric ELSE q1_actual END, q2_actual=CASE WHEN q=2 THEN (item->>'q2_actual')::numeric ELSE q2_actual END, q3_actual=CASE WHEN q=3 THEN (item->>'q3_actual')::numeric ELSE q3_actual END, q4_actual=CASE WHEN q=4 THEN (item->>'q4_actual')::numeric ELSE q4_actual END WHERE id=v_kpi.id;$s$);
  IF n = d OR position('EXECUTE' in substr(n, position('$function$' in n))) > 0 THEN RAISE EXCEPTION 'commit_perf_import patch failed'; END IF; EXECUTE n;

  -- revert_import_batch
  d := pg_get_functiondef('public.revert_import_batch(uuid)'::regprocedure);
  n := replace(d, $s$EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id=$1',item->>'table') USING (item->>'id')::uuid INTO v_current;$s$,
                  $s$v_current := private.row_json(item->>'table', (item->>'id')::uuid);$s$);
  n := replace(n, $s$EXECUTE format('DELETE FROM public.%I WHERE id=$1',item->>'table') USING (item->>'id')::uuid;$s$,
                  $s$PERFORM private.delete_import_row(item->>'table', (item->>'id')::uuid);$s$);
  n := replace(n, $s$SELECT string_agg(format('%I=x.%I',k.key,k.key),',') INTO v_assign FROM jsonb_object_keys(item->'before') AS k(key);$s$, '');
  n := replace(n, $s$EXECUTE format('UPDATE public.%I t SET %s FROM jsonb_populate_record(NULL::public.%I,$1) x WHERE t.id=$2',item->>'table',v_assign,item->>'table') USING item->'before',(item->>'id')::uuid;$s$,
                  $s$PERFORM private.restore_import_row(item->>'table', (item->>'id')::uuid, item->'before');$s$);
  IF position('EXECUTE' in substr(n, position('$function$' in n))) > 0 THEN RAISE EXCEPTION 'revert_import_batch patch failed'; END IF; EXECUTE n;
END $do$;

DROP POLICY IF EXISTS uploads_read ON storage.objects;
CREATE POLICY uploads_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='uploads' AND (
  private.can_read_all() OR private.is_office() OR private.my_role()='developer'::app_role
  OR owner_id = (auth.uid())::text
  OR EXISTS (SELECT 1 FROM public.uploads u WHERE u.file_path = storage.objects.name AND private.can_edit_org(u.org_id))
));