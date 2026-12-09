alter table public.candidates
  add column if not exists phone text;

comment on column public.candidates.phone is
  'Optional contact phone number, at most 30 characters.';

alter table public.candidates
  add constraint candidates_phone_max_30_chars
  check (phone is null or char_length(phone) <= 30);