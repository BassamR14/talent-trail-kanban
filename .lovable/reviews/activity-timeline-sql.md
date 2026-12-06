# Proposed database changes for application activity and rejection reasons

Database changes only; no UI work is included. Existing table and storage policies remain unchanged.

```sql
-- 1. Track stage timing and an optional rejection reason.
ALTER TABLE public.applications
  ADD COLUMN stage_changed_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN rejection_reason text;

UPDATE public.applications
SET stage_changed_at = updated_at;

-- Keep stage metadata consistent on every update.
CREATE OR REPLACE FUNCTION public.set_application_stage_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF new.stage IS DISTINCT FROM old.stage THEN
    new.stage_changed_at = now();
  END IF;

  IF new.stage <> 'rejected' THEN
    new.rejection_reason = NULL;
  END IF;

  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.set_application_stage_metadata()
FROM public, anon, authenticated;

CREATE TRIGGER applications_stage_metadata
BEFORE UPDATE ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.set_application_stage_metadata();

-- 2. Store the activity timeline.
CREATE TABLE public.application_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name text,
  actor_role public.app_role,
  event_type text NOT NULL CHECK (event_type IN ('applied', 'stage_changed', 'cv_uploaded')),
  from_stage public.application_stage,
  to_stage public.application_stage,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX application_events_application_created_idx
  ON public.application_events (application_id, created_at DESC);

CREATE INDEX application_events_company_idx
  ON public.application_events (company_id);

-- Only signed-in users can read events; service role is used by privileged server code.
GRANT SELECT ON public.application_events TO authenticated;
GRANT ALL ON public.application_events TO service_role;

ALTER TABLE public.application_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admins read all application events"
ON public.application_events
FOR SELECT
TO authenticated
USING (public.is_admin());

CREATE POLICY "customers read own company application events"
ON public.application_events
FOR SELECT
TO authenticated
USING (company_id = public.current_company_id());

-- 3. Record an application when it is created.
CREATE OR REPLACE FUNCTION public.log_application_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_actor_name text;
  v_actor_role public.app_role;
BEGIN
  SELECT j.company_id
  INTO v_company_id
  FROM public.jobs AS j
  WHERE j.id = new.job_id;

  IF auth.uid() IS NOT NULL THEN
    SELECT p.full_name, p.role
    INTO v_actor_name, v_actor_role
    FROM public.profiles AS p
    WHERE p.id = auth.uid();
  END IF;

  INSERT INTO public.application_events (
    application_id,
    company_id,
    actor_id,
    actor_name,
    actor_role,
    event_type,
    created_at
  ) VALUES (
    new.id,
    v_company_id,
    auth.uid(),
    v_actor_name,
    v_actor_role,
    'applied',
    new.created_at
  );

  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_application_created()
FROM public, anon, authenticated;

CREATE TRIGGER applications_log_created
AFTER INSERT ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.log_application_created();

-- Record stage changes and CV uploads as separate events.
CREATE OR REPLACE FUNCTION public.log_application_updated()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_actor_name text;
  v_actor_role public.app_role;
BEGIN
  IF new.stage IS DISTINCT FROM old.stage
     OR (new.cv_path IS DISTINCT FROM old.cv_path AND new.cv_path IS NOT NULL) THEN
    SELECT j.company_id
    INTO v_company_id
    FROM public.jobs AS j
    WHERE j.id = new.job_id;

    IF auth.uid() IS NOT NULL THEN
      SELECT p.full_name, p.role
      INTO v_actor_name, v_actor_role
      FROM public.profiles AS p
      WHERE p.id = auth.uid();
    END IF;
  END IF;

  IF new.stage IS DISTINCT FROM old.stage THEN
    INSERT INTO public.application_events (
      application_id,
      company_id,
      actor_id,
      actor_name,
      actor_role,
      event_type,
      from_stage,
      to_stage,
      detail
    ) VALUES (
      new.id,
      v_company_id,
      auth.uid(),
      v_actor_name,
      v_actor_role,
      'stage_changed',
      old.stage,
      new.stage,
      CASE WHEN new.stage = 'rejected' THEN new.rejection_reason ELSE NULL END
    );
  END IF;

  IF new.cv_path IS DISTINCT FROM old.cv_path AND new.cv_path IS NOT NULL THEN
    INSERT INTO public.application_events (
      application_id,
      company_id,
      actor_id,
      actor_name,
      actor_role,
      event_type
    ) VALUES (
      new.id,
      v_company_id,
      auth.uid(),
      v_actor_name,
      v_actor_role,
      'cv_uploaded'
    );
  END IF;

  RETURN new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_application_updated()
FROM public, anon, authenticated;

CREATE TRIGGER applications_log_updated
AFTER UPDATE ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.log_application_updated();

-- 4. Backfill the initial event for applications that already exist.
INSERT INTO public.application_events (
  application_id,
  company_id,
  actor_id,
  actor_name,
  actor_role,
  event_type,
  created_at
)
SELECT
  a.id,
  j.company_id,
  NULL,
  NULL,
  NULL,
  'applied',
  a.created_at
FROM public.applications AS a
JOIN public.jobs AS j ON j.id = a.job_id;
```

The event table has read policies only. There are no insert, update, or delete policies, and signed-in users receive read access only; the security-definer triggers perform event writes.
