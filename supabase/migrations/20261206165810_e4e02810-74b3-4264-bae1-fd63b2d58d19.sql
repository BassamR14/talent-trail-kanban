CREATE INDEX application_events_actor_idx
  ON public.application_events (actor_id);

DROP POLICY "admins read all application events" ON public.application_events;
DROP POLICY "customers read own company application events" ON public.application_events;

CREATE POLICY "signed-in users read permitted application events"
ON public.application_events
FOR SELECT
TO authenticated
USING (
  public.is_admin()
  OR company_id = public.current_company_id()
);