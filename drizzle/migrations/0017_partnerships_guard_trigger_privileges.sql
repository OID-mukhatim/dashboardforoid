REVOKE EXECUTE ON FUNCTION public.partnership_code_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.partnership_code_guard() TO service_role;
ALTER TABLE public.partnerships VALIDATE CONSTRAINT partnership_identity_required;
ALTER TABLE public.partnerships VALIDATE CONSTRAINT partnership_status_valid;