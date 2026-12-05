# Proposed database changes for the public apply page

Existing access rules stay as they are. Logged-out visitors get no direct access; all uploads go through the server.

```sql
-- 1. CV path on applications
ALTER TABLE public.applications ADD COLUMN cv_path text;

-- 2. Private bucket "cvs" (created with the storage tool, not SQL):
--    public = false, file_size_limit = 5MB, allowed_mime_types = ['application/pdf']

-- 3. Read access to CVs (no insert/update/delete policies: only the service role writes)
CREATE POLICY "admins read all cvs" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'cvs' AND public.is_admin());

CREATE POLICY "customers read own company cvs" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'cvs'
    AND (storage.foldername(name))[1] = public.current_company_id()::text
  );
```

The unique (candidate_id, job_id) rule already exists, so duplicates are blocked without changes.
