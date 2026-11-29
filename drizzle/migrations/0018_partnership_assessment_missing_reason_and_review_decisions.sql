ALTER TABLE public.partnership_assessments ALTER COLUMN reason DROP NOT NULL;
ALTER TABLE public.partnership_assessments ALTER COLUMN reason DROP DEFAULT;
CREATE OR REPLACE FUNCTION public.resolve_partner_review(p_id uuid, p_flag jsonb, p_accept boolean) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE current_flags jsonb; remaining jsonb; payload jsonb; field_name text;
BEGIN
 IF NOT (private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'developer')) THEN RAISE EXCEPTION 'forbidden'; END IF;
 SELECT review_flags INTO current_flags FROM public.partners WHERE id=p_id FOR UPDATE;
 IF current_flags IS NULL OR NOT current_flags @> jsonb_build_array(p_flag) THEN RAISE EXCEPTION 'stale_preview'; END IF;
 IF p_flag->>'issue'<>'conflicting_value' OR NOT (p_flag->'raw_value' ? 'incoming') THEN RAISE EXCEPTION 'invalid_review'; END IF;
 field_name:=p_flag->>'field';
 IF field_name NOT IN ('name_ar','name_en','type','website','sector','country','city','background','network_org_id') THEN RAISE EXCEPTION 'invalid_review'; END IF;
 SELECT coalesce(jsonb_agg(value),'[]'::jsonb) INTO remaining FROM jsonb_array_elements(current_flags) WHERE value<>p_flag;
 payload:=jsonb_build_object('id',p_id,'review_flags',remaining);
 IF p_accept THEN payload:=payload||jsonb_build_object(field_name,p_flag->'raw_value'->'incoming'); END IF;
 PERFORM public.write_partnership_row('partners',payload);
END $$;
REVOKE ALL ON FUNCTION public.resolve_partner_review(uuid,jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resolve_partner_review(uuid,jsonb,boolean) TO authenticated,service_role;