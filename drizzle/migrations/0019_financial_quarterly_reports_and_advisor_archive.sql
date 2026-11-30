CREATE TABLE public.fin_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id text NOT NULL REFERENCES public.organizations(id), fiscal_year int NOT NULL CHECK(fiscal_year BETWEEN 2000 AND 2100), quarter text NOT NULL CHECK(quarter IN('Q1','Q2','Q3','Q4')), fiscal_type text NOT NULL CHECK(fiscal_type IN('calendar','academic')), prepared_by text, reviewed_by text, annual_budget numeric CHECK(annual_budget>=0), status text NOT NULL DEFAULT 'draft' CHECK(status IN('draft','approved')), approved_by uuid, approved_at timestamptz, snapshot jsonb, source_upload_id uuid REFERENCES public.uploads(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(org_id,fiscal_year,quarter));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_reports TO authenticated; GRANT ALL ON public.fin_reports TO service_role;
ALTER TABLE public.fin_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_reports_read ON public.fin_reports FOR SELECT TO authenticated USING(true);
CREATE POLICY fin_reports_write ON public.fin_reports FOR ALL TO authenticated USING(private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'developer')) WITH CHECK(private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'developer'));
CREATE TABLE public.fin_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE, section text NOT NULL CHECK(section IN('revenue','operational','project')), seq int NOT NULL, label text NOT NULL DEFAULT '', standard_key text CHECK(standard_key IN('salaries','rent_utilities','communication','admin','travel','training')), partner_id uuid REFERENCES public.partners(id) ON DELETE SET NULL, funding_type text CHECK(funding_type IN('restricted','unrestricted','self_generated','endowment')), planned numeric CHECK(planned>=0), actual numeric CHECK(actual>=0), CHECK(section='revenue' OR (partner_id IS NULL AND funding_type IS NULL)), CHECK(section='operational' OR standard_key IS NULL));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_lines TO authenticated; GRANT ALL ON public.fin_lines TO service_role;
ALTER TABLE public.fin_lines ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.fin_cash (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE,seq int NOT NULL,bank_name text NOT NULL DEFAULT '',account_no text,opening numeric,deposits numeric CHECK(deposits>=0),withdrawals numeric CHECK(withdrawals>=0));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_cash TO authenticated; GRANT ALL ON public.fin_cash TO service_role;
ALTER TABLE public.fin_cash ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.fin_receivables(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE,seq int NOT NULL,project_entity text,donor_name text,partner_id uuid REFERENCES public.partners(id) ON DELETE SET NULL,amount numeric CHECK(amount>=0),due_date date,status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','partial','collected')));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_receivables TO authenticated; GRANT ALL ON public.fin_receivables TO service_role;
ALTER TABLE public.fin_receivables ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.fin_payables(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE,seq int NOT NULL,creditor text,description text,amount numeric CHECK(amount>=0),due_date date,status text NOT NULL DEFAULT 'unpaid' CHECK(status IN('unpaid','partial','paid')));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_payables TO authenticated; GRANT ALL ON public.fin_payables TO service_role;
ALTER TABLE public.fin_payables ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.fin_notes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE,seq int NOT NULL,challenge text,action text,recommendation text);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.fin_notes TO authenticated; GRANT ALL ON public.fin_notes TO service_role;
ALTER TABLE public.fin_notes ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.fin_report_events(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),report_id uuid NOT NULL REFERENCES public.fin_reports(id) ON DELETE CASCADE,from_status text NOT NULL,to_status text NOT NULL,reason text,previous_snapshot jsonb,changed_by uuid,changed_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.fin_report_events TO authenticated; GRANT ALL ON public.fin_report_events TO service_role;
ALTER TABLE public.fin_report_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_events_read ON public.fin_report_events FOR SELECT TO authenticated USING(true);
CREATE TABLE public.fin_advisor_state(id text PRIMARY KEY DEFAULT 'advisor' CHECK(id='advisor'),archived boolean NOT NULL DEFAULT false,reason text,changed_by uuid,updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.fin_advisor_state TO authenticated; GRANT ALL ON public.fin_advisor_state TO service_role;
ALTER TABLE public.fin_advisor_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY fin_advisor_read ON public.fin_advisor_state FOR SELECT TO authenticated USING(true);
INSERT INTO public.fin_advisor_state(id) VALUES('advisor');
CREATE FUNCTION public.fin_report_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF TG_OP='DELETE' THEN IF OLD.status='approved' THEN RAISE EXCEPTION 'التقرير معتمد؛ أعد فتحه أولاً'; END IF; RETURN OLD; END IF;
 IF TG_OP='INSERT' THEN SELECT fiscal_type INTO NEW.fiscal_type FROM organizations WHERE id=NEW.org_id AND status='active'; IF NEW.fiscal_type IS NULL THEN RAISE EXCEPTION 'المؤسسة غير متاحة'; END IF; IF NEW.status<>'draft' OR NEW.snapshot IS NOT NULL OR NEW.approved_by IS NOT NULL THEN RAISE EXCEPTION 'التقرير الجديد يبدأ مسودة'; END IF;
 ELSE
 IF (NEW.org_id,NEW.fiscal_year,NEW.quarter,NEW.fiscal_type) IS DISTINCT FROM (OLD.org_id,OLD.fiscal_year,OLD.quarter,OLD.fiscal_type) THEN RAISE EXCEPTION 'هوية التقرير مقفلة'; END IF;
 IF current_setting('fin.transition',true) IS DISTINCT FROM 'on' AND (OLD.status='approved' OR (NEW.status,NEW.snapshot,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM (OLD.status,OLD.snapshot,OLD.approved_by,OLD.approved_at)) THEN RAISE EXCEPTION 'التقرير معتمد أو يحتاج إجراء اعتماد'; END IF;
 END IF; NEW.updated_at:=clock_timestamp(); RETURN NEW; END $$;
CREATE TRIGGER fin_report_guard BEFORE INSERT OR UPDATE OR DELETE ON public.fin_reports FOR EACH ROW EXECUTE FUNCTION public.fin_report_guard();
CREATE FUNCTION public.fin_child_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r fin_reports; rid uuid; BEGIN
 rid:=CASE WHEN TG_OP='DELETE' THEN OLD.report_id ELSE NEW.report_id END; SELECT * INTO r FROM fin_reports WHERE id=rid FOR UPDATE;
 IF TG_OP='UPDATE' AND NEW.report_id IS DISTINCT FROM OLD.report_id THEN RAISE EXCEPTION 'هوية السطر مقفلة'; END IF;
 IF r.id IS NULL AND TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF r.id IS NULL OR r.status='approved' THEN RAISE EXCEPTION 'التقرير معتمد؛ أعد فتحه للتعديل'; END IF;
 UPDATE fin_reports SET updated_at=clock_timestamp() WHERE id=rid; RETURN coalesce(NEW,OLD); END $$;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes'] LOOP
 EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING(true)',t||'_read',t);
 EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING(private.has_role(auth.uid(),''admin'') OR private.has_role(auth.uid(),''developer'')) WITH CHECK(private.has_role(auth.uid(),''admin'') OR private.has_role(auth.uid(),''developer''))',t||'_write',t);
 EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fin_child_guard()',t||'_guard',t);
 EXECUTE format('CREATE INDEX ON public.%I(report_id)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['fin_reports','fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes','fin_report_events','fin_advisor_state'] LOOP EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_row_change()','audit_'||t,t); END LOOP; END $$;
CREATE FUNCTION public.save_fin_report(p_data jsonb,p_revision text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$ DECLARE r fin_reports; rid uuid; t text; x jsonb; BEGIN
 IF NOT(private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'developer')) THEN RAISE EXCEPTION 'صلاحيات غير كافية'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(p_data->>'org_id'),(p_data->>'fiscal_year')::int);
 SELECT * INTO r FROM fin_reports WHERE org_id=p_data->>'org_id' AND fiscal_year=(p_data->>'fiscal_year')::int AND quarter=p_data->>'quarter' FOR UPDATE;
 IF r.status='approved' THEN RAISE EXCEPTION 'التقرير معتمد؛ أعد فتحه قبل الاستيراد أو التعديل'; END IF;
 IF r.id IS NOT NULL AND r.updated_at IS DISTINCT FROM p_revision::timestamptz THEN RAISE EXCEPTION 'تغير التقرير؛ أعد تحميل المعاينة'; END IF;
 IF r.id IS NULL THEN INSERT INTO fin_reports(org_id,fiscal_year,quarter,fiscal_type,prepared_by,reviewed_by,annual_budget,source_upload_id) VALUES(p_data->>'org_id',(p_data->>'fiscal_year')::int,p_data->>'quarter','calendar',p_data->>'prepared_by',p_data->>'reviewed_by',(p_data->>'annual_budget')::numeric,(p_data->>'source_upload_id')::uuid) RETURNING id INTO rid;
 ELSE rid:=r.id; UPDATE fin_reports SET prepared_by=p_data->>'prepared_by',reviewed_by=p_data->>'reviewed_by',annual_budget=(p_data->>'annual_budget')::numeric,source_upload_id=coalesce((p_data->>'source_upload_id')::uuid,source_upload_id) WHERE id=rid; END IF;
 FOREACH t IN ARRAY ARRAY['fin_lines','fin_cash','fin_receivables','fin_payables','fin_notes'] LOOP
 EXECUTE format('DELETE FROM public.%I WHERE report_id=$1',t) USING rid;
 FOR x IN SELECT value FROM jsonb_array_elements(coalesce(p_data->substring(t from 5),'[]'::jsonb)) LOOP
 x:=(x-ARRAY['id','report_id'])||jsonb_build_object('id',gen_random_uuid(),'report_id',rid);
 EXECUTE format('INSERT INTO public.%I SELECT r.* FROM jsonb_populate_record(NULL::public.%I,$1) r',t,t) USING x;
 END LOOP; END LOOP;
 IF p_data->>'source_upload_id' IS NOT NULL THEN UPDATE uploads SET status='processed',org_id=p_data->>'org_id',period=(p_data->>'quarter')||' '||(p_data->>'fiscal_year'),rows_extracted=jsonb_array_length(coalesce(p_data->'lines','[]')),extracted_summary=jsonb_build_object('fin_report_id',rid) WHERE id=(p_data->>'source_upload_id')::uuid; END IF;
 RETURN rid; END $$;
GRANT EXECUTE ON FUNCTION public.save_fin_report(jsonb,text) TO authenticated; REVOKE EXECUTE ON FUNCTION public.save_fin_report(jsonb,text) FROM PUBLIC,anon;
CREATE FUNCTION public.transition_fin_report(p_id uuid,p_approve boolean,p_revision text,p_snapshot jsonb DEFAULT NULL,p_reason text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE r fin_reports; BEGIN
 IF NOT coalesce(private.has_role(auth.uid(),'admin'),false) THEN RAISE EXCEPTION 'للمسؤول فقط'; END IF;
 SELECT * INTO r FROM fin_reports WHERE id=p_id FOR UPDATE; IF r.id IS NULL OR r.updated_at IS DISTINCT FROM p_revision::timestamptz THEN RAISE EXCEPTION 'تغير التقرير؛ أعد تحميله'; END IF;
 IF p_approve THEN IF r.status<>'draft' OR jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'نسخة مجمدة مطلوبة'; END IF;
 ELSE IF r.status<>'approved' OR length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'سبب إعادة الفتح مطلوب (10 أحرف على الأقل)'; END IF; END IF;
 INSERT INTO fin_report_events(report_id,from_status,to_status,reason,previous_snapshot,changed_by) VALUES(r.id,r.status,CASE WHEN p_approve THEN 'approved' ELSE 'draft' END,p_reason,r.snapshot,auth.uid());
 PERFORM set_config('fin.transition','on',true);
 UPDATE fin_reports SET status=CASE WHEN p_approve THEN 'approved' ELSE 'draft' END,snapshot=CASE WHEN p_approve THEN p_snapshot ELSE NULL END,approved_by=CASE WHEN p_approve THEN auth.uid() ELSE NULL END,approved_at=CASE WHEN p_approve THEN now() ELSE NULL END WHERE id=r.id;
 PERFORM set_config('fin.transition','off',true); END $$;
REVOKE EXECUTE ON FUNCTION public.transition_fin_report(uuid,boolean,text,jsonb,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.transition_fin_report(uuid,boolean,text,jsonb,text) TO authenticated;
CREATE FUNCTION public.set_fin_advisor_archive(p_archived boolean,p_reason text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT coalesce(private.has_role(auth.uid(),'admin'),false) THEN RAISE EXCEPTION 'للمسؤول فقط'; END IF;
 IF NOT p_archived AND length(btrim(coalesce(p_reason,'')))<10 THEN RAISE EXCEPTION 'سبب إعادة الفتح مطلوب (10 أحرف على الأقل)'; END IF;
 UPDATE fin_advisor_state SET archived=p_archived,reason=p_reason,changed_by=auth.uid(),updated_at=now() WHERE id='advisor'; END $$;
REVOKE EXECUTE ON FUNCTION public.set_fin_advisor_archive(boolean,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.set_fin_advisor_archive(boolean,text) TO authenticated;
CREATE FUNCTION public.fin_advisor_archive_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM fin_advisor_state WHERE archived) AND (TG_TABLE_NAME='advisor_snapshots' OR (coalesce(to_jsonb(NEW)->>'data_type',to_jsonb(OLD)->>'data_type','') IN('تقارير المستشار المالي','التقرير المالي')) OR coalesce(to_jsonb(NEW)->>'file_name',to_jsonb(OLD)->>'file_name','') ~* '(المستشار.?المالي|التقرير.?المالي.?الشهري|financial.?advisor|monthly.?financial)') THEN RAISE EXCEPTION 'قسم المستشار المالي مؤرشف؛ الرفع والتعديل غير متاحين'; END IF; RETURN coalesce(NEW,OLD); END $$;
CREATE TRIGGER fin_advisor_lock BEFORE INSERT OR UPDATE OR DELETE ON public.advisor_snapshots FOR EACH ROW EXECUTE FUNCTION public.fin_advisor_archive_guard();
CREATE TRIGGER fin_advisor_upload_lock BEFORE INSERT OR UPDATE OR DELETE ON public.uploads FOR EACH ROW EXECUTE FUNCTION public.fin_advisor_archive_guard();