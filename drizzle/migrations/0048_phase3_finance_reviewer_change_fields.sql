DO $d$ DECLARE def text; BEGIN
  def:=pg_get_functiondef('public.audit_row_change()'::regprocedure);
  def:=replace(def,'r:=coalesce(n,o); v_sub:=nullif(current_setting(''app.submission_id'',true),'')::uuid;','IF TG_OP IN (''INSERT'',''DELETE'') AND TG_TABLE_NAME IN (''fin_lines'',''fin_cash'',''fin_receivables'',''fin_payables'',''fin_notes'') THEN SELECT array_agg(k ORDER BY k) INTO fields FROM jsonb_object_keys(coalesce(n,o))k WHERE k NOT IN (''id'',''report_id''); END IF;
  r:=coalesce(n,o); v_sub:=nullif(current_setting(''app.submission_id'',true),'')::uuid;');
  EXECUTE def;
END $d$;