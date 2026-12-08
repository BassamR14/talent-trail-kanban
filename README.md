# Mini-ATS

A multi-tenant applicant tracking system (ATS). Companies post jobs, collect applications through a public page or add candidates by hand, and track everyone on a kanban board. Platform admins create and manage customer accounts and can act on behalf of any customer.

Built with React, TanStack Start, TypeScript, Tailwind, shadcn/ui and Supabase (Auth, Postgres, Storage).

## Live demo

- App: https://talent-trail-kanban.lovable.app/login
- Admin login: shared privately, not stored in this repository

## Features

**Customers** (a recruiter or hiring manager at one company)

- Overview: open jobs, active candidates, new applications this week, pipeline by stage, candidates that need attention, recent activity
- Create and edit jobs, each with a public application link
- Add candidates manually (name, email, LinkedIn, GitHub, notes, CV)
- Kanban board with six stages: Applied, Screening, Interview, Offer, Hired, Rejected. Drag and drop, or use the stage dropdown in the candidate panel
- Filter the board by job and candidate name
- Candidate panel: profile links, notes, CV download/upload, activity timeline, rejection reason
- Days-in-stage badge, highlighted amber after 14 days and red after 30
- Delete a candidate (all jobs, including CV files) or export their data as a ZIP

**Admins** (platform staff)

- Create companies, customer users and other admin users
- Edit and delete users and companies (company deletion also removes its users, data and CV files)
- Switch to "viewing as [company]" to use the same Jobs, Pipeline and Overview pages as that customer. A banner shows which company is selected

**Applicants** (no account)

- Apply through a job's public link: name, email, optional LinkedIn/GitHub, optional PDF CV, required consent checkbox

## How it works

```
Browser (React) ──► Supabase API ──► Postgres (Row Level Security on every table)
      │                                  Storage (private "cvs" bucket)
      │
      └──► Server functions ──► Supabase with the service role key
           (create/delete user, delete company, delete candidate,
            public apply, CV upload)
```

Most reads and writes go straight from the browser to Supabase using the signed-in user's token. Access is enforced in the database, not in the UI.

Server functions use the secret service role key. They are used only for actions the browser must not do: creating or deleting auth users, deleting storage files, and accepting applications from logged-out visitors. Each one checks the caller's permissions with the user's own client before it touches the service role.

## Security model

- **Roles:** `admin` (no company) and `customer` (exactly one company), stored in `profiles`.
- **Row Level Security** is enabled on every table. Customers can only read and write rows that belong to their own company. Admins can access everything. Logged-out visitors have no direct table access.
- **Helper functions:** `is_admin()` and `current_company_id()` are `security definer` functions used by the policies. They avoid recursive policy lookups.
- **No self-promotion:** `profiles` has no self-update policy, so users cannot change their own role or company.
- **Same-company rule:** a trigger rejects an application that links a candidate and a job from different companies.
- **Activity log:** events are written by database triggers using the caller's identity. Clients can read events but cannot insert, edit or delete them.
- **CV storage:** private bucket, PDF only, 5 MB limit. Users can only read files under their own company's folder, and only the server can write.
- **Secrets:** the service role key is never sent to the browser and is not in this repository. `.env` contains only the Supabase URL and publishable key, which are public by design.

## Data model

| Table                | Purpose                                                                 |
| -------------------- | ----------------------------------------------------------------------- |
| `companies`          | Customer organisations                                                  |
| `profiles`           | One row per user: role, company, name                                   |
| `jobs`               | Job postings, with a unique public slug                                 |
| `candidates`         | People, unique per company by normalised email                          |
| `applications`       | A candidate applying to a job, with stage, rejection reason and CV path |
| `application_events` | Read-only activity timeline                                             |

Database migrations are managed through Lovable and live in `supabase/migrations/`.

## Assumptions

- Every user belongs to one company, or none if they are an admin.
- Accounts are created by admins only. There is no public sign-up. Admins set a temporary password and share it with the user.
- One login page for everyone, with a redirect after login.
- A candidate is unique per company by trimmed, lower-case email. The same person can apply to several jobs in one company, and the same email can exist in different companies.
- The six pipeline stages are fixed for all companies.
- Customers are the data controllers and this platform is the processor.
- Candidate data is stored in an EU region.

## GDPR

- Applicants must tick a consent checkbox before applying
- Deleting a candidate removes the record, all applications, the timeline and CV files
- Candidate data export (JSON, a readable summary and CVs) for access and portability requests; staff names are left out of the exported timeline
- Company offboarding deletes the company, its users, all data and all stored files
- Not built yet: automatic retention limits, storing the time of consent, and a privacy policy link

## Getting started

Prerequisites: Node.js 20 or newer, and a Supabase project.

```bash
git clone https://github.com/BassamR14/talent-trail-kanban.git
cd talent-trail-kanban
npm install --legacy-peer-deps   # the .npmrc already sets this
npm run dev
```

Environment variables:

| File         | Variables                                            | Committed                                                                                                                                         |
| ------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env`       | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes, they are public by design                                                                                                                    |
| `.env.local` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`          | **No.** Needed locally for server functions such as creating users and the public apply page. On Lovable hosting these are provided automatically |

Create the first admin:

1. In Supabase, go to Authentication → Users and add a user.
2. Run in the SQL editor:

```sql
update profiles set role = 'admin', company_id = null where email = 'you@example.com';
```

Sign-ups should be disabled in Supabase (Authentication → Sign In / Providers).

## Scripts

```bash
npm run dev                  # development server
npm run build                # production build
npm run lint
npx vitest run               # unit tests
```

## Project structure

```
src/routes/        TanStack file-based routes (overview, jobs, board, admin, public apply)
src/components/    Shared ATS and UI components
src/lib/ats.ts     Shared queries, query keys, and pure helpers
src/lib/admin.ts   Admin schemas and helpers
src/integrations/  Supabase clients, auth middleware, and generated types
src/hooks/         Shared React hooks
src/test/          Tests and test setup
supabase/          Supabase configuration and migrations (managed via Lovable)
AGENTS.md          Project rules and instructions for AI coding tools
```

## Built with AI tools

The first version was generated with Lovable. Later work used Antigravity and Codex. `AGENTS.md` records the project rules those tools follow, including security rules (no secrets in the repository, RLS on every table) and the workflow for database changes.

## Known limitations and next steps

- No email notifications to applicants or customers
- Admins cannot yet reset passwords or change a user's email
- No automatic data retention or deletion
- Stages are not customisable per company
- Notes are a single text field, not a threaded list with authors
- Lists are not paginated
- The rule that stops an admin changing their own role is enforced in the UI only
- Supabase free projects pause after a week of inactivity
