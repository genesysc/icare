# Career Coaching Service Agreement — design

Status: DRAFT for founder approval. Nothing built yet.

## Intent and why
People buy Career Coaching (£499) from `/career-coaching`. The founder wants a
signed record, per customer, that iCare (Genesys Consultancy Ltd) and the
customer agreed (a) exactly which services are provided and (b) that no refund
is given once resources have been committed. Purpose: protect against disputes
about scope ("you didn't offer X") and "I received nothing" refund claims.
Customers often sign up days, weeks or months before they pay.

## Goals
- Capture a customer's agreement to the services and refund terms at sign-up.
- Make payment impossible without a second, explicit, recorded consent at the
  moment of purchase (so paying = agreeing).
- After payment, generate and email one final document: the agreement, the
  consent, the payment date and amount, and the terms version.
- Keep a durable, queryable record (terms version, timestamps, IP, Stripe ids).

## Non-goals
- No refund automation, no instalment handling, no coaching delivery tooling.
- Not a general contracts system; coaching only.
- No change to the candidate-facing iCare product or its "candidates never pay"
  rule (HANDOVER §1.1). Coaching is a separate Genesys service. FLAG: the
  founder should confirm this does not conflict with that rule's scoped note.

## Anti-goals
- A "no refunds" clause presented as absolute. UK consumers have a 14-day
  cancellation right (Consumer Contracts Regulations 2013) unless they expressly
  ask for the service to start and acknowledge losing the right once delivered;
  without that, the period can stretch to 12 months. Wording must follow that
  structure, not blanket exclusion. Solicitor review is REQUIRED before launch
  (existing legal pages are already marked unreviewed drafts).
- Promising jobs/interviews/sponsorship (page already disclaims this).

## Constraints
- Stack: Cloudflare Worker + Hono, Supabase Postgres, Sender.net email from
  `hello@icareltd.com` (never `info@`), static HTML pages text-imported.
- Today every CTA on `src/career-coaching.html` is a Stripe Payment Link
  (`buy.stripe.com/eVq5kEaIwfAZ7i22MZ73G0n`) with no sign-up and no webhook.
- No Stripe code exists in `src/`. Webhook secrets/keys are new secrets
  (`wrangler secret put`), never in `wrangler.jsonc`.
- Migrations: next is `0069`, mirrored in `supabase/migrations/`.

## Approaches considered
- A. Agree at sign-up only. Simple, but consent can be months old and isn't
  tied to purchase. Rejected.
- B. Agree at sign-up + consent at payment (CHOSEN, simplified): payment-time
  consent is Stripe's mandatory terms checkbox, not a custom confirm page.
- C. Stripe checkbox only, no sign-up. Doesn't record services scope. Rejected.
Founder picked B and asked for the simplified form.

## Design
1. **Enrol page** `/career-coaching/enrol` (new `src/coaching-enrol.html`):
   name, email, scrollable Services Schedule + refund terms, required tick-box.
   CTAs on `/career-coaching` point here instead of straight to Stripe.
2. **`POST /coaching/enrol`** (new `src/coaching.ts`): validates input, inserts
   `coaching_enrolments` row (name, email, terms_version, accepted_at, IP,
   user agent, random `pay_token`), emails the agreement (HTML in email, plus
   hosted copy) and a "Pay when you're ready" link. Idempotent per email +
   terms version (re-enrol returns a fresh link, doesn't duplicate).
3. **`GET /career-coaching/pay?t=<pay_token>`**: looks up enrolment, redirects
   to the Stripe Payment Link with `client_reference_id=<enrolment id>` and
   `prefilled_email`. Unknown token: friendly page back to enrol. Works months
   later; token does not expire (terms version is what is pinned).
4. **Stripe Payment Link settings (manual, dashboard):** require the terms
   checkbox (`consent_collection.terms_of_service = required`) with custom
   text: "I agree to the Career Coaching Agreement and ask for the service to
   start now. I understand I cannot cancel or get a refund once it has been
   delivered or resources have been committed to it." Terms URL =
   `/career-coaching/terms`.
5. **`POST /coaching/stripe-webhook`**: verifies Stripe signature
   (`STRIPE_WEBHOOK_SECRET`), handles `checkout.session.completed`, matches via
   `client_reference_id`, stores session id, amount, paid_at and the recorded
   consent flag; sets status `paid`. Idempotent on session id. If no match
   (someone paid without enrolling), records an orphan row and emails the
   founder to follow up; does not fail the webhook.
6. **Final document**: emailed to customer and `info@` (as recipient only) via
   Sender.net after payment; also viewable at a tokenised URL
   `/career-coaching/agreement?t=...` (printable to PDF from the browser).
   Contents: parties, services schedule, refund terms, enrolment acceptance
   (timestamp, terms version), payment-time consent (timestamp, Stripe session
   id), amount, paid date.
7. **Terms content**: `src/coaching-terms.ts` exports versioned text
   (`v1`), so the record always points at exactly what was agreed. Services
   Schedule is drawn from what `career-coaching.html` already lists; builder
   must copy it from there, not invent services. "Not a recruitment service"
   disclaimer carried over.
8. **Data**: migration `0069_coaching_enrolments` — table with RLS enabled and
   no client policies (service-role/Worker only); columns above plus
   `status` (`enrolled|paid`), unique(email, terms_version).

## Left to the builder
Visual styling (reuse Genesys navy/gold from `career-coaching.html`), exact
email layout, rate limiting on enrol (reuse existing patterns), tests in
`tests/` following `tests/admin/`.

## Needs founder action (not code)
- Provide `STRIPE_WEBHOOK_SECRET` and configure the webhook endpoint in Stripe.
- Edit the Payment Link to add the required terms checkbox and terms URL.
- Have a solicitor review `v1` wording; confirm the HANDOVER §1.1 point.

## Calls I made (check these)
- Pay token never expires; terms version is pinned instead.
- Final document is HTML (print-to-PDF), not a generated PDF file.
- Orphan payments are recorded and flagged, not auto-refunded.

## Revision: bank transfer is the main payment path
Founder: customers already hold iCare's bank details and pay straight into the
account, so many will never pass through a pay page or Stripe. Changes:

- **Enrolment reference**: each enrolment gets a short code (`ICC-XXXXXX`),
  shown on the enrol success page and in the agreement email: "Use this as your
  payment reference." Bank details are NOT put on the site or in emails by this
  feature (they already have them).
- **Service starts only when BOTH are true: payment received AND start-now
  consent recorded.** No resources are committed before consent.
- **Mark as paid in `/admin`** (new action, migration `0069` adds columns):
  founder picks the enrolment (search by name/email/reference), enters amount,
  date, method (`bank_transfer|stripe|other`) and bank reference. Status becomes
  `paid`. Unmatched/unknown-name transfers are handled by searching, not guessing.
- **Consent step by email** (the common case for bank transfer): marking paid
  emails the customer the agreement plus a "Confirm I want my service to start
  now" button -> tokenised page with the two-sentence consent text (start now;
  no cancellation/refund once delivered or resources committed). Click records
  timestamp, IP, terms version, then sends the final document. Reminder email
  after 3 days; `/admin` shows `paid, awaiting consent` so the founder knows not
  to start.
- **Stripe path unchanged**: Stripe's required checkbox counts as the consent;
  the webhook sets paid + consent together and sends the final document.
- **Final document** now also states payment method and reference, and the
  consent source (`stripe_checkbox` or `email_confirmation`).
- **Pay-link page** (`/career-coaching/pay`) becomes optional: only for people
  who choose card/Stripe.
- Extra columns: `reference`, `payment_method`, `payment_ref`, `amount_pennies`,
  `paid_at`, `consent_at`, `consent_ip`, `consent_source`, `consent_token`.
- Extra calls to check: reminder cadence (3 days), no automatic refund logic,
  founder marks payments by hand (no bank feed integration).

## Revision: registration on the platform required
Founder: customers must still register on the platform and agree to the
services; the services are those already laid out on `/career-coaching`;
iCare/Genesys does not sell employment and guarantees no jobs.

- **Enrolment requires an iCare account** (existing `/sign-up`, Supabase auth,
  Terms acceptance already recorded). `POST /coaching/enrol` is `requireAuth`;
  the anonymous name/email form is replaced by a signed-in "Agree to the
  Career Coaching Agreement" step. `coaching_enrolments.account_id` references
  the account; name/email come from the account, not free text.
  CTAs on `/career-coaching` -> sign-up/sign-in -> enrol step (return-to param).
- **MY CALL (founder did not choose): use the existing candidate account**, not a
  separate coaching account. Firewall rules, written into the agreement and
  enforced in code review:
  1. Registering and all job-finding features never depend on buying coaching.
  2. Buying coaching never affects ranking, visibility, invites or badges
     (HANDOVER §1.1, §1.2: no boost, ever). No code path may read
     `coaching_enrolments` outside the coaching module and `/admin`.
  3. Agreement states coaching is separate from job-finding and that no job,
     interview, salary or sponsorship is promised.
  4. Solicitor sign-off required before launch (Employment Agencies Act 1973
     s6; Conduct Regs 2003 reg. 5). If solicitor objects, fall back to a
     separate coaching-only account.
- **Services Schedule**: copied verbatim from `src/career-coaching.html`
  (included items + "Plus the extras", £499, instalments subject to approval,
  disclaimer footer). Builder must not add or rephrase promises.
- Supersedes earlier wording where the enrol page took name + email directly.

## Revision: manual trigger for payments made outside the system
Founder: admin portal should be able to trigger the agreement for customers who
paid outside our tracked flow (cash, PayPal, pre-existing customers, paid
without enrolling).
- `/admin` -> Coaching: "Record payment received outside the system" for a
  registered member: amount, date, method (`bank_transfer|cash|paypal|other`),
  reference, note. Creates a paid record with `accepted_at` NULL.
- Admin can never tick agreement or consent for the customer. Customer gets an
  email -> signs in -> must be the same account -> ticks (1) agree to services
  and refund terms, (2) start now. Only then are acceptance + consent recorded
  and the final document sent. Phase shown in admin:
  `paid_outside_awaiting_agreement`. Existing 3-day reminder applies.
- MY CALL: only existing members; non-members are sent to `/sign-up` first
  (agreement needs an account). Audit: `created_by_admin`, `admin_note`.
