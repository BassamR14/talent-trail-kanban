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
- Shared queries and pure helpers live in `src/lib/ats.ts`, not route files. Why: route files may only export Route.
