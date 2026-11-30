-- 1) profile columns on user_roles (one role per user)
ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS org_id text REFERENCES public.organizations(id),
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
UPDATE public.user_roles SET role='staff' WHERE role='developer';
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_one_role UNIQUE (user_id);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_org_scope CHECK ((role IN ('org_manager','org_entry')) = (org_id IS NOT NULL));
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_dev_expiry CHECK (role <> 'developer' OR expires_at IS NOT NULL);
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_lang CHECK (preferred_lang IS NULL OR preferred_lang IN ('ar','en'));

-- 2) test organisation
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS is_test boolean NOT NULL DEFAULT false;
UPDATE public.organizations SET is_test=true, status='active' WHERE id='TESTORG';

-- 3) audit context
ALTER TABLE public.audit_log ADD COLUMN IF NOT EXISTS submission_id uuid, ADD COLUMN IF NOT EXISTS import_batch_id uuid;
CREATE OR REPLACE FUNCTION public.audit_row_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE o jsonb; n jsonb; r jsonb; fields text[];
BEGIN
  IF TG_OP = 'INSERT' THEN n := to_jsonb(NEW);
  ELSIF TG_OP = 'UPDATE' THEN o := to_jsonb(OLD); n := to_jsonb(NEW);
  ELSE o := to_jsonb(OLD); END IF;
  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(k ORDER BY k), '{}') INTO fields FROM jsonb_object_keys(n) k WHERE (n -> k) IS DISTINCT FROM (o -> k) AND k <> 'updated_at';
    IF cardinality(fields) = 0 THEN RETURN NEW; END IF;
  END IF;
  r := coalesce(n, o);
  INSERT INTO public.audit_log (table_name, record_id, org_id, action, changed_by, old_data, new_data, changed_fields, submission_id, import_batch_id)
  VALUES (TG_TABLE_NAME, coalesce(r ->> 'id', r ->> 'org_id'),
    CASE WHEN TG_TABLE_NAME IN ('institutions','organizations') THEN r ->> 'id' ELSE coalesce(r ->> 'org_id', r ->> 'entity_code') END,
    lower(TG_OP), auth.uid(), o, n, fields,
    nullif(current_setting('app.submission_id', true),'')::uuid, nullif(current_setting('app.import_batch_id', true),'')::uuid);
  RETURN coalesce(NEW, OLD);
END $f$;

-- 4) helpers
CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role AND is_active AND (expires_at IS NULL OR expires_at > now()))
$$;
CREATE OR REPLACE FUNCTION private.is_active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND is_active AND (expires_at IS NULL OR expires_at > now()))
$$;
CREATE OR REPLACE FUNCTION private.my_role() RETURNS public.app_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.user_roles WHERE user_id=auth.uid() AND is_active AND (expires_at IS NULL OR expires_at > now()) LIMIT 1
$$;
CREATE OR REPLACE FUNCTION private.my_org() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT org_id FROM public.user_roles WHERE user_id=auth.uid() AND is_active AND (expires_at IS NULL OR expires_at > now()) LIMIT 1
$$;
CREATE OR REPLACE FUNCTION private.is_test_org(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT is_test FROM public.organizations WHERE id=p_org), false)
$$;
CREATE OR REPLACE FUNCTION private.can_read_all() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(private.my_role() IN ('admin','staff','developer','viewer'), false)
$$;
CREATE OR REPLACE FUNCTION private.is_office() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(private.my_role() IN ('admin','staff'), false)
$$;
CREATE OR REPLACE FUNCTION private.can_edit_org(p_org text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE private.my_role() WHEN 'admin' THEN true WHEN 'staff' THEN true WHEN 'developer' THEN private.is_test_org(p_org) ELSE false END
$$;
CREATE OR REPLACE FUNCTION private.perf_plan_org(p_plan uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT org_id FROM public.perf_plans WHERE id=p_plan $$;
CREATE OR REPLACE FUNCTION private.perf_plan_visible(p_plan uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.perf_plans p WHERE p.id=p_plan AND private.can_read_all() AND (p.status<>'draft' OR private.can_edit_org(p.org_id)))
$$;
CREATE OR REPLACE FUNCTION private.fin_report_org(p_report uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT org_id FROM public.fin_reports WHERE id=p_report $$;
CREATE OR REPLACE FUNCTION private.fin_report_visible(p_report uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM public.fin_reports r WHERE r.id=p_report AND private.can_read_all() AND (r.status='approved' OR private.can_edit_org(r.org_id)))
$$;
CREATE OR REPLACE FUNCTION private.partnership_org(p_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT org_id FROM public.partnerships WHERE id=p_id $$;
CREATE OR REPLACE FUNCTION private.partner_in_my_org(p_partner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT private.my_org() IS NOT NULL AND EXISTS(SELECT 1 FROM public.partnerships WHERE partner_id=p_partner AND org_id=private.my_org())
$$;
CREATE OR REPLACE FUNCTION private.meeting_org(p_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT org_id FROM public.meetings WHERE id=p_id $$;
CREATE OR REPLACE FUNCTION private.visit_org(p_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT org_id FROM public.visits WHERE id=p_id $$;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated;

-- 5) drop every existing public policy, then rebuild
DO $d$ DECLARE p record; BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname='public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, p.tablename);
  END LOOP;
END $d$;

DO $d$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['gap_scores','governance_policies','timeline_entries','org_active_years','quarterly_reports','visits','meetings','office_tasks','kpi_perspectives','kpi_goals'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.can_read_all())', t);
    EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING (private.can_edit_org(org_id)) WITH CHECK (private.can_edit_org(org_id))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['initiatives','kpis','office_plans','plan_activities','advisor_snapshots'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.can_read_all())', t);
    IF t <> 'advisor_snapshots' THEN
      EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING (private.is_office()) WITH CHECK (private.is_office())', t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['fin_report_events','perf_plan_events','perf_report_events','perf_corrections','fin_advisor_state'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.can_read_all())', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['fin_cash','fin_lines','fin_notes','fin_payables','fin_receivables'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.fin_report_visible(report_id))', t);
    EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING (private.can_edit_org(private.fin_report_org(report_id))) WITH CHECK (private.can_edit_org(private.fin_report_org(report_id)))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['perf_kpis','perf_activities'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.perf_plan_visible(plan_id))', t);
    EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING (private.can_edit_org(private.perf_plan_org(plan_id))) WITH CHECK (private.can_edit_org(private.perf_plan_org(plan_id)))', t);
  END LOOP;
END $d$;

CREATE POLICY acc_read ON public.fin_reports FOR SELECT TO authenticated USING (private.can_read_all() AND (status='approved' OR private.can_edit_org(org_id)));
CREATE POLICY acc_write ON public.fin_reports FOR ALL TO authenticated USING (private.can_edit_org(org_id)) WITH CHECK (private.can_edit_org(org_id));
CREATE POLICY acc_read ON public.financial_reports FOR SELECT TO authenticated USING (private.can_read_all() AND (status='approved' OR private.can_edit_org(org_id)));
CREATE POLICY acc_write ON public.financial_reports FOR ALL TO authenticated USING (private.can_edit_org(org_id)) WITH CHECK (private.can_edit_org(org_id));
CREATE POLICY acc_read ON public.perf_plans FOR SELECT TO authenticated USING (private.can_read_all() AND (status<>'draft' OR private.can_edit_org(org_id)));
CREATE POLICY acc_write ON public.perf_plans FOR ALL TO authenticated USING (private.can_edit_org(org_id)) WITH CHECK (private.can_edit_org(org_id));
CREATE POLICY acc_read ON public.perf_reports FOR SELECT TO authenticated USING (private.perf_plan_visible(plan_id) AND (status='approved' OR private.can_edit_org(private.perf_plan_org(plan_id))));
CREATE POLICY acc_write ON public.perf_reports FOR ALL TO authenticated USING (private.can_edit_org(private.perf_plan_org(plan_id))) WITH CHECK (private.can_edit_org(private.perf_plan_org(plan_id)));

CREATE POLICY acc_read ON public.meeting_decisions FOR SELECT TO authenticated USING (private.can_read_all());
CREATE POLICY acc_write ON public.meeting_decisions FOR ALL TO authenticated USING (private.can_edit_org(private.meeting_org(meeting_id))) WITH CHECK (private.can_edit_org(private.meeting_org(meeting_id)));
CREATE POLICY acc_read ON public.visit_gaps FOR SELECT TO authenticated USING (private.can_read_all());
CREATE POLICY acc_write ON public.visit_gaps FOR ALL TO authenticated USING (private.can_edit_org(private.visit_org(visit_id))) WITH CHECK (private.can_edit_org(private.visit_org(visit_id)));

CREATE POLICY acc_read ON public.terminology FOR SELECT TO authenticated USING (private.is_active_user());
CREATE POLICY acc_write ON public.terminology FOR ALL TO authenticated USING (private.my_role() IN ('admin','developer')) WITH CHECK (private.my_role() IN ('admin','developer'));
CREATE POLICY acc_read ON public.audit_log FOR SELECT TO authenticated USING (private.my_role() IN ('admin','developer'));
CREATE POLICY acc_read ON public.uploads FOR SELECT TO authenticated USING (private.is_office() OR (private.my_role()='developer' AND private.is_test_org(org_id)) OR (uploaded_by=auth.uid() AND private.is_active_user()));
CREATE POLICY acc_insert ON public.uploads FOR INSERT TO authenticated WITH CHECK (private.can_edit_org(org_id) OR (private.my_role() IN ('org_manager','org_entry') AND org_id=private.my_org() AND data_type='partnerships'));
CREATE POLICY acc_update ON public.uploads FOR UPDATE TO authenticated USING (private.has_role(auth.uid(),'admin') OR (uploaded_by=auth.uid() AND private.is_active_user())) WITH CHECK (private.has_role(auth.uid(),'admin') OR (uploaded_by=auth.uid() AND private.is_active_user()));
CREATE POLICY acc_delete ON public.uploads FOR DELETE TO authenticated USING (private.has_role(auth.uid(),'admin'));
CREATE POLICY acc_read ON public.document_extractions FOR SELECT TO authenticated USING (private.is_office() OR private.my_role()='developer');
CREATE POLICY acc_write ON public.document_extractions FOR ALL TO authenticated USING (private.is_office()) WITH CHECK (private.is_office());
CREATE POLICY acc_read ON public.translations_cache FOR SELECT TO authenticated USING (private.is_active_user());
CREATE POLICY acc_own ON public.section_order FOR ALL TO authenticated USING (user_id=auth.uid() AND private.is_active_user()) WITH CHECK (user_id=auth.uid() AND private.is_active_user());
CREATE POLICY acc_read ON public.user_roles FOR SELECT TO authenticated USING (user_id=auth.uid() OR private.has_role(auth.uid(),'admin'));
CREATE POLICY acc_write ON public.user_roles FOR ALL TO authenticated USING (private.has_role(auth.uid(),'admin')) WITH CHECK (private.has_role(auth.uid(),'admin'));

CREATE POLICY acc_read ON public.organizations FOR SELECT TO authenticated USING (private.can_read_all() OR id=private.my_org());
CREATE POLICY acc_insert ON public.organizations FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(),'admin'));
CREATE POLICY acc_update ON public.organizations FOR UPDATE TO authenticated USING (private.has_role(auth.uid(),'admin')) WITH CHECK (private.has_role(auth.uid(),'admin'));
CREATE POLICY acc_read ON public.institutions FOR SELECT TO authenticated USING (private.can_read_all() OR id=private.my_org());
CREATE POLICY acc_write ON public.institutions FOR ALL TO authenticated USING (private.has_role(auth.uid(),'admin')) WITH CHECK (private.has_role(auth.uid(),'admin'));

CREATE POLICY acc_read ON public.partnerships FOR SELECT TO authenticated USING (private.can_read_all() OR (org_id IS NOT NULL AND org_id=private.my_org()));
CREATE POLICY acc_read ON public.partners FOR SELECT TO authenticated USING (private.can_read_all() OR private.partner_in_my_org(id));
DO $d$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['partnership_followups','partnership_results','partnership_assessments'] LOOP
    EXECUTE format('CREATE POLICY acc_read ON public.%I FOR SELECT TO authenticated USING (private.can_read_all() OR (private.my_org() IS NOT NULL AND private.partnership_org(partnership_id)=private.my_org()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['partnerships','partners','partnership_followups','partnership_results','partnership_assessments'] LOOP
    EXECUTE format('CREATE POLICY acc_write ON public.%I FOR ALL TO authenticated USING (private.has_role(auth.uid(),''admin'')) WITH CHECK (private.has_role(auth.uid(),''admin''))', t);
  END LOOP;
END $d$;