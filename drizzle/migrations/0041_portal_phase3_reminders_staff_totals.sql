ALTER TABLE public.institutions ADD COLUMN IF NOT EXISTS branch_staff_total integer CHECK (branch_staff_total IS NULL OR branch_staff_total>=0);
CREATE OR REPLACE FUNCTION public.institution_staff_totals() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $f$
BEGIN
  IF NEW.staff_male IS NOT NULL OR NEW.staff_female IS NOT NULL THEN NEW.staff_total:=coalesce(NEW.staff_male,0)+coalesce(NEW.staff_female,0); END IF;
  IF NEW.staff_total IS NOT NULL AND (NEW.hq_staff_male IS NOT NULL OR NEW.hq_staff_female IS NOT NULL) THEN NEW.branch_staff_total:=greatest(0,NEW.staff_total-coalesce(NEW.hq_staff_male,0)-coalesce(NEW.hq_staff_female,0)); ELSE NEW.branch_staff_total:=NULL; END IF;
  IF TG_OP='UPDATE' AND (NEW.staff_male,NEW.staff_female,NEW.hq_staff_male,NEW.hq_staff_female) IS DISTINCT FROM (OLD.staff_male,OLD.staff_female,OLD.hq_staff_male,OLD.hq_staff_female) AND (private.has_role(auth.uid(),'admin') OR current_setting('app.submission_id',true)<>'') THEN NEW.staff_updated_at:=now(); END IF;
  RETURN NEW;
END $f$;
CREATE TRIGGER institution_staff_totals BEFORE INSERT OR UPDATE ON public.institutions FOR EACH ROW EXECUTE FUNCTION public.institution_staff_totals();
UPDATE public.institutions SET staff_male=staff_male;

CREATE OR REPLACE FUNCTION public.generate_phase3_reminders(p_today date DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE v_date date:=coalesce(p_today,current_date); o record; q int; v_ends date[]; v_end date; v_sent boolean; v_key text; v_before int:=0; v_after int:=0; r record;
BEGIN
  IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT count(*) INTO v_before FROM public.notifications;
  FOR o IN SELECT ay.org_id,ay.active_year,ay.fiscal_type FROM public.org_active_years ay JOIN public.organizations g ON g.id=ay.org_id WHERE g.status='active' LOOP
    IF o.fiscal_type='academic' THEN v_ends:=ARRAY[make_date(o.active_year,11,30),(make_date(o.active_year+1,3,1)-1)::date,make_date(o.active_year+1,5,31),make_date(o.active_year+1,8,31)];
    ELSE v_ends:=ARRAY[make_date(o.active_year,3,31),make_date(o.active_year,6,30),make_date(o.active_year,9,30),make_date(o.active_year,12,31)]; END IF;
    FOR q IN 1..4 LOOP
      v_end:=v_ends[q]; IF v_date<v_end THEN CONTINUE; END IF;
      v_sent:=EXISTS(SELECT 1 FROM public.fin_reports f WHERE f.org_id=o.org_id AND f.fiscal_year=o.active_year AND f.quarter='Q'||q AND (f.status='approved' OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='fin_report' AND s.record_id=f.id AND s.status IN ('submitted','reviewed'))));
      IF NOT v_sent THEN
        v_key:='finance:'||o.org_id||':'||o.active_year||':Q'||q||':ready';
        INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'finance_report_ready','finance_report_ready',o.org_id||' Q'||q,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=o.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
        IF v_date>=v_end+23 THEN
          v_key:='finance:'||o.org_id||':'||o.active_year||':Q'||q||':due';
          INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'finance_report_due','finance_report_due',o.org_id||' Q'||q,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=o.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  FOR r IN SELECT l.id,l.org_id,l.expires_on,'license'::text AS kind FROM public.org_licenses l WHERE l.is_active AND l.expires_on IS NOT NULL
           UNION ALL SELECT a.id,a.org_id,a.expires_on,'accreditation'::text FROM public.org_accreditations a WHERE a.is_active AND a.expires_on IS NOT NULL LOOP
    IF r.expires_on<=v_date+60 AND r.expires_on>=v_date THEN
      v_key:='profile:'||r.org_id||':'||r.kind||':'||r.id||':expiring:'||r.expires_on;
      INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'profile_expiring','profile_expiring',r.kind||':'||r.id||':'||r.expires_on,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=r.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
    ELSIF r.expires_on<v_date THEN
      v_key:='profile:'||r.org_id||':'||r.kind||':'||r.id||':expired:'||r.expires_on;
      INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'profile_expired','profile_expired',r.kind||':'||r.id||':'||r.expires_on,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=r.org_id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
    END IF;
  END LOOP;

  FOR o IN SELECT id,updated_at,staff_updated_at,org_structure_status FROM public.institutions LOOP
    IF o.org_structure_status='updating' THEN
      v_key:='profile:'||o.id||':structure:updating:'||floor(greatest(0,v_date-o.updated_at::date)/90)::text;
      INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'profile_structure_updating','profile_structure_updating',o.id,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=o.id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
    END IF;
    IF o.staff_updated_at IS NOT NULL AND o.staff_updated_at::date<v_date-365 THEN
      v_key:='profile:'||o.id||':staff:annual:'||(o.staff_updated_at::date+365);
      INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key) SELECT ur.user_id,'profile_staff_stale','profile_staff_stale',o.id,'/portal',v_key FROM public.user_roles ur WHERE ur.org_id=o.id AND ur.role IN ('org_manager','org_entry') AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now()) ON CONFLICT ON CONSTRAINT notifications_dedupe_key DO NOTHING;
    END IF;
  END LOOP;
  SELECT count(*) INTO v_after FROM public.notifications;
  RETURN v_after-v_before;
END $f$;
REVOKE EXECUTE ON FUNCTION public.generate_phase3_reminders(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.generate_phase3_reminders(date) TO authenticated;
