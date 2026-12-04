create type public.app_role as enum ('admin','customer');
create type public.job_status as enum ('open','closed');
create type public.application_stage as enum ('applied','screening','interview','offer','hired','rejected');

create or replace function public.update_updated_at_column() returns trigger language plpgsql set search_path = public as $$ begin new.updated_at = now(); return new; end; $$;

create table public.companies (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, email text, full_name text, role public.app_role not null default 'customer', company_id uuid references public.companies(id) on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
create or replace function public.current_company_id() returns uuid language sql stable security definer set search_path = public as $$ select company_id from public.profiles where id = auth.uid() and role = 'customer' $$;
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.current_company_id() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;
grant execute on function public.current_company_id() to authenticated, service_role;

create table public.jobs (id uuid primary key default gen_random_uuid(), company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade, title text not null, description text not null default '', contact_name text not null default '', contact_email text not null default '', status public.job_status not null default 'open', slug text not null unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.candidates (id uuid primary key default gen_random_uuid(), company_id uuid not null default public.current_company_id() references public.companies(id) on delete cascade, name text not null, email text not null, linkedin_url text, github_url text, notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.applications (id uuid primary key default gen_random_uuid(), candidate_id uuid not null references public.candidates(id) on delete cascade, job_id uuid not null references public.jobs(id) on delete cascade, stage public.application_stage not null default 'applied', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique (candidate_id, job_id));
create index on public.jobs(company_id); create index on public.candidates(company_id); create index on public.applications(job_id); create index on public.applications(candidate_id); create index on public.profiles(company_id);

grant select, insert, update, delete on public.companies, public.profiles, public.jobs, public.candidates, public.applications to authenticated;
grant all on public.companies, public.profiles, public.jobs, public.candidates, public.applications to service_role;

alter table public.companies enable row level security;
alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.candidates enable row level security;
alter table public.applications enable row level security;

create policy "admins all companies" on public.companies for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customers read own company" on public.companies for select to authenticated using (id = public.current_company_id());

create policy "admins all profiles" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "users read own profile" on public.profiles for select to authenticated using (id = auth.uid());

create policy "admins all jobs" on public.jobs for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customers own company jobs" on public.jobs for all to authenticated using (company_id = public.current_company_id()) with check (company_id = public.current_company_id());

create policy "admins all candidates" on public.candidates for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customers own company candidates" on public.candidates for all to authenticated using (company_id = public.current_company_id()) with check (company_id = public.current_company_id());

create policy "admins all applications" on public.applications for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "customers own company applications" on public.applications for all to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id and j.company_id = public.current_company_id()))
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.company_id = public.current_company_id())
          and exists (select 1 from public.candidates c where c.id = candidate_id and c.company_id = public.current_company_id()));

create or replace function public.check_application_company() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select company_id from public.jobs where id = new.job_id) is distinct from (select company_id from public.candidates where id = new.candidate_id) then
    raise exception 'Candidate and job must belong to the same company';
  end if;
  return new;
end; $$;
create trigger applications_same_company before insert or update on public.applications for each row execute function public.check_application_company();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing; return new; end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into public.profiles (id, email) select id, email from auth.users on conflict do nothing;

create trigger t_companies_u before update on public.companies for each row execute function public.update_updated_at_column();
create trigger t_profiles_u before update on public.profiles for each row execute function public.update_updated_at_column();
create trigger t_jobs_u before update on public.jobs for each row execute function public.update_updated_at_column();
create trigger t_candidates_u before update on public.candidates for each row execute function public.update_updated_at_column();
create trigger t_applications_u before update on public.applications for each row execute function public.update_updated_at_column();