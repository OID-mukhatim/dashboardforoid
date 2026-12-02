ALTER TABLE public.document_extractions
  ADD COLUMN approval_status text NOT NULL DEFAULT 'pending_approval',
  ADD COLUMN approved_by uuid,
  ADD COLUMN approved_at timestamptz,
  ADD COLUMN approval_reason text;
ALTER TABLE public.document_extractions ADD CONSTRAINT document_extractions_approval_status_chk
  CHECK (approval_status IN ('pending_approval','approved','rejected'));
CREATE INDEX document_extractions_approval_idx ON public.document_extractions(approval_status, kind);

-- Backfill: every existing extraction was uploaded by the administrator.
UPDATE public.document_extractions e SET approval_status='approved',
  approved_by = (SELECT u.uploaded_by FROM public.uploads u WHERE u.id=e.upload_id),
  approved_at = now(), approval_reason = 'ترحيل: استخراجات قائمة رفعها المدير';
INSERT INTO public.audit_log(table_name, record_id, action, changed_by, old_data, new_data, changed_fields)
SELECT 'document_extractions', e.id::text, 'update', NULL,
  jsonb_build_object('approval_status', NULL),
  jsonb_build_object('approval_status','approved','approved_by',e.approved_by,'approval_reason',e.approval_reason,'migration','extraction_approval'),
  ARRAY['approval_status','approved_by','approved_at','approval_reason']
FROM public.document_extractions e;

-- Insert: decide by uploader role; guard approval columns on update.
CREATE OR REPLACE FUNCTION public.extraction_approval_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_uploader uuid; v_admin boolean;
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT uploaded_by INTO v_uploader FROM public.uploads WHERE id=NEW.upload_id;
    v_uploader := COALESCE(v_uploader, auth.uid());
    SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=v_uploader AND role='admin' AND is_active AND (expires_at IS NULL OR expires_at>now())) INTO v_admin;
    IF v_admin THEN NEW.approval_status:='approved'; NEW.approved_by:=v_uploader; NEW.approved_at:=now(); NEW.approval_reason:=NULL;
    ELSE NEW.approval_status:='pending_approval'; NEW.approved_by:=NULL; NEW.approved_at:=NULL; NEW.approval_reason:=NULL; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.approval_status, NEW.approved_by, NEW.approved_at, NEW.approval_reason) IS DISTINCT FROM (OLD.approval_status, OLD.approved_by, OLD.approved_at, OLD.approval_reason)
     AND COALESCE(current_setting('app.extraction_approval', true),'') <> 'on' THEN
    RAISE EXCEPTION 'extraction approval changes only through set_extraction_approval';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER extraction_approval_guard BEFORE INSERT OR UPDATE ON public.document_extractions
  FOR EACH ROW EXECUTE FUNCTION public.extraction_approval_guard();
CREATE TRIGGER audit_document_extractions AFTER UPDATE ON public.document_extractions
  FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- Notify active admins once per pending upload.
CREATE OR REPLACE FUNCTION public.extraction_pending_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_key text;
BEGIN
  IF NEW.approval_status='pending_approval' AND NEW.upload_id IS NOT NULL THEN
    v_key := 'extraction_pending:'||NEW.upload_id;
    INSERT INTO public.notifications(user_id,type,title,body,link,dedupe_key)
    SELECT ur.user_id,'extraction_pending','extraction_pending',NEW.file_name,'/submissions',v_key FROM public.user_roles ur
    WHERE ur.role='admin' AND ur.is_active AND (ur.expires_at IS NULL OR ur.expires_at>now())
      AND NOT EXISTS(SELECT 1 FROM public.notifications n WHERE n.user_id=ur.user_id AND n.dedupe_key=v_key AND n.read_at IS NULL);
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER extraction_pending_notify AFTER INSERT ON public.document_extractions
  FOR EACH ROW EXECUTE FUNCTION public.extraction_pending_notify();

-- Admin-only decision for all extraction rows of one upload.
CREATE OR REPLACE FUNCTION public.set_extraction_approval(p_upload uuid, p_decision text, p_reason text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_count integer; v_uploader uuid; v_file text; v_from text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'admin only'; END IF;
  IF p_decision NOT IN ('approve','reject','revoke') THEN RAISE EXCEPTION 'invalid decision'; END IF;
  IF p_decision IN ('reject','revoke') AND length(btrim(COALESCE(p_reason,''))) < 10 THEN RAISE EXCEPTION 'reason_required'; END IF;
  v_from := CASE p_decision WHEN 'revoke' THEN 'approved' ELSE 'pending_approval' END;
  PERFORM set_config('app.extraction_approval','on',true);
  IF p_decision='approve' THEN
    UPDATE public.document_extractions SET approval_status='approved', approved_by=auth.uid(), approved_at=now(), approval_reason=NULLIF(btrim(COALESCE(p_reason,'')),'')
    WHERE upload_id=p_upload AND approval_status IN ('pending_approval','rejected');
  ELSE
    UPDATE public.document_extractions SET approval_status=CASE p_decision WHEN 'reject' THEN 'rejected' ELSE 'pending_approval' END,
      approved_by=NULL, approved_at=NULL, approval_reason=btrim(p_reason)
    WHERE upload_id=p_upload AND approval_status=v_from;
  END IF;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  PERFORM set_config('app.extraction_approval','',true);
  IF v_count=0 THEN RAISE EXCEPTION 'nothing_to_change'; END IF;
  SELECT uploaded_by, file_name INTO v_uploader, v_file FROM public.uploads WHERE id=p_upload;
  UPDATE public.notifications SET read_at=now() WHERE dedupe_key='extraction_pending:'||p_upload AND read_at IS NULL;
  IF v_uploader IS NOT NULL AND v_uploader<>auth.uid() THEN
    INSERT INTO public.notifications(user_id,type,title,body,link)
    VALUES (v_uploader, 'extraction_'||CASE p_decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
      'extraction_'||CASE p_decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,
      v_file, '/upload');
  END IF;
  RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.set_extraction_approval(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_extraction_approval(uuid,text,text) TO authenticated;

-- Re-close extraction reads opened for the dashboard: the dashboard now computes on the server.
DROP POLICY IF EXISTS acc_read ON public.document_extractions;
CREATE POLICY acc_read ON public.document_extractions FOR SELECT TO authenticated USING (
  private.my_role() = 'admin'::app_role
  OR ((private.my_role() = 'developer'::app_role) AND entity_code = 'TESTORG')
  OR ((private.my_role() = ANY (ARRAY['staff'::app_role,'developer'::app_role]))
      AND EXISTS (SELECT 1 FROM public.uploads u WHERE u.id = upload_id AND u.uploaded_by = auth.uid()))
);