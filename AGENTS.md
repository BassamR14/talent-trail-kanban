<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Project rules

- Tenant isolation is enforced by RLS via `public.is_admin()` and `public.current_company_id()`; browser code queries Supabase directly with the anon client. Why: one source of truth for access, no duplicated checks.
- Customers omit jobs/candidates `company_id` so it defaults to `current_company_id()`; admins pass the selected company explicitly. Why: customers cannot pick another tenant, and admins have no tenant of their own.
- Profiles have no self-update policy; role/company changes are admin-only. Why: prevents privilege escalation.
- Signed-in pages use `ssr: false` and the `AuthProvider` in `src/lib/auth.tsx`. Why: session lives in the browser.
- Public apply page uses server functions in `src/lib/apply.functions.ts` with the service role; anon has no table or storage access. CVs are written only by the server and read via signed URLs gated by storage policies. Why: visitors stay off RLS-protected tables.
- Shared queries and pure helpers live in `src/lib/ats.ts`, not route files. Why: route files may only export Route.

## Project rules (maintained by me, not Lovable)

### About the project

Multi-tenant applicant tracking system (ATS). Roles:

- admin: platform staff, no company_id, manages all companies; can "view as" a company via the header switcher and use the same Jobs/Pipeline pages.
- customer: belongs to one company, only sees its own company's data.
- Public visitors: only the public apply page (not built yet).

Tables: companies, profiles (role, company_id), jobs (slug for public link), candidates, applications (stage: applied, screening, interview, offer, hired, rejected).

### Rules

- Never put secret keys (service_role, AI API keys) in frontend code, .env or the repo.
- Never add or edit files in supabase/migrations/. If a task needs a database change, stop and describe the exact change needed so I can ask Lovable to make it.
- Admins have no company_id: when an admin creates jobs/candidates, pass the selected company_id explicitly.
- Creating users uses the service role in a server function; this only works on Lovable hosting, not on localhost. That is expected.
- Every mutation must invalidate all cached data that depends on it, using queryKeys / invalidateRelatedQueries in src/lib/ats.ts.
- Keep changes small and focused. Don't refactor unrelated code.
- Use npm with legacy-peer-deps (see .npmrc).
- Before finishing a task, run the linter, tests and `npm run build`, and report the results.

### Commit messages

- Format: a short summary line (max ~72 chars, prefixed with feat:, fix:, docs:, chore: or refactor:), a blank line, then a body.
- The body explains WHAT changed and WHY, as bullet points, naming the main files or components touched.
- Mention database or security-relevant changes explicitly (e.g. "uses service role after RLS check").
- If something was intentionally left out or needs a follow-up, say so in the body.
- Only skip the body for trivial changes (typo, formatting).
