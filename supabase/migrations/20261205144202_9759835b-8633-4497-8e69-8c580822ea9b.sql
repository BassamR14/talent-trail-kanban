ALTER TABLE public.applications ADD COLUMN cv_path text;
CREATE POLICY "admins read all cvs" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'cvs' AND public.is_admin());
CREATE POLICY "customers read own company cvs" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'cvs' AND (storage.foldername(name))[1] = public.current_company_id()::text);