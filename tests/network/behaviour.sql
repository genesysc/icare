-- Scratch-Postgres behaviour check for migration 0070 (run manually):
--   psql -v ON_ERROR_STOP=1 -f tests/network/behaviour.sql
-- Stubs only the tables/functions the migration's views and policy touch, applies
-- the migration TWICE (must be idempotent), then asserts who can see/contact whom.
create role anon; create role authenticated;
create extension if not exists citext;
create schema auth;
grant usage on schema auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create type account_role as enum ('candidate', 'employer', 'admin');
create type right_to_work as enum ('not_stated', 'citizen');
create function current_role_is(r account_role) returns boolean language sql stable as $$ select coalesce(current_setting('test.role', true), 'candidate')::account_role = r $$;

create table accounts (id uuid primary key, full_name text, email citext, status text not null default 'active');
create table candidates (id uuid primary key references accounts(id), headline text, about text, town text, availability text,
  photo_path text, right_to_work right_to_work not null default 'not_stated', is_published boolean not null default false);
create table professions (id uuid primary key default gen_random_uuid(), name text);
create table candidate_professions (candidate_id uuid, profession_id uuid, is_primary boolean);
create table dbs_records (candidate_id uuid, certificate_number text, reviewed_at timestamptz);
create table employment_history (candidate_id uuid, job_title text, employer text, is_current boolean, started_on date);
create table connections (id uuid primary key default gen_random_uuid(), requester_id uuid, addressee_id uuid, status text not null default 'pending');
alter table connections enable row level security;
create function candidate_is_published(p uuid) returns boolean language sql stable security definer as $$ select coalesce((select is_published from candidates where id = p), false) $$;
create policy connections_requester_insert on connections for insert
  with check (requester_id = auth.uid() and current_role_is('candidate') and candidate_is_published(addressee_id));
create policy connections_parties_read on connections for select using (requester_id = auth.uid() or addressee_id = auth.uid());
grant select, insert on connections to authenticated;

-- people (ids spell their role)
insert into accounts (id, full_name, email, status) values
 ('00000000-0000-0000-0000-00000000000a', 'Pat Published', 'a@x.test', 'active'),
 ('00000000-0000-0000-0000-00000000000b', 'Una Unfinished', 'b@x.test', 'active'),
 ('00000000-0000-0000-0000-00000000000c', 'Opt Out', 'c@x.test', 'active'),
 ('00000000-0000-0000-0000-00000000000d', '   ', 'd@x.test', 'active'),
 ('00000000-0000-0000-0000-00000000000e', 'Closed Account', 'e@x.test', 'closed'),
 ('00000000-0000-0000-0000-00000000000f', 'Pub OptOut', 'f@x.test', 'active'),
 ('00000000-0000-0000-0000-000000000011', 'Connected Optout', 'g@x.test', 'active'),
 ('00000000-0000-0000-0000-000000000012', 'Seed Test', 'seed@icare-test.invalid', 'active'),
 ('00000000-0000-0000-0000-0000000000aa', 'Me Viewer', 'me@x.test', 'active');
insert into candidates (id, headline, about, town, is_published) values
 ('00000000-0000-0000-0000-00000000000a', 'RN', 'About Pat', 'Bolton', true),
 ('00000000-0000-0000-0000-00000000000b', null, 'Private about', null, false),
 ('00000000-0000-0000-0000-00000000000c', null, null, null, false),
 ('00000000-0000-0000-0000-00000000000d', null, null, null, false),
 ('00000000-0000-0000-0000-00000000000e', null, null, null, false),
 ('00000000-0000-0000-0000-00000000000f', 'RN', 'About f', 'Leeds', true),
 ('00000000-0000-0000-0000-000000000011', null, null, null, false),
 ('00000000-0000-0000-0000-000000000012', null, null, null, false),
 ('00000000-0000-0000-0000-0000000000aa', null, null, null, false);
insert into connections (requester_id, addressee_id, status) values
 ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000011', 'accepted');
update candidates set right_to_work = 'citizen' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
insert into dbs_records (candidate_id, certificate_number, reviewed_at) values
 ('00000000-0000-0000-0000-00000000000a', 'CERT-A', now()),
 ('00000000-0000-0000-0000-00000000000b', 'CERT-B', now());
grant select on accounts, candidates to authenticated;

\i supabase/migrations/20261204120000_0070_network_discoverability.sql
\i supabase/migrations/20261204120000_0070_network_discoverability.sql
grant select on candidate_discover, candidate_peer_profile to authenticated;

create function assert_eq(label text, got text, want text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got % want %', label, got, want; end if; raise notice 'ok %', label; end $$;

-- scenario flags (after migration so the column exists)
update candidates set peer_discoverable = false where id in
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000011');

select assert_eq('default is on for existing members', (select peer_discoverable::text from candidates where id = '00000000-0000-0000-0000-00000000000b'), 'true');
select assert_eq('unpublished test seed stays hidden', (select peer_discoverable::text from candidates where id = '00000000-0000-0000-0000-000000000012'), 'false');

set role authenticated; set test.uid = '00000000-0000-0000-0000-0000000000aa'; set test.role = 'candidate';

select assert_eq('discover lists exactly the right members',
  (select string_agg(right(id::text, 2), ',' order by right(id::text, 2)) from candidate_discover where id <> auth.uid()),
  '0a,0b,11'); -- Pat(published), Una(unfinished, discoverable), Connected Optout. NOT: opt-out(0c), blank name(0d), closed(0e), published opt-out(0f), test seed(12)
select assert_eq('unfinished member is listed', (select count(*)::text from candidate_discover where right(id::text,2) = '0b'), '1');
select assert_eq('identity tick shown for a published, DBS-reviewed member', (select identity_verified::text from candidate_discover where right(id::text,2) = '0a'), 'true');
select assert_eq('identity tick HIDDEN for an unfinished member even with a reviewed DBS', (select identity_verified::text from candidate_discover where right(id::text,2) = '0b'), 'false');
select assert_eq('opted-out stranger hidden', (select count(*)::text from candidate_discover where right(id::text,2) in ('0c','0f')), '0');
select assert_eq('blank name hidden', (select count(*)::text from candidate_discover where right(id::text,2) = '0d'), '0');
select assert_eq('closed hidden', (select count(*)::text from candidate_discover where right(id::text,2) = '0e'), '0');
select assert_eq('already-connected member stays visible after opting out', (select connection_status from candidate_discover where right(id::text,2) = '11'), 'accepted');

select assert_eq('About hidden while unfinished', (select coalesce(about, 'NULL') from candidate_peer_profile where right(id::text,2) = '0b'), 'NULL');
select assert_eq('About shown once published', (select about from candidate_peer_profile where right(id::text,2) = '0a'), 'About Pat');
select assert_eq('profile page hides opted-out stranger', (select count(*)::text from candidate_peer_profile where right(id::text,2) = '0c'), '0');

select assert_eq('helper: unfinished discoverable', candidate_peer_discoverable('00000000-0000-0000-0000-00000000000b')::text, 'true');
select assert_eq('helper: opt-out', candidate_peer_discoverable('00000000-0000-0000-0000-00000000000c')::text, 'false');
select assert_eq('helper: blank name', candidate_peer_discoverable('00000000-0000-0000-0000-00000000000d')::text, 'false');
select assert_eq('helper: closed', candidate_peer_discoverable('00000000-0000-0000-0000-00000000000e')::text, 'false');
select assert_eq('helper: unknown id', candidate_peer_discoverable('00000000-0000-0000-0000-0000000000ff')::text, 'false');

select assert_eq('visible: unfinished discoverable', candidate_peer_visible('00000000-0000-0000-0000-00000000000b')::text, 'true');
select assert_eq('visible: opted-out but already connected', candidate_peer_visible('00000000-0000-0000-0000-000000000011')::text, 'true');
select assert_eq('visible: opted-out stranger', candidate_peer_visible('00000000-0000-0000-0000-00000000000c')::text, 'false');
select assert_eq('visible: closed', candidate_peer_visible('00000000-0000-0000-0000-00000000000e')::text, 'false');
select assert_eq('visible: blank name', candidate_peer_visible('00000000-0000-0000-0000-00000000000d')::text, 'false');
select assert_eq('discoverable stays strict for a connected opt-out (no new requests)', candidate_peer_discoverable('00000000-0000-0000-0000-000000000011')::text, 'false');

-- connection requests (RLS policy)
insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-00000000000b');
select assert_eq('can request an unfinished, discoverable member', (select count(*)::text from connections where addressee_id = '00000000-0000-0000-0000-00000000000b'), '1');
do $$ begin
  insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-00000000000c');
  raise exception 'FAIL request to opted-out member allowed';
exception when insufficient_privilege then raise notice 'ok request to opted-out member refused'; end $$;
do $$ begin
  insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-00000000000e');
  raise exception 'FAIL request to closed account allowed';
exception when insufficient_privilege then raise notice 'ok request to closed account refused'; end $$;
do $$ begin
  insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
  raise exception 'FAIL request on behalf of someone else allowed';
exception when insufficient_privilege then raise notice 'ok cannot request as someone else'; end $$;

-- employers never see the Network
set test.role = 'employer';
select assert_eq('employer calling helper learns nothing: discoverable', candidate_peer_discoverable('00000000-0000-0000-0000-00000000000b')::text, 'false');
select assert_eq('employer calling helper learns nothing: visible', candidate_peer_visible('00000000-0000-0000-0000-00000000000b')::text, 'false');
select assert_eq('employer sees no members in Discover', (select count(*)::text from candidate_discover), '0');
select assert_eq('employer sees no member profiles', (select count(*)::text from candidate_peer_profile), '0');
do $$ begin
  insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-00000000000a');
  raise exception 'FAIL employer could send a connection request';
exception when insufficient_privilege then raise notice 'ok employer cannot send connection requests'; end $$;
select 'ALL PASSED' as result;
