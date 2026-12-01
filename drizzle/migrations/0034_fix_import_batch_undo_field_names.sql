DO $d$ DECLARE def text; BEGIN
 def:=pg_get_functiondef('public.revert_import_batch(uuid)'::regprocedure);
 def:=replace(def,'SELECT string_agg(format(''%I=x.%I'',key,key),'','') INTO v_assign FROM jsonb_object_keys(item->''before'');','SELECT string_agg(format(''%I=x.%I'',k.key,k.key),'','') INTO v_assign FROM jsonb_object_keys(item->''before'') AS k(key);');
 EXECUTE def;
END $d$;