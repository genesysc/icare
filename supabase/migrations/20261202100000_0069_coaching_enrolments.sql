-- =============================================================================
-- 0069 — Career Coaching service agreement (spec: docs/superpowers/specs/
-- 2026-12-02-coaching-agreement-design.md).
--
-- One row per (account, terms version): the customer's acceptance of the
-- services schedule and refund terms, the payment, and the start-now consent.
-- Same model as 0065/0067/0060: no service key. Customer functions use
-- auth.uid(); admin functions open with is_app_admin(); machine callers
-- (Stripe webhook, reminder sweep) pass the shared app_secrets secret, as the
-- live-in alerts do. No client RLS policies: the table is reachable ONLY
-- through these functions. Create-only: no drops or deletes.
--
-- Firewall (HANDOVER §1.1/§1.2): nothing outside the coaching module and
-- /admin reads this table; it never feeds ranking, visibility or invites.
-- =============================================================================

create table public.coaching_enrolments (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id),
  terms_version    text not null,
  reference        text not null unique,
  accepted_at      timestamptz,
  accepted_ip      text,
  accepted_ua      text,
  status           text not null default 'enrolled' check (status in ('enrolled', 'paid')),
  payment_method   text check (payment_method in ('bank_transfer', 'stripe', 'cash', 'paypal', 'other')),
  payment_ref      text,
  stripe_session_id text unique,
  amount_pennies   integer check (amount_pennies is null or amount_pennies > 0),
  paid_at          timestamptz,
  consent_at       timestamptz,
  consent_ip       text,
  consent_source   text check (consent_source in ('stripe_checkbox', 'email_confirmation')),
  consent_token    text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  final_sent_at    timestamptz,
  reminder_sent_at timestamptz,
  amount_mismatch  boolean not null default false,
  created_by_admin uuid references public.accounts(id),
  admin_note       text,
  created_at       timestamptz not null default now(),
  unique (account_id, terms_version)
);
alter table public.coaching_enrolments enable row level security;

create table public.coaching_orphan_payments (
  id                  uuid primary key default gen_random_uuid(),
  stripe_session_id   text unique,
  client_reference_id text,
  email               text,
  amount_pennies      integer,
  note                text,
  created_at          timestamptz not null default now()
);
alter table public.coaching_orphan_payments enable row level security;

-- One shape for everything the Worker needs to email about a record.
create type public.coaching_result as (
  outcome         text,
  enrolment_id    uuid,
  account_id      uuid,
  full_name       text,
  email           text,
  reference       text,
  terms_version   text,
  accepted_at     timestamptz,
  accepted_ip     text,
  paid_at         timestamptz,
  amount_pennies  integer,
  payment_method  text,
  payment_ref     text,
  consent_at      timestamptz,
  consent_source  text,
  consent_token   text,
  amount_mismatch boolean
);

create or replace function public.coaching_new_reference()
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'ICC-' || (
      select string_agg(substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1), '')
        from generate_series(1, 6)
    );
    exit when not exists (select 1 from coaching_enrolments where reference = v_ref);
  end loop;
  return v_ref;
end;
$$;

create or replace function public.coaching_result_for(p_id uuid, p_outcome text)
returns public.coaching_result
language sql
stable
security definer
set search_path = public
as $$
  select row(p_outcome, e.id, e.account_id, a.full_name, a.email::text, e.reference, e.terms_version,
             e.accepted_at, e.accepted_ip, e.paid_at, e.amount_pennies, e.payment_method, e.payment_ref,
             e.consent_at, e.consent_source, e.consent_token, e.amount_mismatch)::public.coaching_result
    from coaching_enrolments e join accounts a on a.id = e.account_id
   where e.id = p_id;
$$;

-- Admin-facing variant: the consent token is the customer's credential for
-- confirming "start now", so admin functions must never hand it out. The Worker
-- fetches it for the email through coaching_token_for (secret-gated, anon only).
create or replace function public.coaching_result_no_token(p_id uuid, p_outcome text)
returns public.coaching_result
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.coaching_result;
begin
  v := coaching_result_for(p_id, p_outcome);
  v.consent_token := null;
  return v;
end;
$$;

create or replace function public.coaching_check_secret(p_secret text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_secret text;
begin
  select value into v_secret from app_secrets where key = 'news_ingest_secret';
  if v_secret is null or p_secret is distinct from v_secret then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------- customer --

create or replace function public.coaching_enroll(p_terms_version text, p_ip text, p_ua text)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row coaching_enrolments;
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select * into v_row from coaching_enrolments where account_id = v_uid and terms_version = p_terms_version for update;
  if found then
    if v_row.accepted_at is null then
      update coaching_enrolments set accepted_at = now(), accepted_ip = p_ip, accepted_ua = p_ua where id = v_row.id;
      return coaching_result_for(v_row.id, 'accepted_existing');
    end if;
    return coaching_result_for(v_row.id, 'existing');
  end if;
  insert into coaching_enrolments (account_id, terms_version, reference, accepted_at, accepted_ip, accepted_ua)
  values (v_uid, p_terms_version, coaching_new_reference(), now(), p_ip, p_ua)
  returning * into v_row;
  return coaching_result_for(v_row.id, 'created');
end;
$$;

create or replace function public.coaching_my_enrolments()
returns setof public.coaching_result
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  return query
  select 'ok'::text, e.id, e.account_id, a.full_name, a.email::text, e.reference, e.terms_version,
         e.accepted_at, e.accepted_ip, e.paid_at, e.amount_pennies, e.payment_method, e.payment_ref,
         e.consent_at, e.consent_source, null::text, e.amount_mismatch
    from coaching_enrolments e join accounts a on a.id = e.account_id
   where e.account_id = auth.uid()
   order by e.created_at desc;
end;
$$;

-- Token-based, so it works for anon (bank-transfer customers from an email)
-- and for the signed-in account (admin-triggered records need a match).
create or replace function public.coaching_consent_lookup(p_token text)
returns table (state text, needs_acceptance boolean, account_id uuid, reference text, full_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select case when e.paid_at is null then 'not_paid'
              when e.consent_at is not null then 'done'
              else 'awaiting' end,
         e.accepted_at is null, e.account_id, e.reference, a.full_name
    from coaching_enrolments e join accounts a on a.id = e.account_id
   where e.consent_token = p_token;
  if not found then
    return query select 'not_found'::text, false, null::uuid, null::text, null::text;
  end if;
end;
$$;

create or replace function public.coaching_confirm_consent(p_token text, p_ip text, p_accept boolean, p_start boolean)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row coaching_enrolments;
begin
  select * into v_row from coaching_enrolments where consent_token = p_token for update;
  if not found then return row('not_found', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)::public.coaching_result; end if;
  if v_row.paid_at is null then return coaching_result_for(v_row.id, 'not_paid'); end if;
  if v_row.consent_at is not null then return coaching_result_for(v_row.id, 'already'); end if;
  if v_row.accepted_at is null then
    -- Admin-triggered record: the customer must be signed in as this account
    -- and tick both boxes. An admin can never accept on their behalf.
    if auth.uid() is distinct from v_row.account_id then return coaching_result_for(v_row.id, 'wrong_account'); end if;
    if not (coalesce(p_accept, false) and coalesce(p_start, false)) then return coaching_result_for(v_row.id, 'incomplete'); end if;
    update coaching_enrolments set accepted_at = now(), accepted_ip = p_ip where id = v_row.id;
  elsif not coalesce(p_start, false) then
    return coaching_result_for(v_row.id, 'incomplete');
  end if;
  update coaching_enrolments
     set consent_at = now(), consent_ip = p_ip, consent_source = 'email_confirmation'
   where id = v_row.id;
  return coaching_result_for(v_row.id, 'confirmed');
end;
$$;

-- ------------------------------------------------------------------- admin --

create or replace function public.admin_coaching_list(p_q text default null)
returns table (
  id uuid, reference text, full_name text, email text, terms_version text, status text, phase text,
  accepted_at timestamptz, paid_at timestamptz, amount_pennies integer, payment_method text, payment_ref text,
  consent_at timestamptz, consent_source text, amount_mismatch boolean, admin_note text, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(btrim(p_q), '');
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select e.id, e.reference, a.full_name, a.email::text, e.terms_version, e.status,
         case when e.status = 'enrolled' then 'enrolled'
              when e.amount_mismatch then 'mismatch_review'
              when e.consent_at is not null then 'active'
              when e.accepted_at is null then 'paid_outside_awaiting_agreement'
              else 'paid_awaiting_consent' end,
         e.accepted_at, e.paid_at, e.amount_pennies, e.payment_method, e.payment_ref,
         e.consent_at, e.consent_source, e.amount_mismatch, e.admin_note, e.created_at
    from coaching_enrolments e join accounts a on a.id = e.account_id
   where v_q is null or a.full_name ilike '%' || v_q || '%' or a.email::text ilike '%' || v_q || '%' or e.reference ilike '%' || v_q || '%'
   order by e.created_at desc
   limit 100;
end;
$$;

create or replace function public.admin_coaching_mark_paid(p_id uuid, p_amount integer, p_paid_on date, p_method text, p_ref text)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row coaching_enrolments;
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_row from coaching_enrolments where id = p_id for update;
  if not found then return row('not_found', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)::public.coaching_result; end if;
  if v_row.status = 'paid' then return coaching_result_no_token(v_row.id, 'already_paid'); end if;
  update coaching_enrolments
     set status = 'paid', amount_pennies = p_amount, paid_at = p_paid_on::timestamptz,
         payment_method = p_method, payment_ref = nullif(btrim(p_ref), '')
   where id = v_row.id;
  return coaching_result_no_token(v_row.id, 'paid');
end;
$$;

create or replace function public.admin_coaching_manual_trigger(
  p_account_id uuid, p_terms_version text, p_amount integer, p_paid_on date, p_method text, p_ref text, p_note text
)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row coaching_enrolments;
  v_admin uuid := auth.uid();
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from accounts where id = p_account_id) then
    return row('no_account', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)::public.coaching_result;
  end if;
  select * into v_row from coaching_enrolments where account_id = p_account_id and terms_version = p_terms_version for update;
  if found then
    if v_row.status = 'paid' then return coaching_result_no_token(v_row.id, 'already_paid'); end if;
    update coaching_enrolments
       set status = 'paid', amount_pennies = p_amount, paid_at = p_paid_on::timestamptz, payment_method = p_method,
           payment_ref = nullif(btrim(p_ref), ''), created_by_admin = v_admin, admin_note = nullif(btrim(p_note), '')
     where id = v_row.id;
    return coaching_result_no_token(v_row.id, 'triggered');
  end if;
  insert into coaching_enrolments (account_id, terms_version, reference, status, amount_pennies, paid_at,
                                   payment_method, payment_ref, created_by_admin, admin_note)
  values (p_account_id, p_terms_version, coaching_new_reference(), 'paid', p_amount, p_paid_on::timestamptz,
          p_method, nullif(btrim(p_ref), ''), v_admin, nullif(btrim(p_note), ''))
  returning * into v_row;
  return coaching_result_no_token(v_row.id, 'triggered');
end;
$$;

-- Founder has reviewed a Stripe payment whose amount differed from £499 (coupon,
-- price change...) and accepts it: clear the flag so the final document can go.
create or replace function public.admin_coaching_resolve_mismatch(p_id uuid)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row coaching_enrolments;
begin
  if not is_app_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_row from coaching_enrolments where id = p_id for update;
  if not found then return row('not_found', null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)::public.coaching_result; end if;
  if not v_row.amount_mismatch then return coaching_result_no_token(v_row.id, 'no_mismatch'); end if;
  update coaching_enrolments set amount_mismatch = false where id = v_row.id;
  return coaching_result_no_token(v_row.id, 'resolved');
end;
$$;

-- ----------------------------------------------------------------- machine --

create or replace function public.coaching_token_for(p_secret text, p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_token text;
begin
  perform coaching_check_secret(p_secret);
  select consent_token into v_token from coaching_enrolments where id = p_id;
  return v_token;
end;
$$;

create or replace function public.coaching_stripe_paid(
  p_secret text, p_session_id text, p_client_ref text, p_email text, p_amount integer, p_terms_accepted boolean
)
returns public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row coaching_enrolments;
  v_blank constant public.coaching_result := row(null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)::public.coaching_result;
  v_res public.coaching_result;
begin
  perform coaching_check_secret(p_secret);
  if exists (select 1 from coaching_enrolments where stripe_session_id = p_session_id)
     or exists (select 1 from coaching_orphan_payments where stripe_session_id = p_session_id) then
    v_res := v_blank; v_res.outcome := 'duplicate'; return v_res;
  end if;
  if p_client_ref is not null and p_client_ref ~ '^[0-9a-fA-F-]{36}$' then
    select * into v_row from coaching_enrolments where id = p_client_ref::uuid for update;
  end if;
  if v_row.id is null or v_row.status = 'paid' then
    insert into coaching_orphan_payments (stripe_session_id, client_reference_id, email, amount_pennies, note)
    values (p_session_id, p_client_ref, p_email, p_amount,
            case when v_row.id is null then 'no matching enrolment' else 'enrolment already paid' end)
    on conflict (stripe_session_id) do nothing;
    v_res := v_blank; v_res.outcome := 'orphan'; v_res.email := p_email; v_res.amount_pennies := p_amount;
    v_res.reference := p_client_ref;
    return v_res;
  end if;
  update coaching_enrolments
     set status = 'paid', payment_method = 'stripe', stripe_session_id = p_session_id, amount_pennies = p_amount,
         paid_at = now(), amount_mismatch = (p_amount is distinct from 49900),
         consent_at = case when coalesce(p_terms_accepted, false) and accepted_at is not null then now() end,
         consent_source = case when coalesce(p_terms_accepted, false) and accepted_at is not null then 'stripe_checkbox' end
   where id = v_row.id;
  select * into v_row from coaching_enrolments where id = v_row.id;
  return coaching_result_for(v_row.id,
    case when v_row.amount_mismatch then 'amount_mismatch'
         when v_row.consent_at is not null then 'paid_consented'
         else 'paid_awaiting_consent' end);
end;
$$;

create or replace function public.coaching_claim_reminders(p_secret text)
returns setof public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  perform coaching_check_secret(p_secret);
  for r in
    update coaching_enrolments
       set reminder_sent_at = now()
     where status = 'paid' and consent_at is null and amount_mismatch = false
       and reminder_sent_at is null and paid_at < now() - interval '3 days'
    returning id
  loop
    return next coaching_result_for(r.id, 'reminder');
  end loop;
end;
$$;

create or replace function public.coaching_claim_final(p_secret text)
returns setof public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  perform coaching_check_secret(p_secret);
  for r in
    update coaching_enrolments
       set final_sent_at = now()
     where status = 'paid' and consent_at is not null and accepted_at is not null
       and amount_mismatch = false and final_sent_at is null
    returning id
  loop
    return next coaching_result_for(r.id, 'final');
  end loop;
end;
$$;

-- Claims the final document for ONE record; returns nothing if it was already
-- claimed, so replays and double-clicks cannot send it twice.
create or replace function public.coaching_claim_final_for(p_secret text, p_id uuid)
returns setof public.coaching_result
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform coaching_check_secret(p_secret);
  update coaching_enrolments
     set final_sent_at = now()
   where id = p_id and status = 'paid' and consent_at is not null and accepted_at is not null
     and amount_mismatch = false and final_sent_at is null
  returning id into v_id;
  if v_id is not null then
    return next coaching_result_for(v_id, 'final');
  end if;
end;
$$;

create or replace function public.coaching_release_final(p_secret text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform coaching_check_secret(p_secret);
  update coaching_enrolments set final_sent_at = null where id = p_id;
end;
$$;

-- ------------------------------------------------------------------ grants --

revoke all on function public.coaching_result_no_token(uuid, text) from public, anon, authenticated;
revoke all on function public.coaching_new_reference() from public, anon, authenticated;
revoke all on function public.coaching_result_for(uuid, text) from public, anon, authenticated;
revoke all on function public.coaching_check_secret(text) from public, anon, authenticated;

revoke all on function public.coaching_enroll(text, text, text) from public, anon, authenticated;
grant execute on function public.coaching_enroll(text, text, text) to authenticated;
revoke all on function public.coaching_my_enrolments() from public, anon, authenticated;
grant execute on function public.coaching_my_enrolments() to authenticated;

revoke all on function public.coaching_consent_lookup(text) from public, anon, authenticated;
grant execute on function public.coaching_consent_lookup(text) to anon, authenticated;
revoke all on function public.coaching_confirm_consent(text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.coaching_confirm_consent(text, text, boolean, boolean) to anon, authenticated;

revoke all on function public.admin_coaching_list(text) from public, anon, authenticated;
grant execute on function public.admin_coaching_list(text) to authenticated;
revoke all on function public.admin_coaching_mark_paid(uuid, integer, date, text, text) from public, anon, authenticated;
grant execute on function public.admin_coaching_mark_paid(uuid, integer, date, text, text) to authenticated;
revoke all on function public.admin_coaching_manual_trigger(uuid, text, integer, date, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_coaching_manual_trigger(uuid, text, integer, date, text, text, text) to authenticated;

revoke all on function public.coaching_stripe_paid(text, text, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.coaching_stripe_paid(text, text, text, text, integer, boolean) to anon;
revoke all on function public.coaching_claim_reminders(text) from public, anon, authenticated;
grant execute on function public.coaching_claim_reminders(text) to anon;
revoke all on function public.coaching_claim_final(text) from public, anon, authenticated;
grant execute on function public.coaching_claim_final(text) to anon;
revoke all on function public.coaching_claim_final_for(text, uuid) from public, anon, authenticated;
grant execute on function public.coaching_claim_final_for(text, uuid) to anon;
revoke all on function public.coaching_release_final(text, uuid) from public, anon, authenticated;
grant execute on function public.coaching_release_final(text, uuid) to anon;

revoke all on function public.admin_coaching_resolve_mismatch(uuid) from public, anon, authenticated;
grant execute on function public.admin_coaching_resolve_mismatch(uuid) to authenticated;
revoke all on function public.coaching_token_for(text, uuid) from public, anon, authenticated;
grant execute on function public.coaching_token_for(text, uuid) to anon;
