DROP POLICY IF EXISTS uploads_insert ON storage.objects;
CREATE POLICY uploads_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='uploads' AND (private.is_office() OR private.my_role() IN ('developer','org_manager','org_entry')));
DROP POLICY IF EXISTS uploads_update ON storage.objects;
CREATE POLICY uploads_update ON storage.objects FOR UPDATE TO authenticated USING(bucket_id='uploads' AND (private.is_office() OR private.my_role()='developer' OR owner_id=auth.uid()::text)) WITH CHECK(bucket_id='uploads' AND (private.is_office() OR private.my_role()='developer' OR owner_id=auth.uid()::text));
DROP POLICY IF EXISTS uploads_delete ON storage.objects;
CREATE POLICY uploads_delete ON storage.objects FOR DELETE TO authenticated USING(bucket_id='uploads' AND (private.is_office() OR private.my_role()='developer' OR owner_id=auth.uid()::text));