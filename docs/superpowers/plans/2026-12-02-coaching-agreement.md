# Career Coaching Service Agreement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Signed-in customers agree to the Career Coaching services and refund terms, consent again at the point of payment (Stripe checkbox or emailed confirmation for bank transfer), and receive a final agreement document once paid and consented.

**Architecture:** One new Hono module `src/coaching.ts` mounted at `/coaching` (customer + Stripe webhook + consent endpoints), admin actions added to `src/admin.ts`. All DB access is SECURITY DEFINER RPCs (migration `0069`), matching the repo's no-service-key pattern: customer RPCs use `auth.uid()`, admin RPCs start with `is_app_admin()`, machine callers (Stripe webhook, reminder cron) use the `app_secrets` `news_ingest_secret` / `NEWS_INGEST_SECRET` pattern from `live-in-alerts.ts`. Terms text is versioned in `src/coaching-terms.ts`.

**Tech Stack:** Cloudflare Workers, Hono, Supabase (Postgres RPC), Sender.net via `sendTransactionalEmail`, vitest, Web Crypto (Stripe signature).

**Spec:** `docs/superpowers/specs/2026-12-02-coaching-agreement-design.md`

## Global Constraints

- Emails come only from `hello@icareltd.com` via `sendTransactionalEmail` (`src/email.ts`); never `info@` as sender. `info@icareltd.com` may be a recipient only.
- Services Schedule copied verbatim from `src/career-coaching.html` (price £499, instalments subject to approval, "Not a recruitment service" disclaimer). No new promises.
- Agreement must say coaching is separate from job-finding and promises no job, interview, salary or sponsorship.
- Refund wording follows the Consumer Contracts Regulations structure: customer asks service to start now AND acknowledges losing cancellation/refund once delivered or resources committed. Not a blanket exclusion.
- Service starts only when `paid_at` AND `consent_at` are both set.
- Firewall (HANDOVER §1.1/§1.2): no code outside `src/coaching*.ts`, `src/emails/coaching-*.ts`, and `/admin` may read `coaching_enrolments`. Coaching never affects ranking, visibility, invites or badges.
- Migration `0069` is create-only (no drops/deletes), RLS on, no client policies, mirrored into `supabase/migrations/`.
- New Worker secret: `STRIPE_WEBHOOK_SECRET` (never in `wrangler.jsonc`).
- Update `PROGRESS.md` (and `HANDOVER.md` §4 file map + §1.1 note) before finishing.

## Review Focus

- Stripe webhook replayed (same session id twice): second call is a no-op, one email only.
- Webhook with bad/missing signature or stale timestamp: 400, nothing written.
- Payment with unknown `client_reference_id` (never enrolled): stored as orphan, founder emailed, webhook still 200.
- Stripe amount ≠ 49900 pence: recorded but flagged `amount_mismatch`, no final document sent.
- Manual trigger for an account already paid or never registered: rejected, no email. Customer opens the agree-and-start link signed in as a different account: refused, nothing recorded.
- Admin marks the same enrolment paid twice: second call rejected, no second email.
- Consent token used twice or guessed wrong: second use shows "already confirmed", wrong token 404 with no hint.
- Customer re-enrols after terms bump to v2: new row for v2; v1 row untouched.
- Email send fails: DB state stays correct (paid/consented recorded), failure logged, reminder cron retries awaiting-consent mails only.

---

### Task 1: Versioned terms and services schedule

**Files:**
- Create: `src/coaching-terms.ts`
- Test: `tests/coaching/terms.test.ts`

**Interfaces:**
- Produces: `export const COACHING_TERMS_VERSION = "v1"`; `export const COACHING_PRICE_PENCE = 49900`; `export const COACHING_TERMS: { version: string; services: string[]; notIncluded: string[]; refundTerms: string[]; startConsentText: string }`; `export function renderTermsHtml(): string`.

- [ ] **Step 1: Write failing tests** in `tests/coaching/terms.test.ts`: `exports v1 and 49900`; `services include every <li> and .corner heading from career-coaching.html` (read the HTML file with `node:fs`, assert each of "Interview coaching before every real interview", "UK opportunities bulletin", "30 days of chat support after you start", "300 minutes of one-to-one interview prep" appears in `COACHING_TERMS.services`); `states no job guarantee` (`renderTermsHtml()` contains "does not guarantee" and "job, an interview, a salary or sponsorship"); `startConsentText` contains "start now" and "cannot cancel or get a refund".
- [ ] **Step 2:** Run `npx vitest run tests/coaching/terms.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `src/coaching-terms.ts`. Copy services strings from `src/career-coaching.html` (include list items, the corner cards, "Plus the extras"); `refundTerms` expresses start-now request + loss of cancellation once delivered or resources committed + coaching separate from recruitment. `startConsentText` is exactly: "I agree to the Career Coaching Agreement and ask for the service to start now. I understand I cannot cancel or get a refund once it has been delivered or resources have been committed to it." `renderTermsHtml()` escapes nothing dynamic (static strings only).
- [ ] **Step 4:** Rerun tests. Expected: PASS.
- [ ] **Step 5:** `git add src/coaching-terms.ts tests/coaching && git commit -m "feat(coaching): versioned terms and services schedule"`

### Task 2: Database migration `0069`

**Files:**
- Create: `supabase/migrations/20261202100000_0069_coaching_enrolments.sql`
- Test: `tests/coaching/migration.test.ts` (static checks on the SQL text)

**Interfaces:**
- Produces tables `coaching_enrolments(id uuid pk, account_id uuid not null references accounts(id), terms_version text, reference text unique, accepted_at, accepted_ip text, accepted_ua text, status text check in ('enrolled','paid'), payment_method text check in ('bank_transfer','stripe','other'), payment_ref text, stripe_session_id text unique, amount_pennies int, paid_at, consent_at, consent_ip text, consent_source text check in ('stripe_checkbox','email_confirmation'), consent_token text unique, final_sent_at, reminder_sent_at, amount_mismatch bool default false, unique(account_id, terms_version))` and `coaching_orphan_payments(id, stripe_session_id unique, client_reference_id, email, amount_pennies, created_at)`.
- Produces RPCs (all `security definer`, `set search_path = public`):
  - `coaching_enroll(p_terms_version text, p_ip text, p_ua text) returns coaching_enrolments` — auth.uid() required (raise 42501), idempotent on (account, version), generates `reference` `ICC-` + 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, and a random `consent_token`.
  - `coaching_my_enrolments() returns setof coaching_enrolments` (own rows, token column excluded via view columns or nulled).
  - `admin_coaching_list(p_q text) returns table(...)` and `admin_coaching_mark_paid(p_id uuid, p_amount int, p_paid_on date, p_method text, p_ref text) returns table(account_email text, consent_token text, already_consented boolean, ok boolean)` — both start with `is_app_admin()` check (42501 'forbidden'); mark_paid refuses when already `paid`.
  - `coaching_stripe_paid(p_secret text, p_session_id text, p_client_ref text, p_email text, p_amount int, p_terms_accepted boolean) returns table(outcome text, account_email text, consent_token text, enrolment_id uuid)` — checks `app_secrets` `news_ingest_secret`; outcome in `paid_consented | paid_awaiting_consent | duplicate | orphan | amount_mismatch`.
  - `coaching_consent_lookup(p_token text)` and `coaching_confirm_consent(p_token text, p_ip text) returns table(outcome text, enrolment_id uuid)` — public (token is the credential); outcome `confirmed | already | not_paid | not_found`; confirm only when `paid_at` set.
  - `admin_coaching_manual_trigger(p_account_id uuid, p_amount int, p_paid_on date, p_method text, p_ref text, p_note text) returns table(enrolment_id uuid, consent_token text, account_email text, account_name text)` — admin-only; creates (or reuses an unpaid) enrolment for the current terms version with `accepted_at` NULL, `status='paid'`, `created_by_admin`, `admin_note`; rejects if that account+version is already paid. `accepted_at`/`accepted_ip` are therefore nullable.
  - `coaching_claim_reminders(p_secret text)` returns paid-not-consented rows older than 3 days with `reminder_sent_at is null`, stamping `reminder_sent_at`; `coaching_claim_final(p_secret text)` returns rows with paid+consent and `final_sent_at is null`, stamping it.

- [ ] **Step 1:** Write `migration.test.ts` asserting the file text: contains `enable row level security` for both tables, no `drop `/`delete from`, every function has `security definer` and `set search_path = public`, admin functions contain `is_app_admin()`, secret functions contain `app_secrets` and `news_ingest_secret`, no `create policy` on the tables.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** Write the migration per the interfaces above, following `0067_admin_portal.sql` style.
- [ ] **Step 4:** Run tests; expect PASS. Then verify behaviour on a scratch local Postgres (as earlier sessions did): enrol idempotent, mark_paid twice rejected, secret mismatch rejected, confirm before paid returns `not_paid`. Record results in `PROGRESS.md`.
- [ ] **Step 5:** Commit. **Do not apply to the live project** until the founder says so (apply later via `apply_migration`).

### Task 3: Document renderer and emails

**Files:**
- Create: `src/coaching-document.ts`, `src/emails/coaching-agreement.ts`, `src/emails/coaching-confirm-request.ts`, `src/emails/coaching-final.ts`
- Test: `tests/coaching/emails.test.ts`

**Interfaces:**
- Consumes: `COACHING_TERMS`, `renderTermsHtml` (Task 1).
- Produces: `renderAgreementDocument(d: AgreementData): string` where `AgreementData = { name: string; email: string; reference: string; termsVersion: string; acceptedAt: string; acceptedIp: string; paidAt?: string; amountPennies?: number; paymentMethod?: string; paymentRef?: string; consentAt?: string; consentSource?: "stripe_checkbox" | "email_confirmation" }` (all dynamic values HTML-escaped; unset payment/consent render "pending"); `coachingAgreementEmail(d, siteUrl): {subject, html}` (includes reference "use as your payment reference", no bank details); `coachingConfirmRequestEmail(d, confirmUrl): {subject, html}`; `coachingFinalEmail(d): {subject, html}`; `coachingAgreeAndStartEmail(d, confirmUrl): {subject, html}` (for paid-outside customers: asks them to sign in, agree to the services schedule and confirm start).

- [ ] **Step 1:** Tests: document escapes `<script>` in `name`; shows "pending" when payment/consent unset; final email includes amount "£499.00", consent source and reference; agreement email contains reference and does NOT contain "sort code" / "account number"; confirm email contains the exact `startConsentText` and the URL.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement with a shared `esc()` helper and a small `penceToGbp(n: number): string`.
- [ ] **Step 4:** Run; expect PASS.
- [ ] **Step 5:** Commit.

### Task 4: Customer API, consent, Stripe webhook

**Files:**
- Create: `src/coaching.ts`, `src/stripe-signature.ts`
- Modify: `src/index.ts` (import + `app.route("/coaching", coachingApi)`, add `STRIPE_WEBHOOK_SECRET?: string` to Bindings)
- Test: `tests/coaching/api.test.ts`, `tests/coaching/stripe-signature.test.ts`

**Interfaces:**
- Consumes: Task 2 RPCs; Task 3 emails; `sendTransactionalEmail`; `requireAuth`.
- Produces: `verifyStripeSignature(rawBody: string, header: string | undefined, secret: string, nowSec?: number, toleranceSec?: number): Promise<boolean>` (Stripe `t=,v1=` HMAC-SHA256, default tolerance 300s); routes:
  - `POST /coaching/enrol` (`requireAuth`) body `{ accept: true }` → `coaching_enroll`; 400 unless `accept === true`; sends agreement email only on first creation; returns `{ enrolment: {reference, status, accepted_at, terms_version}, pay: { stripe_url, reference } }` where `stripe_url` is the Payment Link with `client_reference_id=<id>` and `prefilled_email`.
  - `GET /coaching/me` (`requireAuth`) → own enrolments (no consent_token).
  - `GET /coaching/consent/:token` → `{state}`; `POST /coaching/consent/:token` → `coaching_confirm_consent`, then sends final document if paid+consented.
  - `POST /coaching/stripe-webhook` raw body; on `checkout.session.completed` call `coaching_stripe_paid` with `p_terms_accepted = session.consent?.terms_of_service === "accepted"`; branch on `outcome` to send final email (`paid_consented`), confirm-request email (`paid_awaiting_consent`), founder alert to `info@icareltd.com` (`orphan`, `amount_mismatch`); always 200 for valid signatures; 400 invalid.

- [ ] **Step 1:** Write signature tests (valid, tampered body, wrong secret, stale timestamp, missing header) and API tests with the mock-db style of `tests/admin/admin-routes.test.ts` covering each Review Focus line that touches these routes: replay → one email; bad signature → 400 and zero RPC calls; orphan → founder alert; mismatch → no final doc; confirm twice → `already`; unknown token → 404; enrol without `accept` → 400; unauthenticated enrol → 401.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement `verifyStripeSignature` with `crypto.subtle` HMAC and constant-time compare; implement routes. Email failures are logged, never thrown.
- [ ] **Step 4:** Run `npx vitest run tests/coaching` and `npm run typecheck`; expect PASS.
- [ ] **Step 5:** Commit.

### Task 5: Admin — mark paid and consent status

**Files:**
- Modify: `src/admin.ts`, `src/admin.html`
- Test: `tests/admin/admin-coaching.test.ts`

**Interfaces:**
- Consumes: `admin_coaching_list`, `admin_coaching_mark_paid` (Task 2), `coachingConfirmRequestEmail`/`coachingFinalEmail` (Task 3).
- Produces: `POST /admin/api/coaching/manual-trigger` body `{ account_id: uuid, amount_pennies: int>0, paid_on: YYYY-MM-DD, method: "bank_transfer"|"cash"|"paypal"|"other", ref?: string, note?: string }` → creates the paid-not-agreed record and emails `coachingAgreeAndStartEmail` (Task 3) with a link to `/career-coaching/confirm/:token`; `phase` gains `paid_outside_awaiting_agreement`. `GET /admin/api/coaching?q=` → `{ enrolments }` (each with derived `phase`: `enrolled | paid_awaiting_consent | active`); `POST /admin/api/coaching/:id/mark-paid` body `{ amount_pennies: int>0, paid_on: YYYY-MM-DD, method: "bank_transfer"|"other", ref?: string }` → on success emails confirm request (or final document if already consented).

- [ ] **Step 1:** Tests: manual-trigger rejects non-admin (403), unknown account (404), invalid amount/date/method (400), already-paid account+version (409, no email); success creates one record and sends exactly one agree-and-start email; consent page flow for such a record requires the signed-in account to match `account_id` and records BOTH `accepted_at` and `consent_at` only when both boxes are ticked (`POST /coaching/consent/:token` body `{ accept: true, start_now: true }` for these records), sending the final document afterwards. Non-admin 403 on both original routes; bad id 404; invalid amount/date/method 400; second mark-paid → 409 and no email; success sends exactly one confirm-request email.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Implement routes (mirror `access/:id/decide` style) and an "Coaching" tab in `admin.html` showing reference, name, status, phase badge ("paid, awaiting consent" highlighted) and a Mark paid form.
- [ ] **Step 4:** Run `npx vitest run`; expect PASS.
- [ ] **Step 5:** Commit.

### Task 6: Customer pages and CTA rewiring

**Files:**
- Create: `src/coaching-enrol.html`, `src/coaching-consent.html`, `src/coaching-agreement.html`
- Modify: `src/index.ts` (routes `/career-coaching/enrol`, `/career-coaching/confirm/:token`, `/career-coaching/agreement`; import `.html` as text), `src/career-coaching.html` (the four Stripe CTAs → `/career-coaching/enrol`)
- Test: `tests/coaching/pages.test.ts`

**Interfaces:**
- Consumes: Task 4 routes. `coaching-enrol.html`: if no session → redirect to `/sign-in?next=/career-coaching/enrol` (reuse `src/auth-client.js` copy-paste convention, including `icareIsSessionExpired`); signed in → shows services schedule (from `renderTermsHtml` embedded at build is NOT possible, so the page fetches `GET /coaching/terms`, a public JSON endpoint added in Task 4 returning `COACHING_TERMS`), tick-box, then on agree shows reference, "Pay by bank transfer — use this reference" and "Pay by card" button; returning enrolled users see status, reference and pay options immediately (covers paying weeks later).
- `coaching-consent.html` shows `startConsentText` and a Confirm button (for admin-triggered records it first requires sign-in as the matching account and shows the services schedule with two required tick-boxes: agree to services, start now); `coaching-agreement.html` is a print-friendly view of the final document for a signed-in owner.

- [ ] **Step 1:** Tests read the HTML files: no remaining `buy.stripe.com` href in `career-coaching.html`; enrol page contains the exact `startConsentText`-free acceptance text from terms and a `GET /coaching/me` call; consent page contains the confirm text; none of the pages contain hard-coded bank details.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Build pages in the Genesys navy/gold style of `career-coaching.html`; add `GET /coaching/terms` to Task 4's router; mount page routes. Verify at 375px and 1280px with the pre-installed Playwright.
- [ ] **Step 4:** Run `npx vitest run` and `npm run typecheck`; expect PASS.
- [ ] **Step 5:** Commit.

### Task 7: Reminder and final-document sweep, docs

**Files:**
- Create: `src/coaching-sweep.ts`
- Modify: the existing 2-hourly cron entry in `src/index.ts` (call the sweep next to `flushLiveIn`), `HANDOVER.md`, `PROGRESS.md`
- Test: `tests/coaching/sweep.test.ts`

**Interfaces:**
- Produces: `flushCoaching(env: Bindings, secret: string, siteUrl: string): Promise<{ reminders: number; finals: number }>` — calls `coaching_claim_reminders` (re-sends confirm request, "reminder" subject) and `coaching_claim_final` (sends any final document missed because an earlier send failed).

- [ ] **Step 1:** Tests: sweep sends one reminder per claimed row and none when RPC returns empty; wrong secret → zero sends; email failure does not throw.
- [ ] **Step 2:** Run; expect FAIL. **Step 3:** Implement. **Step 4:** Run full `npx vitest run` + `npm run typecheck`; PASS.
- [ ] **Step 5:** Update `HANDOVER.md` (§4 file map entries, §1.1 scoped note on coaching, manual-steps list) and `PROGRESS.md`; commit.

## Manual steps for the founder (not code)
1. Say when to apply migration `0069` to the live Supabase project.
2. `wrangler secret put STRIPE_WEBHOOK_SECRET`; add endpoint `https://icareltd.com/coaching/stripe-webhook` for `checkout.session.completed` in Stripe.
3. Edit the Stripe Payment Link: require terms checkbox with the exact `startConsentText`, terms URL `/career-coaching/enrol`.
4. Solicitor review of `COACHING_TERMS` v1 and the §1.1 account decision before launch.
