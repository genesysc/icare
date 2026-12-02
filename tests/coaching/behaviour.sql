-- Scratch-Postgres behaviour check for migration 0069 (run manually; see
-- PROGRESS.md). Stubs only what the migration depends on, then asserts.
--   psql -v ON_ERROR_STOP=1 -f tests/coaching/behaviour.sql
create role anon; create role authenticated;
create extension if not exists citext;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table accounts (id uuid primary key, full_name text not null, email citext not null unique);
create table app_secrets (key text primary key, value text);
insert into app_secrets values ('news_ingest_secret', 'S3CRET');
create function is_app_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin', true), '') = 'on' $$;
insert into accounts values ('00000000-0000-0000-0000-00000000000a','Ada Admin','ada@x.test'),
  ('00000000-0000-0000-0000-0000000000c1','Cy Customer','cy@x.test'),
  ('00000000-0000-0000-0000-0000000000c2','Di Other','di@x.test');
\i supabase/migrations/20261202100000_0069_coaching_enrolments.sql

create function assert_eq(label text, got text, want text) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got % want %', label, got, want; end if; raise notice 'ok %', label; end $$;

set test.uid = '00000000-0000-0000-0000-0000000000c1';
select assert_eq('enroll creates', (coaching_enroll('v1','1.1.1.1','ua')).outcome, 'created');
select assert_eq('enroll idempotent', (coaching_enroll('v1','1.1.1.1','ua')).outcome, 'existing');
select assert_eq('reference format', (select (reference ~ '^ICC-[A-HJ-NP-Z2-9]{6}$')::text from coaching_enrolments), 'true');
select assert_eq('v2 is a new row', (coaching_enroll('v2','1.1.1.1','ua')).outcome, 'created');
select assert_eq('my_enrolments hides token', (select count(*) filter (where consent_token is not null)::text from coaching_my_enrolments()), '0');
select assert_eq('consent before paid -> not_paid', (coaching_confirm_consent((select consent_token from coaching_enrolments where terms_version='v1'),'ip',null,true)).outcome, 'not_paid');

-- admin mark paid (bank transfer), then consent by emailed token (anon)
set test.admin = 'on';
select assert_eq('mark_paid', (admin_coaching_mark_paid((select id from coaching_enrolments where terms_version='v1'), 49900, date '2026-12-01', 'bank_transfer', 'REF1')).outcome, 'paid');
select assert_eq('mark_paid twice rejected', (admin_coaching_mark_paid((select id from coaching_enrolments where terms_version='v1'), 49900, date '2026-12-01', 'bank_transfer', 'REF1')).outcome, 'already_paid');
select assert_eq('phase awaiting consent', (select phase from admin_coaching_list('cy') where terms_version='v1'), 'paid_awaiting_consent');
set test.admin = 'off'; set test.uid = '';
select assert_eq('start box required', (coaching_confirm_consent((select consent_token from coaching_enrolments where terms_version='v1'),'ip',null,false)).outcome, 'incomplete');
select assert_eq('confirm via token', (coaching_confirm_consent((select consent_token from coaching_enrolments where terms_version='v1'),'ip',null,true)).outcome, 'confirmed');
select assert_eq('confirm twice', (coaching_confirm_consent((select consent_token from coaching_enrolments where terms_version='v1'),'ip',null,true)).outcome, 'already');
select assert_eq('bad token', (coaching_confirm_consent('nope','ip',true,true)).outcome, 'not_found');

-- final doc claimed once; wrong secret rejected
select assert_eq('claim_final_for once', (select count(*)::text from coaching_claim_final_for('S3CRET', (select id from coaching_enrolments where terms_version='v1'))), '1');
select assert_eq('claim_final_for twice', (select count(*)::text from coaching_claim_final_for('S3CRET', (select id from coaching_enrolments where terms_version='v1'))), '0');
do $$ begin perform coaching_claim_final('WRONG'); raise exception 'FAIL wrong secret accepted'; exception when insufficient_privilege then raise notice 'ok wrong secret rejected'; end $$;

-- non-admin cannot use admin functions
do $$ begin perform admin_coaching_list(null); raise exception 'FAIL non-admin allowed'; exception when insufficient_privilege then raise notice 'ok non-admin rejected'; end $$;

-- Stripe: consented, replay, orphan, mismatch, already-paid enrolment
set test.uid = '00000000-0000-0000-0000-0000000000c1';
select coaching_enroll('v3','ip','ua');
set test.uid = '';
select assert_eq('stripe paid_consented', (coaching_stripe_paid('S3CRET','cs_1',(select id::text from coaching_enrolments where terms_version='v3'),'cy@x.test',49900,true)).outcome, 'paid_consented');
select assert_eq('stripe replay duplicate', (coaching_stripe_paid('S3CRET','cs_1',(select id::text from coaching_enrolments where terms_version='v3'),'cy@x.test',49900,true)).outcome, 'duplicate');
select assert_eq('stripe orphan', (coaching_stripe_paid('S3CRET','cs_2','not-a-uuid','who@x.test',49900,true)).outcome, 'orphan');
select assert_eq('orphan stored', (select count(*)::text from coaching_orphan_payments), '1');
select assert_eq('paid again -> orphan', (coaching_stripe_paid('S3CRET','cs_3',(select id::text from coaching_enrolments where terms_version='v3'),'cy@x.test',49900,true)).outcome, 'orphan');
set test.uid = '00000000-0000-0000-0000-0000000000c2';
select coaching_enroll('v1','ip','ua');
set test.uid = '';
select assert_eq('stripe no checkbox -> awaiting', (coaching_stripe_paid('S3CRET','cs_4',(select id::text from coaching_enrolments where account_id='00000000-0000-0000-0000-0000000000c2'),'di@x.test',49900,false)).outcome, 'paid_awaiting_consent');
set test.uid = '00000000-0000-0000-0000-0000000000c1';
select coaching_enroll('v4','ip','ua');
set test.uid = '';
select assert_eq('stripe wrong amount', (coaching_stripe_paid('S3CRET','cs_5',(select id::text from coaching_enrolments where terms_version='v4'),'cy@x.test',100,true)).outcome, 'amount_mismatch');
select assert_eq('mismatch not claimable', (select count(*)::text from coaching_claim_final('S3CRET') where enrolment_id = (select id from coaching_enrolments where terms_version='v4')), '0');

-- mismatch review: not "active", admin can resolve, then the final document is claimable
set test.admin = 'on';
select assert_eq('mismatch phase', (select phase from admin_coaching_list(null) where terms_version='v4'), 'mismatch_review');
select assert_eq('resolve ok', (admin_coaching_resolve_mismatch((select id from coaching_enrolments where terms_version='v4'))).outcome, 'resolved');
select assert_eq('resolve hides token', (select (consent_token is null)::text from admin_coaching_resolve_mismatch((select id from coaching_enrolments where terms_version='v4'))), 'true');
select assert_eq('resolve again -> no_mismatch', (admin_coaching_resolve_mismatch((select id from coaching_enrolments where terms_version='v4'))).outcome, 'no_mismatch');
select assert_eq('phase now active', (select phase from admin_coaching_list(null) where terms_version='v4'), 'active');
set test.admin = 'off';
do $$ begin perform admin_coaching_resolve_mismatch((select id from coaching_enrolments limit 1)); raise exception 'FAIL non-admin resolve allowed'; exception when insufficient_privilege then raise notice 'ok non-admin resolve rejected'; end $$;
select assert_eq('resolved row claimable', (select count(*)::text from coaching_claim_final('S3CRET') where enrolment_id = (select id from coaching_enrolments where terms_version='v4')), '1');
-- token only via the secret-gated function
select assert_eq('token_for with secret', (select (coaching_token_for('S3CRET', (select id from coaching_enrolments where terms_version='v4')) is not null)::text), 'true');
do $$ begin perform coaching_token_for('WRONG', (select id from coaching_enrolments limit 1)); raise exception 'FAIL token_for wrong secret'; exception when insufficient_privilege then raise notice 'ok token_for wrong secret rejected'; end $$;

-- admin manual trigger: needs same-account sign-in + both boxes
set test.admin = 'on'; set test.uid = '00000000-0000-0000-0000-00000000000a';
select assert_eq('trigger no account', (admin_coaching_manual_trigger('00000000-0000-0000-0000-0000000000ff','v1',49900,date '2026-12-02','cash',null,null)).outcome, 'no_account');
create temp table trig as select * from admin_coaching_manual_trigger('00000000-0000-0000-0000-00000000000a','v1',49900,date '2026-12-02','cash','R','paid cash');
select assert_eq('trigger ok', (select outcome from trig), 'triggered');
select assert_eq('admin trigger result hides token', (select (consent_token is null)::text from trig), 'true');
select assert_eq('mark_paid result hides token', (select (consent_token is null)::text from (select * from admin_coaching_mark_paid((select id from coaching_enrolments where terms_version='v2'), 49900, date '2026-12-01', 'bank_transfer', 'R2')) t), 'true');
select assert_eq('trigger again rejected', (admin_coaching_manual_trigger('00000000-0000-0000-0000-00000000000a','v1',49900,date '2026-12-02','cash','R','x')).outcome, 'already_paid');
select assert_eq('phase outside', (select phase from admin_coaching_list('ada')), 'paid_outside_awaiting_agreement');
set test.admin = 'off';
set test.uid = '00000000-0000-0000-0000-0000000000c2';
select assert_eq('wrong account refused', (coaching_confirm_consent((select consent_token from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'),'ip',true,true)).outcome, 'wrong_account');
set test.uid = '';
select assert_eq('anonymous refused', (coaching_confirm_consent((select consent_token from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'),'ip',true,true)).outcome, 'wrong_account');
set test.uid = '00000000-0000-0000-0000-00000000000a';
select assert_eq('needs both boxes', (coaching_confirm_consent((select consent_token from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'),'ip',true,false)).outcome, 'incomplete');
select assert_eq('accepted_at still null', (select (accepted_at is null)::text from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'), 'true');
select assert_eq('both boxes confirm', (coaching_confirm_consent((select consent_token from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'),'ip',true,true)).outcome, 'confirmed');
select assert_eq('acceptance recorded', (select (accepted_at is not null)::text from coaching_enrolments where account_id='00000000-0000-0000-0000-00000000000a'), 'true');

-- reminders: only paid, unconsented, older than 3 days, once
set test.uid = '';
update coaching_enrolments set paid_at = now() - interval '4 days' where account_id='00000000-0000-0000-0000-0000000000c2';
select assert_eq('reminder claimed', (select count(*)::text from coaching_claim_reminders('S3CRET')), '1');
select assert_eq('reminder once', (select count(*)::text from coaching_claim_reminders('S3CRET')), '0');
select 'ALL PASSED' as result;
