CREATE OR REPLACE FUNCTION private.notify_user(p_user uuid,p_org text,p_type text,p_title text,p_link text,p_dedupe text,p_params jsonb DEFAULT '{}'::jsonb,p_test_context boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_test boolean;
BEGIN
  v_test:=CASE WHEN p_test_context IS NOT NULL THEN p_test_context WHEN p_org IS NOT NULL AND private.is_test_org(p_org) THEN true ELSE NULL END;
  INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key,org_id,params)
  SELECT ur.user_id,p_type,p_title,'',p_link,p_dedupe,p_org,COALESCE(p_params,'{}'::jsonb)
  FROM public.user_roles ur
  WHERE ur.user_id=p_user AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
    AND (p_org IS NULL OR ur.org_id IS NULL OR ur.org_id=p_org)
    AND (v_test IS NULL OR v_test=private.is_test_account(ur.user_id))
  ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END $$;

CREATE OR REPLACE FUNCTION private.notify_v2(p_roles public.app_role[],p_org text,p_type text,p_title text,p_link text,p_dedupe text,p_params jsonb DEFAULT '{}'::jsonb,p_test_context boolean DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_test boolean;
BEGIN
  v_test:=CASE WHEN p_test_context IS NOT NULL THEN p_test_context WHEN p_org IS NOT NULL AND private.is_test_org(p_org) THEN true ELSE NULL END;
  INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key,org_id,params)
  SELECT ur.user_id,p_type,p_title,'',p_link,p_dedupe,p_org,COALESCE(p_params,'{}'::jsonb)
  FROM public.user_roles ur
  WHERE ur.role=ANY(p_roles) AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
    AND (p_org IS NULL OR ur.role NOT IN ('org_manager','org_entry') OR ur.org_id=p_org)
    AND (v_test IS NULL OR v_test=private.is_test_account(ur.user_id))
  ON CONFLICT (user_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING;
END $$;
