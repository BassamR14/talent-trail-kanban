# Mini-ATS

Multi-tenant applicant tracking system. React + TanStack Start + TypeScript + Tailwind + shadcn/ui, Supabase backend.

## Roles

- admin: platform staff, sees and manages all companies. Can act on behalf of a customer.
- customer: belongs to one company, only sees its own company's data.
- Public visitors: can only use the public apply page (not built yet).

## Data

companies, profiles (role, company_id), jobs (slug for public link), candidates, applications (stage: applied, screening, interview, offer, hired, rejected).

## Rules

- Never put secret keys (service_role, AI API keys) in frontend code or .env. Secrets go in Supabase Edge Function secrets.
- Every new table must have Row Level Security enabled with policies.
- Database changes: write the SQL as a new file in supabase/migrations/ and tell me to run it. Don't assume it has been applied.
- Admins have no company_id; when an admin creates jobs/candidates, company_id must be passed explicitly.
- Keep changes small and focused. Don't refactor unrelated code.
- Use npm with legacy-peer-deps (see .npmrc).
