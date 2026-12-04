# Talent Trail Kanban

Build a multi-tenant applicant tracking system (ATS) using my connected Supabase project. Use React, TypeScript, Tailwind and shadcn/ui. Clean, compact, professional design.

Data model: companies; profiles (linked to auth users, with role 'admin' or 'customer' and company_id; admins have no company); jobs (company_id, title, description, contact name, contact email, status open/closed, a unique public slug); candidates (company_id, name, email, linkedin_url, github_url, notes); applications (candidate_id, job_id, stage: applied, screening, interview, offer, hired, rejected).

Security: enable Row Level Security on every table. Customers can only read and write rows belonging to their own company. Admins can read and write everything.

Auth: a single login page at /login with email and password, no public sign-up. After login, redirect by role.

Customer views: jobs list with a "New job" button and create/edit form; a form to add a candidate to a job; a kanban board of applications with columns Applied, Screening, Interview, Offer, Hired, and a collapsible Rejected column; drag and drop between columns; filters for job and candidate name.

Don't build the admin area or public apply page yet.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bc8a946b-3cf5-4e7d-ad74-fd459decc954).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
