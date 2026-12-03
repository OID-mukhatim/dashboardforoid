CREATE OR REPLACE FUNCTION public.generate_perf_reminders(p_today date DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE o record; q int; v_ends date[]; v_end date; v_report public.perf_reports; v_annual public.perf_reports; v_q4 public.perf_reports; v_sent boolean; v_key text; v_before int; v_after int; v_date date:=COALESCE(p_today,current_date);
BEGIN
  IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT COUNT(*) INTO v_before FROM public.notifications;
  FOR o IN SELECT ay.org_id,ay.active_year,ay.fiscal_type FROM public.org_active_years ay JOIN public.organizations g ON g.id=ay.org_id WHERE g.status='active' LOOP
    IF o.fiscal_type='academic' THEN
      v_ends:=ARRAY[make_date(o.active_year,11,30),(make_date(o.active_year+1,3,1)-1)::date,make_date(o.active_year+1,5,31),make_date(o.active_year+1,8,31)];
    ELSE
      v_ends:=ARRAY[make_date(o.active_year,3,31),make_date(o.active_year,6,30),make_date(o.active_year,9,30),make_date(o.active_year,12,31)];
    END IF;
    FOR q IN 1..4 LOOP
      v_end:=v_ends[q]; IF v_date<v_end THEN CONTINUE; END IF;
      SELECT * INTO v_report FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE p.org_id=o.org_id AND p.plan_year=o.active_year AND r.period='Q'||q;
      v_sent:=COALESCE(v_report.status='approved' OR v_report.submitted_at IS NOT NULL,false) OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='quarterly_report' AND s.record_id=v_report.id AND s.status IN ('submitted','reviewed','approved'));
      IF NOT v_sent THEN
        v_key:='perf:'||o.org_id||':'||o.active_year||':Q'||q||':ready';
        PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.org_id,'report_ready','report_ready','/portal?tab=reports&period=Q'||q||COALESCE('&record='||v_report.id,''),v_key,jsonb_strip_nulls(jsonb_build_object('orgId',o.org_id,'year',o.active_year,'period','Q'||q,'recordId',v_report.id,'module','quarterly_report')));
        IF v_date>=v_end+23 THEN
          v_key:='perf:'||o.org_id||':'||o.active_year||':Q'||q||':due';
          PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.org_id,'report_due','report_due','/portal?tab=reports&period=Q'||q||COALESCE('&record='||v_report.id,''),v_key,jsonb_strip_nulls(jsonb_build_object('orgId',o.org_id,'year',o.active_year,'period','Q'||q,'recordId',v_report.id,'module','quarterly_report','dueDate',v_end+30)));
        END IF;
      END IF;
    END LOOP;
    SELECT r.* INTO v_q4 FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE p.org_id=o.org_id AND p.plan_year=o.active_year AND r.period='Q4' AND r.status='approved' LIMIT 1;
    IF v_q4.id IS NOT NULL THEN
      SELECT r.* INTO v_annual FROM public.perf_reports r JOIN public.perf_plans p ON p.id=r.plan_id WHERE p.org_id=o.org_id AND p.plan_year=o.active_year AND r.period='annual' LIMIT 1;
      v_sent:=COALESCE(v_annual.status='approved' OR v_annual.submitted_at IS NOT NULL,false) OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='annual_report' AND s.record_id=v_annual.id AND s.status IN ('submitted','reviewed','approved'));
      IF NOT v_sent THEN
        v_key:='perf:'||o.org_id||':'||o.active_year||':annual:ready';
        PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.org_id,'annual_report_ready','annual_report_ready','/portal?tab=reports&period=annual'||COALESCE('&record='||v_annual.id,''),v_key,jsonb_strip_nulls(jsonb_build_object('orgId',o.org_id,'year',o.active_year,'period','annual','recordId',v_annual.id,'module','annual_report')));
      END IF;
    END IF;
  END LOOP;
  SELECT COUNT(*) INTO v_after FROM public.notifications;
  RETURN v_after-v_before;
END $$;

CREATE OR REPLACE FUNCTION public.generate_phase3_reminders(p_today date DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_date date:=COALESCE(p_today,current_date); o record; q int; v_ends date[]; v_end date; v_sent boolean; v_key text; v_before int:=0; v_after int:=0; r record; v_fin public.fin_reports;
BEGIN
  IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT COUNT(*) INTO v_before FROM public.notifications;
  FOR o IN SELECT ay.org_id,ay.active_year,ay.fiscal_type FROM public.org_active_years ay JOIN public.organizations g ON g.id=ay.org_id WHERE g.status='active' LOOP
    IF o.fiscal_type='academic' THEN v_ends:=ARRAY[make_date(o.active_year,11,30),(make_date(o.active_year+1,3,1)-1)::date,make_date(o.active_year+1,5,31),make_date(o.active_year+1,8,31)];
    ELSE v_ends:=ARRAY[make_date(o.active_year,3,31),make_date(o.active_year,6,30),make_date(o.active_year,9,30),make_date(o.active_year,12,31)]; END IF;
    FOR q IN 1..4 LOOP
      v_end:=v_ends[q]; IF v_date<v_end THEN CONTINUE; END IF;
      SELECT * INTO v_fin FROM public.fin_reports f WHERE f.org_id=o.org_id AND f.fiscal_year=o.active_year AND f.quarter='Q'||q;
      v_sent:=COALESCE(v_fin.status='approved',false) OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.module='fin_report' AND s.record_id=v_fin.id AND s.status IN ('submitted','reviewed'));
      IF NOT v_sent THEN
        v_key:='finance:'||o.org_id||':'||o.active_year||':Q'||q||':ready';
        PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.org_id,'finance_report_ready','finance_report_ready','/portal?tab=finance&period=Q'||q||COALESCE('&record='||v_fin.id,''),v_key,jsonb_strip_nulls(jsonb_build_object('orgId',o.org_id,'year',o.active_year,'period','Q'||q,'recordId',v_fin.id,'module','fin_report')));
        IF v_date>=v_end+23 THEN
          v_key:='finance:'||o.org_id||':'||o.active_year||':Q'||q||':due';
          PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.org_id,'finance_report_due','finance_report_due','/portal?tab=finance&period=Q'||q||COALESCE('&record='||v_fin.id,''),v_key,jsonb_strip_nulls(jsonb_build_object('orgId',o.org_id,'year',o.active_year,'period','Q'||q,'recordId',v_fin.id,'module','fin_report','dueDate',v_end+30)));
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  FOR r IN SELECT l.id,l.org_id,l.expires_on,'license'::text AS kind,l.license_number AS item_name FROM public.org_licenses l WHERE l.is_active AND l.expires_on IS NOT NULL
           UNION ALL SELECT a.id,a.org_id,a.expires_on,'accreditation'::text,a.name FROM public.org_accreditations a WHERE a.is_active AND a.expires_on IS NOT NULL LOOP
    IF r.expires_on<=v_date THEN
      v_key:='profile:'||r.org_id||':'||r.kind||':'||r.id||':expired:'||r.expires_on;
      PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],r.org_id,'profile_expired','profile_expired','/portal?tab=profile&item='||r.id,v_key,jsonb_build_object('orgId',r.org_id,'itemId',r.id,'kind',r.kind,'itemName',r.item_name,'expiryDate',r.expires_on));
    ELSIF r.expires_on<=v_date+60 THEN
      v_key:='profile:'||r.org_id||':'||r.kind||':'||r.id||':expiring:'||r.expires_on;
      PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],r.org_id,'profile_expiring','profile_expiring','/portal?tab=profile&item='||r.id,v_key,jsonb_build_object('orgId',r.org_id,'itemId',r.id,'kind',r.kind,'itemName',r.item_name,'expiryDate',r.expires_on));
    END IF;
  END LOOP;

  FOR o IN SELECT id,updated_at,staff_updated_at,org_structure_status FROM public.institutions LOOP
    IF o.org_structure_status='updating' THEN
      v_key:='profile:'||o.id||':structure:updating:'||floor(greatest(0,v_date-o.updated_at::date)/90)::text;
      PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.id,'profile_structure_updating','profile_structure_updating','/portal?tab=profile',v_key,jsonb_build_object('orgId',o.id,'itemId',o.id));
    END IF;
    IF o.staff_updated_at IS NOT NULL AND o.staff_updated_at::date<v_date-365 THEN
      v_key:='profile:'||o.id||':staff:annual:'||(o.staff_updated_at::date+365);
      PERFORM private.notify_v2(ARRAY['org_manager','org_entry']::public.app_role[],o.id,'profile_staff_stale','profile_staff_stale','/portal?tab=profile',v_key,jsonb_build_object('orgId',o.id,'itemId',o.id,'lastUpdated',o.staff_updated_at::date));
    END IF;
  END LOOP;
  SELECT COUNT(*) INTO v_after FROM public.notifications;
  RETURN v_after-v_before;
END $$;

CREATE OR REPLACE FUNCTION public.generate_phase4_reminders(p_today date DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='public' AS $$
DECLARE v_date date:=COALESCE(p_today,current_date); r record; v_before int; v_after int; v_key text;
BEGIN
  IF p_today IS NOT NULL AND NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT COUNT(*) INTO v_before FROM public.notifications;
  FOR r IN SELECT user_id,display_name,expires_at FROM public.user_roles WHERE role='developer' AND is_active AND expires_at IS NOT NULL AND expires_at::date>v_date AND expires_at::date<=v_date+7 LOOP
    v_key:='developer:'||r.user_id||':expiring:'||r.expires_at;
    PERFORM private.notify_v2(ARRAY['admin']::public.app_role[],NULL,'developer_expiring','developer_expiring','/users',v_key,jsonb_build_object('accountId',r.user_id,'accountName',COALESCE(r.display_name,r.user_id::text),'expiryDate',r.expires_at::date),private.is_test_account(r.user_id));
  END LOOP;
  SELECT COUNT(*) INTO v_after FROM public.notifications;
  RETURN v_after-v_before;
END $$;

REVOKE EXECUTE ON FUNCTION public.generate_phase4_reminders(date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.generate_phase4_reminders(date) TO authenticated,service_role;
