# Candidate phone column — database-only SQL

Adds one nullable column to `public.candidates` and a check constraint on it. No other
schema changes, no policy or grant changes, no data changes.

```sql
-- 1. Add the nullable column.
alter table public.candidates
  add column if not exists phone text;

comment on column public.candidates.phone is
  'Optional contact phone number, at most 30 characters.';

-- 2. Limit its length to 30 characters. NULL stays allowed.
alter table public.candidates
  add constraint candidates_phone_max_30_chars
  check (phone is null or char_length(phone) <= 30);
```

## What this does and does not change

- `phone` is nullable text, so every existing candidate row keeps working with no backfill.
- The check constraint rejects a value longer than 30 characters. It is written
  `phone is null or char_length(phone) <= 30` so an empty field (NULL) is always accepted.
- Adding a nullable column with no default is a metadata-only change in Postgres: no table
  rewrite, no row scan, so it is instant and does not block writes.
- The constraint is added without `NOT VALID`. The column is brand new and therefore empty,
  so there is nothing existing for it to validate against.
- No `GRANT` statements are needed: the existing table-level grants already cover new
  columns, and no new table is created.
- No Row Level Security policy is created, changed, or dropped. The existing policies on
  `candidates` (admins all rows, customers their own company's rows) already govern the new
  column, since policies apply to whole rows.
- No indexes, triggers, functions, or other tables are touched.
- Nothing is deleted, and no rows are modified.

## Rollback

```sql
alter table public.candidates drop constraint if exists candidates_phone_max_30_chars;
alter table public.candidates drop column if exists phone;
```
