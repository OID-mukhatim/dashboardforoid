ALTER FUNCTION public.commit_partnership_import(jsonb,text,uuid) SECURITY DEFINER;
REVOKE EXECUTE ON FUNCTION public.commit_partnership_import(jsonb,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.commit_partnership_import(jsonb,text,uuid) TO authenticated;