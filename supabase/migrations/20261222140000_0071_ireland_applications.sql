-- 0071: interest form for the Ireland care roles (/ireland, src/ireland.ts).
-- Anyone may insert (like waitlist); nobody can read the table through the API
-- except an app admin via admin_ireland_applications(). CV and licence files
-- live in R2 under ireland/<id>/, so no file path is ever taken from a row.
create table public.ireland_applications (
  id uuid primary key,
  full_name text not null check (char_length(full_name) between 1 and 200),
  email text not null check (char_length(email) <= 254),
  phone text not null check (char_length(phone) <= 40),
  cv_ext text not null check (cv_ext in ('pdf','docx')),
  licence_ext text not null check (licence_ext in ('pdf','jpg','png')),
  consent_version text not null,
  created_at timestamptz not null default now()
);

alter table public.ireland_applications enable row level security;
create policy ireland_applications_insert on public.ireland_applications
  for insert to anon, authenticated with check (true);

create or replace function admin_ireland_applications()
returns setof public.ireland_applications
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from ireland_applications order by created_at desc limit 1000;
end;
$$;

revoke all on function admin_ireland_applications() from public, anon;
grant execute on function admin_ireland_applications() to authenticated;
