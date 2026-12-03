DO $d$ DECLARE def text; changed text; BEGIN
  def:=pg_get_functiondef('public.audit_row_change()'::regprocedure);
  changed:=replace(def,'r:=coalesce(n,o); v_sub:=','IF TG_OP IN (''INSERT'',''DELETE'') AND TG_TABLE_NAME IN (''fin_lines'',''fin_cash'',''fin_receivables'',''fin_payables'',''fin_notes'') THEN SELECT array_agg(k ORDER BY k) INTO fields FROM jsonb_object_keys(coalesce(n,o))k WHERE k NOT IN (''id'',''report_id''); END IF; r:=coalesce(n,o); v_sub:=');
  IF changed=def THEN RAISE EXCEPTION 'audit insertion point not found'; END IF;
  EXECUTE changed;
END $d$;