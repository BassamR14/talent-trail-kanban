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

# Candidate email uniqueness

- [x] Show the duplicate-safe SQL for the unique (company_id, lower(btrim(email))) index before applying it.
- [x] Apply the index and confirm it rejects a duplicate email in the same company.
- [x] Add tests for the app's duplicate-email paths (reuse on conflict, new candidate, already-in-this-job).

# Candidate phone field

- [x] Show the SQL for a nullable `candidates.phone` (max 30 characters) before applying it.
- [x] Apply the column and check constraint, then confirm the database accepts a valid value and rejects a longer one.
