# Admin area

- [x] Add persistent admin company selection and shared role-aware navigation.
- [x] Reuse Jobs and Pipeline with company-scoped admin queries and creates.
- [x] Build Companies and Users admin pages.
- [x] Add the secure create-user server handler (the project blocks new Supabase Edge Functions).
- [x] Add focused tests and verify signed-out routing and anonymous-request rejection.
- [ ] Verify the signed-in admin flow in a real browser session (blocked: this user-managed Supabase project cannot mint a test session).

# Application activity and rejection reasons

- [x] Prepare the database-only SQL for review.
- [x] Apply the activity timeline and rejection-reason migration after approval.
- [x] Verify the new columns, triggers, event backfill, indexes, grants, and read-only access rules.
