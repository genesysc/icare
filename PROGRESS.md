# iCare — Progress Log

**Read `HANDOVER.md` first** — it's the curated entry point (non-negotiables,
stack, file map, what's built/not, gotchas, open questions). This file is
the detailed chronological session log: consult it for history or specifics
`HANDOVER.md` doesn't cover. Any AI assistant picking up this project — on
any device, any tool — should read both before doing anything, and update
this file before ending a session (update `HANDOVER.md` too if something
changes that a fresh agent needs up front). See `AGENTS.md` / `CLAUDE.md`
for the standing instruction.

## 2026-12-16 — Blog: December ILR set added (14 → 18 posts)

Extended the existing Workers blog per the founder's third handover zip (see HANDOVER §35). 4 new
posts (ILR HC 791, ILR retention, winter flu/waiting list, nursing support workers), post 5 rewritten,
3 one-line cross-link edits, `npm run build:blog` regenerated `src/blog-content.ts`. Verified: tsc, 25
vitest files, `wrangler deploy --dry-run`, live `wrangler dev` (all pages 200, unknown slug 404, canonical
clean under `?utm_*`, JSON-LD parses, feed 18 items, 4 hero URLs 200). Pending: founder decision on
overlapping `immigration-salary-list-closing-what-it-means`; re-check list in §35 before relying on dates.

## 2026-11-20 — Sponsor sourcing tool built (branch claude/adoring-mayer-tlvorf, unmerged)

Built per the founder's handover spec: pay parsing, sponsorship detection + care-title cap, rules
engine, name matching, Firecrawl wrapper, pipeline, upkeep, contacts, admin API + page, migration
0065 (dry-run only, not applied). 86 vitest tests. See HANDOVER §31 and docs/SPONSOR_SOURCING.md.
Stage 1 daily job sync (§27a-h) still awaiting go-ahead to merge.

## Status: Candidate track complete, merged and deployed; employer track next

PR #9, #10, #11, #12, #13, and now #14 all merged and deployed
(waitlist landing pages, candidate + employer, employer landing page
v2, and Sprints 0-5 of the candidate onboarding journey). `main` is
deployed and live, wired to the real Supabase backend — CI run #15
(https://github.com/genesysc/icare/actions/runs/32966651915) succeeded.
Branch restarted from `main` after the merge per this repo's convention
(see "Conventions" — HANDOVER.md §10).

`SPRINTS.md` was written, then its employer track revised after a scope
conversation (chat-first from day one, fixed pipeline stages, video
interviews split out as a separate initiative, iCompliance scoped but
deliberately unscheduled), then non-negotiable #4 partially overridden
per explicit founder instruction (search results now show name/current
job title/location pre-shortlist — see the dated annotation in §1 and
the "Done" entries below for both). All of that was planning; the user
then said to start building.

**Sprint 0 is now shipped** — `/privacy` and `/terms` pages, a shared
client-side auth helper, and the Magic Link email template confirmed as
still-manual (no Supabase MCP tool touches Auth email config — checked,
not assumed).

**Sprint 1 is now shipped too** — real sign-up/sign-in/verify pages,
calling the existing (unmodified) `/auth/request-code` and
`/auth/verify-code` routes, landing on new stub `/onboarding` and
`/dashboard` pages until Sprints 2 and 5 build the real thing. One real
bug found and fixed during testing (a `history.replaceState` throw that
silently broke the entire sign-up/sign-in mode toggle) — see "Done"
below for detail on both sprints.

**Sprint 2 is now shipped too** — the real onboarding wizard (basics,
skills, availability), replacing the Sprint 1 stub outright, plus two
new backend routes (`onboarding/advance`, `onboarding/complete`) whose
RLS compatibility was checked directly against the schema before writing
them. Deliberately does *not* call `complete` — the wizard spans Sprints
2–5, and `onboarding_done` only means something once all of it exists.
Exercised the actual wizard JS with headless Chromium and mocked API
responses (this sandbox still can't reach Supabase) — confirmed the
full step flow, a conditional field, and resume-from-step-3 all work
correctly, no page errors. See "Done" below for all three sprints' full
detail.

PR #12 (https://github.com/genesysc/icare/pull/12) was opened,
`mergeable_state` confirmed `clean`, squash-merged into `main`, and CI
run #13 confirmed `success`.

**Sprint 3 is now shipped too** — work history, qualifications, and
registrations, continuing the same wizard (now 6 real steps + a holding
screen, was 3 + holding). Employment history's step (4) reuses the
existing full-CRUD API with a new add/edit/delete record-card UI.
Qualifications and registrations got brand-new CRUD routes in
`src/candidates.ts` (plus a qualification evidence-upload route to R2)
and a new public `GET /qualification-types` reference route, all
RLS-checked directly against `pg_policies` before writing them. One
correction against `SPRINTS.md`'s original assumption, caught by
checking the real schema instead of trusting the doc: a new
qualification's `status` starts `none` (DB default), not `submitted` —
it only becomes `submitted` once evidence is actually uploaded, which
matches the enum's own semantics better. Two real layout bugs found and
fixed during the responsive audit (see "Done" below for detail — a
6-label overflow and a record-card action/title overlap), both caught
by rendering populated cards with headless Chromium, not by reading the
CSS. See "Done" below for full detail.

PR #13 (https://github.com/genesysc/icare/pull/13) was opened,
`mergeable_state` confirmed `clean`, squash-merged into `main`, and CI
run #14 confirmed `success`. Branch restarted from `main` per
convention.

**Sprint 4 is now shipped too** — DBS status/consent, references, and
self-expression prompts, continuing the same wizard (now 9 real steps +
a holding screen, was 6 + holding). DBS is a singleton upsert
(`dbs_records.candidate_id` is the primary key), with
`consent_given_at` stamped server-side the moment consent first flips
true — never client-supplied. References reuse the same record-card
CRUD pattern as Sprint 3. Prompts are a new per-`(candidate_id,
prompt_id)` upsert/delete against the 6 real prompts already seeded in
the DB. All RLS-checked directly against `pg_policies` before writing
routes. **Also redesigned the step progress indicator**: the per-step
label row (already patched once in Sprint 3 for 6 labels) wouldn't have
scaled to 9, so it's replaced with a single dynamic "Step X of 9 ·
Label" line above the dots — removes a whole recurring class of
overflow bugs rather than patching it a third time.

**Sprint 5 is now shipped too — the candidate track is complete.** The
wizard's final two steps (photo, review & publish, now 11 real steps
total) plus a real candidate dashboard replacing the Sprint 1 stub.
Reading `publish_my_profile()`'s and `can_publish()`'s actual SQL
before building against them (not just `SPRINTS.md`'s one-line
description) surfaced two things worth knowing: publishing itself sets
`onboarding_done = true` — the dedicated `onboarding/complete` route
from Sprint 2 stays permanently unused by design, publish *is* the
completion signal — and publishing is gated on 4 specific conditions
(profession, employment history, postcode, right-to-work), returning
`published: false` rather than an error if unmet. The review step
mirrors those exact conditions client-side for an honest "still
needed" checklist, and computes a live completeness percentage using
the same 8-factor weights as the DB's `profile_completeness()`
function (read first, not guessed). A new `GET /candidates/me/photo`
route had to be added — there was no way to get an uploaded photo's
bytes back at all before this, for either the wizard's preview or the
dashboard. The dashboard is view-only for individual fields by design:
"Edit" buttons route back into the wizard (now supporting a `?step=N`
override to jump to an already-completed step) rather than duplicating
every edit form a second time. Badges are read-only (`GET
/candidates/me/badges`, joins the `badges` reference table) and
rendered with a genuinely distinct visual treatment per grade — solid
fill for `verified`/`evidenced`, outline for `derived`/`declared`,
different colors each — per non-negotiable #2. Account closure is a
new route wrapping the existing `close_my_account()` RPC, behind a
two-step in-page confirm rather than a native `confirm()` dialog. See
"Done" below for full detail.

PR #14 (https://github.com/genesysc/icare/pull/14) was opened,
`mergeable_state` confirmed `clean`, squash-merged into `main`, and CI
run #15 confirmed `success`. Branch restarted from `main` per
convention. **The candidate track is done.** Next: Sprint 6 starts the
employer track.

Custom-domain/Sender.net work remains explicitly parked per the user's
earlier request ("will buy the domain in a few days time") — don't
restart it unless the user brings it back up. One exception carved out
in `SPRINTS.md` Sprint 0: the Supabase Magic Link email template fix
doesn't need the domain and is worth doing regardless.

## ⚠️ Non-negotiables (from HANDOVER.md, "care·register" — uploaded 2026-08-25)

The product's actual name/internal codename is **care·register** (same
Supabase project we've been calling `care-register`). This doc is the real
engineering source of truth referenced earlier as "HANDOVER.md" — the user
found it via a shared Claude conversation link I couldn't fetch, then
uploaded it directly along with several Next.js reference files. **Read
this section before touching auth, badges, DBS, search, or pricing.**
These are compliance-driven, not ordinary product preferences — treat them
like `AGENTS.md`-level instructions, not suggestions:

1. **Candidates are never charged, for anything.** Employment Agencies Act
   1973 s6(1) (no fee for finding work, directly or indirectly) + 2003
   Conduct Regulations reg. 5 (can't condition work-finding on buying other
   services) + DHSC Code of Practice (stricter still for international
   health/social care recruitment). No premium profile, no featured
   listing, **no profile boost**, no paid CV review. This **settles** the
   "optional boost, pending legal review" note from `LANDING_PAGE_COPY.md`
   — it's not pending, it's prohibited. Already fixed: removed "optional
   boosts available" copy from the landing page.
2. **Badge grades are earned, never bought, never mis-graded.** Four fixed
   grades on `badges.grade` (confirmed matches the real enum): `verified`
   (checked against a public register/identity provider, awarded by
   system), `evidenced` (document uploaded, human-reviewed), `derived`
   (computed from platform data), `declared` (candidate said so,
   unchecked). UI must keep these visually distinct — a declared badge must
   never look like a verified one. No client write path to
   `candidate_badges` should ever exist (RLS: read-only to clients; awards
   via service role or `SECURITY DEFINER` functions only).
3. **Never claim a DBS is "verified."** We cannot verify a DBS certificate
   — only the employer can, via the DBS Update Service. Correct wording:
   *"Enhanced DBS · on Update Service."* Forbidden: "DBS Certified/Verified/
   Checked" or anything implying we validated it. The certificate number
   is stored (`dbs_records`) but never shown on the open profile — only
   released after shortlist + candidate consent.
4. **Written shortlisting before anything visual.** Equality Act 2010
   exposure. Any future employer-facing search view must exclude photo,
   name, video, and CV file — those unlock only after shortlist + consent.
   Not yet built on our side (no employer search exists), but binding on
   whatever we build.
5. **AI never scores, ranks, or filters a candidate.** Matches (sharpens)
   what `LANDING_PAGE_COPY.md` already said. AI may summarise/extract/
   transcribe/draft; a human decides. A CV parser (not yet built here)
   must propose a draft that the candidate confirms — never auto-apply a
   parse.
6. **Data minimisation on anything ingested.** A CV parser must not
   extract DOB, nationality, immigration detail, marital status, gender,
   religion, ethnicity, health info, NI numbers, or photos — flag them in
   `sensitive_found` instead (matches the real `cv_imports.sensitive_found`
   column already in the schema) so the candidate can be told to remove
   them. Postcodes on profile are outward-district only (`EN1`) — full
   postcode lives in `candidate_contact`, gated behind shortlist +
   consent. (Our `PATCH /candidates/me` whitelist already only exposes
   `postcode_district`, not a full postcode — already compliant here.)
7. **Regulation 22 (vulnerable persons)**: before a placement, confirm
   identity, qualifications, and **two references**, and give the hirer
   copies. `registrations`, `qualifications`, `candidate_references`,
   `shortlists` are the audit trail. No placement feature exists yet on
   either build — flagging so it isn't skipped when one is built.
8. **Immigration facts constraining copy/filters**: overseas recruitment
   for *care worker* and *senior care worker* roles closed 22 July 2025;
   in-country switching runs to 22 July 2028. Don't build copy/filters
   implying overseas sponsorship for those two specific roles. Other
   healthcare roles are unaffected.

**Auth method mismatch — flagging, not yet changed.** HANDOVER.md specifies
**email OTP (6-digit code), no passwords at all** — magic links were
explicitly rejected (opening one in a mobile mail app loses the session in
a different browser); reasoning given is that this audience returns every
few months and a forgotten password is a lost candidate. What we've built
in `src/auth.ts` is **password-based** (`signUp`/`signInWithPassword`).
Low risk to change right now — nothing currently deployed calls
`/auth/signup` or `/auth/login` (the live landing page only calls
`/waitlist`) — but it's a real rework of those two routes, so flagging for
a decision rather than silently redoing it. See chat for the question.

**Architecture note — a separate Next.js reference app exists.** The
uploaded files (`onboarding-page.tsx`, `candidate-home-page.tsx`,
`cv-review-page.tsx`, `cv-gate.tsx`, `cv-status-route.ts`, `onboarding.css`,
plus HANDOVER's own file map) are from a **Next.js App Router** build
against the *same* Supabase project — cookie-based `@supabase/ssr` auth,
server actions for mutations, middleware for route-gating (not the
security boundary — RLS is), a Deno Edge Function (`parse-cv`) calling
Claude for CV parsing. This is a materially different, more complete
system than what exists in this Cloudflare Workers repo (it already has a
3-step onboarding wizard, CV upload/parse/review, and a candidate home
page — none of which exist here yet).
**Decision (2026-08-25): Cloudflare Workers is the build going forward.**
The Next.js files are a spec for what each screen needs to do — port the
*logic and business rules*, not the code verbatim (different framework:
no server components, no server actions, no Next.js middleware here).
Concretely still to build, using the Next.js files as reference:
  - Onboarding wizard (3 steps: role/registration → location/availability
    → employment history), with resume-where-left-off via
    `candidates.onboarding_step`.
  - CV upload → parse → review → apply flow. The real version calls Claude
    from a server-side function to parse the CV into a draft, which the
    candidate must confirm before it's written (non-negotiable #5) — ours
    would need an equivalent Worker-side call to the Claude API, not yet
    built. Data-minimisation rules (non-negotiable #6) apply directly.
  - A candidate home page (completeness %, published status, badges list,
    "badges are earned, never bought" messaging per non-negotiable #2).
  - `/privacy` and `/terms` pages — referenced by the real join form,
    must exist before a real signup flow ships.

## Stack / accounts
- **GitHub**: `genesysc/icare`
- **Cloudflare account**: "iCare" (`181e44a6963cb30381a30edbd56a4b46`) — dedicated
  account for this project, separate from other unrelated Cloudflare projects
  on the same login. Account-scoped tools require passing this `account_id`
  explicitly. `workers.dev` subdomain is registered.
- **Database/backend: Supabase project `care-register`**
  (id `blflbiwqflidltqflwew`, org "Genesys Consultancy" /
  `eurukfztpdvalqtjpusu`, region `eu-west-2`). **This is iCare's actual
  backend** — despite the project name, it already has the real data model:
  `accounts`, `candidates`, `employers`, `professions`, `qualifications`,
  `qualification_types`, `registrations`, `dbs_records`, `clinical_skills`,
  `badges`, `employment_history`, `shortlists`, `candidate_references`,
  `cv_imports`, and more — 23 tables total, RLS enabled on all of them.
  URL: `https://blflbiwqflidltqflwew.supabase.co`. Publishable key is in
  `wrangler.jsonc` as a plain var (safe to expose — it's RLS-gated).
  Two other unrelated Supabase projects exist in the same org (`Meridian
  Project`, and `rah-caregiver-portal` which is paused) — don't touch those.
- **D1**: removed. Was a placeholder from initial scaffolding; deleted once
  Supabase was confirmed as the real backend.
- **R2 bucket**: `icare`, bound as `MEDIA` in `wrangler.jsonc` — still used
  for media/file storage, untouched by the Supabase migration.
- **Worker**: `icare` (Hono app in `src/index.ts`), routes: `GET /` (landing
  page, see below), `/health`, `/db-check` (queries `professions` via
  Supabase), `/media-check`, and `/auth/*` / `/candidates/*` (see below).
- **Landing page (v2 — waitlist, candidate-primary)**: `src/landing.html`,
  a single self-contained static page (no framework, no build step) served
  via `c.html(landingPage)` at `GET /`. Imported as a raw string via
  wrangler's `rules: [{ type: "Text", globs: ["**/*.html"] }]` config in
  `wrangler.jsonc` (needs `src/html.d.ts` for `tsc` to accept the import).
  **This replaced a first draft** that was built without the real brief and
  got the fundamentals wrong (dual-audience, live account signup) — see
  "Product direction" below for the source documents and what changed.
  Design: serif display type (Fraunces) + monospace labels (IBM Plex Mono)
  + teal/plum palette, matching the provided mockup. No photo assets exist,
  so the hero's "Aoife M." card is CSS-built and captioned "Illustrative
  example profile — not a real person"; its badge labels (verified /
  evidenced / derived / declared) are the real values of `badges.grade` in
  the DB, not invented. Roadmap features (self-expression posts, AI
  discovery, impact stats) are marked "Coming soon" in the UI. Built with
  the `epic-design` skill, restrained for a healthcare/editorial tone; GSAP
  + ScrollTrigger via CDN, full `prefers-reduced-motion` and
  coarse-pointer fallbacks.
- **Waitlist**: `src/waitlist.ts`, mounted at `/waitlist`. Backs the
  landing page's signup form (this page's actual primary CTA — not full
  account creation; captures name/email/phone, not credentials). DB:
  migration `0007_waitlist` creates the table (`email citext unique`,
  `created_at`), `0008_waitlist_details` adds `full_name` (required),
  `phone` (optional). RLS: anyone can insert, nobody can read the raw
  table (emails/names/phones stay private), plus a
  `SECURITY DEFINER waitlist_count()` RPC so a public count can be shown
  without exposing anyone's data.
  - `POST /waitlist` — `{ email, full_name, phone? }`. Duplicate email →
    `{ status: "ok", already_joined: true }` (not an error). On success:
    `{ status: "ok", position, is_early_supporter }` — `position` is a
    real count-based rank (not exact under concurrency, fine for this),
    `is_early_supporter` is true when `position <= 100`
    (`EARLY_SUPPORTER_THRESHOLD` in `src/emails/waitlist-welcome.ts`).
    Also fires (currently no-op, see below) a welcome email.
  - `GET /waitlist/count` — `{ count }`, real, starts at 0.
  **Early-signup incentive is recognition only, never a credit**: the
  landing page and welcome email tell someone in the first 100 they'll be
  "near the front of the queue," full stop — no bonus credit, no paid
  feature unlock. `LANDING_PAGE_COPY.md`'s "50 bonus credit... paid
  features" idea was rejected outright: it's exactly what HANDOVER.md's
  non-negotiable #1 prohibits (a candidate payment/fee in disguise). This
  was an explicit user decision, not an inferred one.
  **Deliberately not implemented**: the mockup's "53 spots left" stat —
  the launch-credit pool size (if any non-monetary version of it is ever
  decided) is still an open product decision, so no number is shown.
- **Welcome email — built, not sending yet.**
  `src/emails/waitlist-welcome.ts` has the real subject/HTML (personalised
  greeting, early-supporter messaging when true, social share links for
  X/LinkedIn/Facebook/WhatsApp built from the recipient's own referral
  intent). `src/email.ts` (`sendTransactionalEmail`) is a **deliberate
  no-op** right now — logs what it would send instead of sending —
  because actually sending needs a verified `icare` domain in Sender.net,
  and the user chose to wait for that rather than send from the existing
  `genesysconsultancy.co.uk` address. To activate later: verify the
  domain in Sender.net, `wrangler secret put SENDER_API_KEY` (a real
  secret — never a plain `wrangler.jsonc` var), add `SENDER_FROM_EMAIL` to
  `wrangler.jsonc` vars, then fill in the actual Sender.net API call in
  `sendTransactionalEmail` (not yet looked up which endpoint/payload
  shape — check current Sender.net docs when this is picked up).
- **Social sharing**: on-page (a share panel with the same four platforms
  appears after a successful waitlist signup, replacing the form) and in
  the welcome email template — both use plain share-intent URLs
  (twitter.com/intent, LinkedIn sharing, Facebook sharer, wa.me), no
  external library, no API keys needed.
- **Auth**: Supabase Auth, already fully wired at the DB level (migrations
  `0002_auth`, `0005_security_hardening` — not something we need to build,
  only to call correctly). On `auth.users` insert, `handle_new_user()`
  reads `raw_user_meta_data.signup_role` (`candidate`|`employer`,
  clamped — `admin` is unreachable from signup), `full_name`, `org_name`,
  `terms_version`, and creates the matching `accounts` row plus a
  `candidates`+`candidate_contact` row or an `employers`+
  `employer_verification_requests` row. It also mirrors `role` into
  `auth.users.raw_app_meta_data` so it rides in the JWT. `sync_account_email()`
  keeps `accounts.email` in sync with `auth.users.email`. RLS: a user can
  read/update only their own `accounts` row and their own
  `candidates`/`employers` row (`*_self` policies); a verified employer can
  read published candidates (`candidate_read_published` +
  `is_verified_employer()`). Useful RPCs already in the DB:
  `current_role_is(role)`, `is_verified_employer()`, `close_my_account(reason)`,
  `publish_my_profile()`.
  **Auth method: email OTP, no passwords** (per HANDOVER.md — this
  audience returns every few months, a forgotten password is a lost
  candidate; magic links were explicitly rejected — opening one in a
  mobile mail app opens a different browser and loses the session).
  Worker routes in `src/auth.ts`, mounted at `/auth`:
  - `POST /auth/request-code` — `{ email, create?, role?, full_name?, org_name?, terms_version? }`.
    One entry point for both sign-up and sign-in; `create` (default true,
    maps to Supabase's `shouldCreateUser`) is the only difference — pass
    `create: false` on a sign-in screen so an unrecognised email doesn't
    silently create an account. `role` is required when `create` is true.
  - `POST /auth/verify-code` — `{ email, token }` (the 6-digit code) →
    `{ user, session }`.
  - `POST /auth/logout` — needs `Authorization: Bearer <access_token>`
  - `GET /auth/me` — needs `Authorization: Bearer <access_token>`, returns
    `{ user, account }`
  All use the anon/publishable key with the caller's own bearer token
  forwarded — no service_role key anywhere in the Worker, RLS applies
  normally.
  **⚠️ Manual Supabase Dashboard step still needed, not yet done**:
  HANDOVER.md flags that the default "Magic Link" email template must be
  changed to reference `{{ .Token }}` (Authentication → Emails →
  Templates), or `verifyOtp` rejects every valid code — described there as
  "the first thing that breaks." No API/MCP tool covers Supabase Auth
  email template config; this needs a human in the dashboard, same
  category of blocker as the `workers.dev` subdomain and SMTP settings
  were.
- **Candidate profile API**: `src/candidates.ts`, mounted at `/candidates`,
  all routes behind the shared `requireAuth` middleware (`src/middleware.ts`
  — verifies the bearer token, attaches an RLS-scoped Supabase client as
  `c.get("supabase")` plus `c.get("userId")`/`c.get("user")`; also used by
  `/auth/logout` and `/auth/me` now, replacing duplicated token-parsing
  code). Routes:
  - `GET`/`PATCH /candidates/me` — profile fields. `PATCH` only accepts an
    explicit whitelist (`headline`, `about`, `proud_of`, `postcode_district`,
    `town`, `travel_radius_miles`, `willing_to_relocate`, `right_to_work`,
    `visa_expiry`, `has_driving_licence`, `has_own_vehicle`, `availability`,
    `available_from`, `shift_prefs`, `min_hourly_rate`) — deliberately
    excludes `is_published`/`completeness`/`onboarding_*`, which are owned
    by `publish_my_profile()` and onboarding triggers, not the client.
  - `POST /candidates/me/photo` — raw image body, `Content-Type: image/*`,
    stored in R2 at `candidates/{id}/photo`, updates `photo_path`.
  - `POST /candidates/me/publish` — calls the existing `publish_my_profile()`
    RPC (badge/completeness logic already lives in DB triggers).
  - `GET`/`PUT /candidates/me/professions`, same for `/skills` —
    replace-whole-set semantics against `candidate_professions` /
    `candidate_skills`.
  - `GET`/`POST`/`PATCH`/`DELETE /candidates/me/employment-history/[:id]` —
    full CRUD, each row independently owned.
  - `GET /professions`, `GET /skills` (top-level, no auth) — public
    reference lists to populate pickers.
  **Not yet covered**: qualifications, DBS records, references, badges,
  prompts, CV import.
- **CI**: `.github/workflows/deploy.yml` deploys to Cloudflare Workers on
  push to `main`. Repo secrets `CLOUDFLARE_API_TOKEN` (scoped to the iCare
  account) and `CLOUDFLARE_ACCOUNT_ID` are set. Confirmed working
  end-to-end multiple times, most recently with the auth routes (run
  `32846907150`).
- **Transactional email (auth emails): decided, not yet built.** Will use
  Sender.net as the SMTP relay behind Supabase Auth's custom SMTP setting
  (Supabase Dashboard → Authentication → Emails → SMTP Settings) — Supabase
  keeps generating/verifying the secure confirmation/reset links, Sender.net
  just delivers them, and email HTML is fully custom via Supabase's
  Authentication → Emails → Templates editor (`{{ .ConfirmationURL }}` etc.).
  Rejected: a fully custom Worker→Sender.net flow using the `service_role`
  key — more to build, duplicates security logic Supabase already handles,
  no benefit over the SMTP-relay approach since template customization is
  available either way.
  **Blocked on**: a dedicated `icare` domain — user wants auth emails to
  come from an iCare address, not the existing verified
  `genesysconsultancy.co.uk` domain in Sender.net (account "Genesys
  Consultancy Ltd", id `egLgor`, free plan). Once a domain exists: verify
  it in Sender.net (Domains → Add Domain → add the SPF/DKIM/DMARC records
  it gives you), grab SMTP relay credentials from Sender.net (Settings →
  SMTP/API — no MCP tool exposes these, manual dashboard step), then add
  them under Supabase's custom SMTP settings (also a manual dashboard step,
  no MCP/API tool covers Supabase Auth config).

## Product direction (from LANDING_PAGE_COPY.md, uploaded 2026-08-25)

The user uploaded `LANDING_PAGE_COPY.md` and a `landingpage.pdf` mockup,
which is where the v2 landing page above came from. That doc also contains
product-wide decisions that go beyond the landing page — recorded here so
they aren't lost:

- **Candidate self-expression posts — ⚠️ Correction, 2026-08-26 (later same
  day)**: this brief originally called for **per-post, revocable consent**
  (private / candidates-only / employer-AI-searchable, default private,
  employer-search inclusion opt-in never opt-out). A same-day founder chat
  (after this doc was written) explicitly superseded that: posts are now
  open by default — publish = immediately visible to verified employers in
  chat search, no separate opt-in step. Founder's framing: a LinkedIn-style
  professional voice, "an avenue for voices to be heard," explicitly
  choosing openness over gatekeeping when asked to confirm this overrode
  the brief above. Moderation is report-then-manual (a verified employer
  can flag a post; a human unpublishes via the existing manual-review
  pattern already used for qualifications/registrations/employer
  verification) rather than pre-publish review or a consent gate. Built —
  see "Done" below. Same supersession pattern as the CQC→multi-regulator
  correction elsewhere in this doc: explicit founder confirmation
  overriding an earlier written spec, not a silent judgment call.
- **Employer conversational AI search (phase 2, not built)**: natural-
  language search, not form filters. Two hard constraints from the brief:
  1. **Descriptive, not evaluative** — the AI may say things like
     "frequently posts about dementia care, mentions patience and
     resilience," but must never score, rank, rate, or recommend
     candidates, and must never produce a "fit score." This sharpens (does
     not relax) a stated non-negotiable: no AI scoring/ranking of
     candidates.
  2. **Hard exclusion on protected characteristics** (Equality Act 2010:
     sex, age, race, religion, disability, pregnancy/maternity, sexual
     orientation, gender reassignment, marriage/civil partnership) — the
     search must not filter, rank, or query by these, even if an employer
     phrases a query that way. The brief flags this as needing a real
     validation/guardrail layer on incoming queries (prompt-level
     instructions alone are not sufficient) — **not yet designed or
     built**, and worth getting right before any AI search work starts.
- **Candidate pricing — RESOLVED, not open.** `LANDING_PAGE_COPY.md`
  described this as pending legal review; `HANDOVER.md` (the real
  engineering source of truth) settles it: candidates are never charged,
  full stop, no boost feature, ever. See the Non-negotiables section
  above. Landing page copy already fixed.
- **`HANDOVER.md` — now provided** (see Non-negotiables section above).
  The user found it via a shared Claude conversation link this session
  couldn't fetch (sandboxed network policy blocks `claude.ai/share/*`,
  confirmed via both the standard fetch tool and a headless-browser
  fallback through the configured proxy), so they uploaded it directly.
- An employer-facing landing page is planned as a separate follow-up
  draft — not yet written, not this page's job (this page keeps employer
  mentions to supporting context only, e.g. "employers are searching iCare
  every day," with no employer signup CTA).

## Done
- Connected Cloudflare account "iCare" (separate from other projects).
- Enabled R2 and created bucket `icare`.
- Scaffolded a minimal Workers app (Hono).
- Fixed CI (Wrangler v4 pin, Node 22) and confirmed a real deploy succeeds.
- Registered the account's `workers.dev` subdomain (manual Dashboard step).
- Identified that `care-register` (Supabase) is the real, already-modeled
  iCare backend — not a fresh empty database.
- Replaced D1 with Supabase: `@supabase/supabase-js` added, Worker reads
  `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` from `wrangler.jsonc` vars,
  `/db-check` queries the real `professions` table, old D1 database deleted.
- Built `/auth/signup`, `/auth/login`, `/auth/logout`, `/auth/me` in
  `src/auth.ts`, matching the DB's existing `handle_new_user()` trigger
  contract exactly (see Stack section above for the field names it expects).
  Confirmed deployed and working (CI run `32846907150`).
- Decided the auth-email approach (Sender.net as SMTP relay behind Supabase
  Auth) — see Stack section. Not yet built, waiting on an iCare domain.
- Built the candidate profile API (`src/candidates.ts`) — see Stack section
  for the full route list. Confirmed deployed and green (CI run
  `32848054672`).
- Built the landing page v1, then **rebuilt it as v2** against the real
  brief once it was uploaded — see "Product direction" and Stack section
  above. Includes the new `waitlist` table/RPC and `/waitlist` routes.
- Received `HANDOVER.md` + Next.js reference files; removed the
  candidate-boost pricing language it invalidated (compliance fix, already
  pushed); recorded all non-negotiables above so they can't be lost again.
- Switched `/auth` to email OTP (`request-code`/`verify-code`), matching
  HANDOVER.md — see Stack section.
- Expanded waitlist to capture name + phone, added on-page + email social
  sharing, built (not yet sending) a real welcome email — see Stack
  section. Early-signup incentive is recognition-only per an explicit user
  decision, not a paid-feature credit.
- PR #9 merged and deployed to `main` (CI run `32860791093`) — auth,
  candidate API, landing page, waitlist, and `HANDOVER.md` all live.
- **Landing page responsive cleanup**, actually tested (not just read) at
  6 real viewport sizes via headless Chromium:
  - Rebuilt the hero visual: was 3 separately absolutely-positioned
    floating elements (an empty decorative box + a stat pill + a profile
    card) needing per-breakpoint repositioning, worst on mobile where the
    empty box alone ate most of the first screen. Now one naturally-
    flowing profile card (name/role/badges/stats combined) with a soft
    glow behind it — no absolute positioning, no per-breakpoint
    overrides, shrinks cleanly on its own.
  - `.wrap` container widened 760px → 880px; `.feature-list` switched
    from a hardcoded single column to `repeat(auto-fit, minmax(240px,
    1fr))` so it flows to 2-3 columns on wider screens instead of always
    stacking vertically.
  - Removed one dead CSS rule (`.section-tight`) found via a full pass
    checking every class in the stylesheet against actual markup usage.
  - Confirmed: zero horizontal overflow at any tested size, before or
    after the fix (the underlying breakpoints were already sound — the
    problems were composition/space-usage, not overflow bugs).
  - Opened as PR #10 (https://github.com/genesysc/icare/pull/10),
    squash-merged to `main` after the photo change below was added to it.
    Deploy run #11 succeeded.
- **Real photo for the hero card's illustrative profile.** User uploaded a
  photo (woman in blue scrubs, ID badge "Emily R." / "Healthcare
  Assistant"). Cropped to a centered 240x240 square (`Pillow`, biased
  toward the face), re-encoded as JPEG (~10KB), embedded as a base64 data
  URI in a new `.profile-avatar` (52px circle) inside `.profile-card`,
  next to the name/role — keeps `landing.html` a single self-contained
  file, no R2/asset route needed. Updated the card text from "Aoife M." /
  "Senior Care Assistant · Belfast" to "Emily R." / "Healthcare Assistant ·
  Belfast" to match the badge in the photo (kept Belfast — not visible in
  the photo, no reason to change it). Kept the existing "Illustrative
  example profile — not a real person" caption unchanged. Verified: `tsc
  --noEmit` clean, `wrangler deploy --dry-run` succeeds (839 KiB / 179 KiB
  gzip, up ~14 KiB from the avatar), re-ran the 6-viewport headless-Chromium
  audit — zero horizontal overflow, avatar renders cleanly on mobile and
  desktop. Pushed as a second commit on PR #10, which is now merged and
  deployed (see Status above).
- **Employer-facing landing page** (`src/employers.html`, `GET /employers`).
  Same design tokens/fonts/motion as the candidate page, reused directly
  rather than re-derived — kept the same profile-card hero visual (with
  the real photo) since "this is what you'll see when you search" reads
  naturally from an employer's perspective too, just with a different
  caption. Copy is grounded in what's actually built: no employer
  search/shortlisting/verification exists yet (HANDOVER.md §8 item 4), so
  every specific feature card (verified badges, written shortlisting,
  DBS handling, natural-language search) is tagged "Coming soon" — only
  the waitlist mechanism and the "real, growing candidate pool" claim are
  live today. No pricing is stated anywhere — employer pricing hasn't
  been decided, and non-negotiable #1 (candidates never pay) doesn't
  apply to employers, but nothing here commits to a number either.
  - **Backend**: migration `0009_waitlist_employer_role` adds `role`
    (`text`, default `'candidate'`, checked against `('candidate',
    'employer')`) and `org_name` (`text`, nullable) to `waitlist`, plus a
    check constraint requiring `org_name` when `role = 'employer'`.
    `waitlist_count()` now takes an optional `p_role` param (default
    `'candidate'`) — the old zero-arg overload was dropped (`create or
    replace` with a new signature adds an overload rather than replacing;
    caught this via a direct SQL query erroring "not unique" and fixed
    with an explicit `drop function`). `POST /waitlist` and
    `GET /waitlist/count` both accept `role`, defaulting to `'candidate'`
    so the existing candidate page's calls are untouched.
  - New `src/emails/employer-waitlist.ts` — same structure/compliance
    conventions as the candidate welcome email, employer-specific copy,
    no pricing language. Still routed through the same
    `sendTransactionalEmail()` no-op stub (domain blocker, see above).
  - Both pages cross-link: a short nav item ("For employers" /
    "For candidates" — a first attempt at longer sentence-style links
    wrapped onto two lines on a 390px-wide phone, caught by the
    responsive audit and fixed by shortening) plus a footer link.
  - Verified: `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
    cleanly (885 KiB / 199 KiB gzip), 6-viewport headless-Chromium audit
    on both pages — zero horizontal overflow. Local `wrangler dev`
    couldn't reach Supabase directly (this sandbox's network egress
    allowlist doesn't include `*.supabase.co` — a sandbox limitation, not
    a code issue), so the insert path and the `org_name` check constraint
    were verified directly against the real Supabase schema instead: a
    test employer row inserted successfully, an employer row without
    `org_name` correctly rejected by the constraint, then the test row
    deleted and both waitlist counts confirmed back at 0.
  - Opened as PR #11 (https://github.com/genesysc/icare/pull/11),
    squash-merged to `main`. Deploy run #12 succeeded.
- **`SPRINTS.md` written.** User wants to move past the waitlist and
  build the real platform: candidate onboarding journey first, then
  employer. Queried the full real Supabase schema (`list_tables`,
  verbose) rather than guessing at column names, and found
  `candidates.onboarding_step`/`onboarding_done` plus an
  `onboarding_events` table already exist — confirms a stepped wizard
  was the original design intent, not new scope being invented. Plan:
  Sprint 0 (privacy/terms pages, the Magic Link template fix, an explicit
  UI-approach default of continuing server-rendered HTML + vanilla JS
  with no new framework, a shared client-side auth-token helper), then
  5 candidate sprints (auth UI → onboarding wizard shell + basics/skills/
  availability → employment history/qualifications/registrations → DBS
  consent/references/prompts → photo/review/publish/candidate home), then
  5 employer sprints (auth UI → verification flow → compliant written-
  first search per non-negotiable #4 → shortlisting + consent unlock →
  employer dashboard). Each sprint lists which routes already exist vs.
  need building, so nothing gets rebuilt by accident. Explicitly flagged
  as deferred, not forgotten: admin review tooling for
  qualifications/registrations/employer-verification (manual Supabase
  review for now), self-expression posts + employer AI search (§9,
  phase 2), anything needing real outbound email (still blocked on the
  parked domain), employer 2FA. Not started — no code written yet.
- **Employer landing page v2** (`src/employers.html`), rebuilt against
  the user's actual uploaded design draft + copy brief
  (`employerlandingpage.html` + `EMPLOYER_LANDING_PAGE_COPY.md`) —
  same relationship as the candidate page's v1→v2 rebuild earlier: v1 was
  our own reasonable guess, v2 is the real brief, so v2 wins outright
  rather than being merged/reconciled with v1. New sections: sticky nav,
  hero with a "search → pipeline" mockup panel, "What is iCare", a
  dedicated AI-callout section with a chat-interface mockup, a 5-step
  "How it works", a 5-card feature grid, a trust/compliance strip, and
  the waitlist CTA. New palette/type system (purple/lavender/teal/gold,
  Fraunces + Public Sans + IBM Plex Mono) kept as designed — deliberately
  not forced to match the candidate page's plum/teal/amber system, since
  this is the user's own considered design pass, not something to
  override for consistency's sake.
  - **Backend**: migration `0011_waitlist_hiring_for` adds a nullable
    `hiring_for` column (`temp`/`permanent`/`both`, check-constrained) to
    `waitlist` — the copy brief calls for capturing it, the form only
    had email before. `POST /waitlist` accepts it now (employer-only,
    silently ignored for candidate submissions).
  - **Fixes made against the uploaded draft** (all grounded in
    conventions already established this session, not new opinions):
    - The draft's waitlist counter showed hardcoded fake numbers ("62
      employers on the waitlist / 18 regions represented so far") —
      directly against this project's rule since the very first waitlist
      build, restated explicitly in the candidate v2 rebuild: real
      counts only, starting at 0, no fabricated social proof. Wired to
      the real `GET /waitlist/count?role=employer`; dropped "regions
      represented" entirely since nothing tracks that.
    - The draft's form only collected email + a "hiring for" select —
      insufficient for the backend (`full_name` required always,
      `org_name` required for employer role). Added "Organisation name"
      and "Your name" fields.
    - The AI chat mock had the assistant offer to "shortlist the top
      matches" — the copy brief's OWN compliance note two paragraphs
      above explicitly forbids exactly this ("avoid words like...
      'top candidates'" — evaluative language against non-negotiable
      #5). Reworded to "shortlist all of them, or show the full list
      first" — descriptive, not evaluative. Worth flagging to the user:
      this slipped past their own stated rule in the source material.
    - Nav's "How it works" link pointed at `#features` (the features
      grid) instead of the how-it-works section, which had no `id` at
      all — real bug in the draft, fixed.
    - Added an "Illustrative — not real candidates or data" caption on
      the hero mockup panel, matching the candidate page's convention
      for its illustrative profile card — the mockup shows named,
      specific-looking pipeline data ("Grace T., hired") that could
      otherwise read as real.
    - Dropped the draft's hotlinked Unsplash hero photo (an external
      CDN image URL of an identifiable person). Same category of
      concern the candidate page's real photo replaced a placeholder
      for — unconfirmed licensing, fragile external dependency, breaks
      the self-contained-file convention this project uses throughout.
      Can add a real, cleared photo the same way (crop + embed as base64)
      if the user supplies one, same as before.
    - Reconciled the features grid to the `.md`'s 5 cards (Trust,
      Pipeline, Character, Flexible, Visibility) rather than the HTML
      draft's differing 4 (draft was missing Pipeline/Character, had an
      extra Interviews card not in the brief) — the `.md` is the more
      recent, more complete source and says so explicitly.
    - Added the same GSAP+ScrollTrigger motion (word-by-word headline,
      section reveals, reduced-motion/no-js fallbacks) and a post-submit
      share panel (X/LinkedIn/Facebook/WhatsApp/copy-link) as the other
      two pages — the draft had neither, for visual/UX parity.
    - Kept the "For candidates" nav/footer cross-link (draft didn't have
      one — it's a static mockup unaware of the other live page).
  - **Bug found and fixed during responsive audit**: at 360px width, the
    nav's "for employers" tag pill + waitlist button didn't fit
    alongside the logo — added a `max-width: 400px` breakpoint shrinking
    nav padding/font sizes. Confirmed zero horizontal overflow at all 6
    tested viewport sizes after the fix.
  - Verified: `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
    cleanly (884 KiB / 190 KiB gzip), the new `hiring_for` column and its
    check constraint verified directly against the real Supabase schema
    (valid value inserted successfully, invalid value correctly
    rejected, test row deleted, counts confirmed back at 0).
  - **Flagged, not yet acted on**: the copy brief describes chat-first AI
    search + a full ATS + an "iCompliance" module + AI interview parsing
    as the real employer product — none of this is in `SPRINTS.md`'s
    employer track (Sprints 6–10), which assumed simple structured-field
    search. The brief's own text acknowledges this ("a new major
    workstream... not yet reflected in HANDOVER.md's technical scope...
    needing its own scoping session") — SPRINTS.md needs a revision pass
    before Sprint 6 starts, not a silent reconciliation.
  - Not yet pushed to a PR — validated and ready, see Status above.
- **Employer product scope conversation**, before writing any employer
  sprint code. Walked through what the landing page brief actually
  implied technically, then used `AskUserQuestion` on the four decisions
  that would materially change sprint shape (rather than guessing):
  1. **Chat scope** — user chose *chat-first from day one* over my
     recommended default (build structured UI first, add chat as a
     layer later). Means the employer track builds the LLM tool-calling
     loop and chat UI together with each backend action, not deferred.
  2. **Video interviews** — user chose *separate, later initiative*,
     matching my recommendation and the brief's own admission it needs
     its own scoping session. Not in the employer track at all.
  3. **iCompliance** — user chose *employer's own compliance
     checklist/workflow* (the bigger of the three options I offered, not
     just a read-only view of existing candidate data), but interrupted
     the tool result to add: **not urgent, mention in the docs, don't
     schedule it**. Captured as an explicitly unscheduled Sprint 12.
  4. **Pipeline stages** — user chose *fixed stages to start*, matching
     my recommendation.
  - Caught one more compliance issue while designing the search sprint:
    the brief's mockups show partial names ("Aoife M.") in pre-shortlist
    results, which violates non-negotiable #4 (name must be excluded
    pre-shortlist — a first name signals gender/ethnicity, the exact
    Equality Act exposure the rule prevents). This wasn't a question for
    the user — it's enforcing an existing non-negotiable against a
    conflicting mockup, so it went straight into `SPRINTS.md` as a hard
    constraint on Sprint 8, flagged clearly in the chat response rather
    than silently fixed.
  - Rewrote `SPRINTS.md`'s employer track (was Sprints 6–10, now 6–11
    plus an unscheduled Sprint 12) to reflect all four decisions: Sprint
    8 is now "chat infrastructure + compliant candidate search" (LLM
    tool-calling loop, protected-characteristics guardrail, a narrow
    `search_candidates` tool that only produces filter parameters — the
    model never sees or judges candidate data directly, which keeps
    non-negotiable #5 enforceable by construction); Sprint 9 adds the
    `stage` column to `shortlists` (schema doesn't exist yet) plus
    shortlist/pipeline-move/status chat tools; Sprint 10 is the "Who is
    X" summary, deliberately v1-scoped to structured data only so it
    doesn't have to wait on self-expression posts (still phase 2);
    Sprint 11 is bulk chat commands + a minimal dashboard. Updated the
    "explicitly not scheduled" list to match (self-expression posts
    narrowed to just that, since conversational search is now
    scheduled; added video interviews and iCompliance as their own
    entries there too). No code written yet — this was planning only.
- **Non-negotiable #4 partially overridden — explicit founder
  instruction, 2026-08-26.** User: *"Regarding non-negotiables, i
  command you to not let it interfere with planning for now. When the
  employer searches the ai should generate the names, current job title
  and location of the candidate."* This directly reverses the
  identity-blind pre-shortlist search design #4 required (photo/name/
  video/CV excluded until shortlist+consent) — the original rule came
  from real legal-compliance handover material (Equality Act 2010
  indirect-discrimination exposure: a name signals gender/ethnicity),
  not something invented mid-session, so this wasn't treated as a routine
  planning tweak. Flagged the risk clearly once — not repeatedly, since
  the instruction was explicit and directed — then implemented as asked
  rather than blocking on it. Scoped the override narrowly to exactly
  what was requested: **name, current job title, and location** are now
  shown pre-shortlist; **photo, video, and CV file stay excluded** —
  those three weren't mentioned in the instruction, so non-negotiable #4
  still applies to them. Recorded as a dated, attributed annotation in
  `HANDOVER.md` §1 non-negotiable #4 (original compliance reasoning kept
  intact, not deleted, so it's there if this ever gets revisited) and
  reflected in `SPRINTS.md`: Sprint 8's result fields now include
  `accounts.full_name` (joined via `candidates.id = accounts.id`) and
  current job title (`employment_history` row where `is_current = true`);
  Sprint 9's candidate-consent unlock now covers photo/video/CV only,
  since name/title/location are already visible from search rather than
  gated behind consent.
- **Sprint 0 shipped** (`SPRINTS.md`): the foundations candidate Sprint 1
  onward depends on.
  - `src/privacy.html` and `src/terms.html` — self-contained pages
    matching the landing pages' pattern, linked from both landing
    pages' footers. Explicitly marked DRAFT with an on-page notice, not
    just in the source comments — grounded in real system behavior
    (including the Sprint 8 name/title/location override, described
    honestly rather than as an idealised identity-blind design) rather
    than generic boilerplate, but not lawyer-reviewed. Placeholders
    (company registration details, contact email, retention period,
    governing law) are bracketed and colored distinctly on the page,
    not invented as if settled.
  - Checked whether the Supabase Magic Link email template fix could be
    done from here (queried the actual list of available Supabase MCP
    tools rather than assuming) — confirmed no tool exposes Auth email
    template config. Still a manual Dashboard step for the user.
  - `src/auth-client.js` — the shared client-side auth helper, written
    as a canonical reference file (not imported — this repo has no
    build step, so every signed-in page copies it into its own
    `<script>` tag verbatim, matching how the landing pages already
    duplicate their reveal/share-panel JS rather than importing it).
    `icareGetSession`/`icareSetSession`/`icareClearSession`
    (localStorage), `icareAuthFetch` (attaches the bearer token),
    `icareRequireAuth` (redirect-to-sign-in with `?next=` if no valid
    session).
  - Verified: `tsc --noEmit` clean (confirmed `auth-client.js` isn't
    picked up by `tsconfig.json`'s default `allowJs: false`, so it's
    inert until copied into a page — checked the config rather than
    assuming), `wrangler deploy --dry-run` bundles cleanly, 6-viewport
    headless-Chromium audit on both new pages — zero horizontal overflow.
  - Not yet pushed to a PR.
- **Sprint 1 shipped** (`SPRINTS.md`): real candidate sign-up/sign-in.
  - `src/sign-in.html` — one file mounted at both `/sign-up` and
    `/sign-in`, client-side mode toggle (name field + terms checkbox
    only show in sign-up mode). Posts to the existing, unmodified
    `POST /auth/request-code` — no backend changes this sprint.
  - `src/verify.html` — 6-digit code entry, posts to the existing,
    unmodified `POST /auth/verify-code`, stores the session via the
    Sprint 0 auth helper (copied inline). On success, calls the
    existing `GET /candidates/me` to check `onboarding_done` and
    redirects to `/onboarding` or `/dashboard` accordingly.
  - `src/onboarding.html`, `src/dashboard.html` — new stub pages, both
    just enough to be real, working, auth-guarded destinations (confirm
    the account, show the signed-in email, offer sign-out) since Sprints
    2 and 5 don't exist yet and Sprint 1 needs non-broken redirect
    targets either way. Both reuse the same `icareRequireAuth` guard
    the real pages will keep using.
  - **Bug found and fixed during testing, not just a lucky catch**:
    tested the sign-up/sign-in mode toggle with a headless-Chromium
    click (not just visual inspection) and found `history.replaceState`
    throwing uncaught in the tested context — which silently aborted
    the rest of the page's init script, meaning the toggle's click
    handlers never got attached at all, with zero visible error. Wrapped
    in try/catch; re-tested and confirmed the toggle switches correctly
    (name field + terms checkbox appear, copy updates, body class
    updates) after the fix.
  - **Explicitly not testable from this sandbox**: a live OTP round-trip
    (send code → real inbox → verify). Confirmed — again, more directly
    this time — that this sandbox can't reach `*.supabase.co` at all:
    tried a plain `curl` directly (not just `wrangler dev`), got no
    response (`000`). This is the same limitation `HANDOVER.md` §6
    already flagged (OTP flow deployed but unconfirmed against a real
    inbox, pending the Magic Link template fix), not something new or
    worse introduced by this sprint. What's actually verified instead:
    the request/response shapes used match the real, unmodified
    `src/auth.ts`/`src/candidates.ts` exactly (read the source, not
    assumed), plus `tsc --noEmit`, `wrangler deploy --dry-run`, and a
    6-viewport headless-Chromium audit across all 4 new pages (zero
    horizontal overflow).
  - Not yet pushed to a PR.
- **Sprint 2 shipped** (`SPRINTS.md`): the real onboarding wizard.
  - **New routes** (`src/candidates.ts`): `POST /candidates/me/
    onboarding/advance` (`{ step, event }`, bumps `onboarding_step` to
    `max(current, step)`, always inserts an `onboarding_events` row) and
    `POST /candidates/me/onboarding/complete` (sets `onboarding_done =
    true`, logs a `completed` event) — built but deliberately **not
    called by this sprint's UI**, since the wizard spans Sprints 2–5 and
    calling `complete` after just 3 of the eventual ~10+ steps would
    misrepresent what `onboarding_done` means to anything that checks it
    (Sprint 1's verify.html redirect logic, for one).
  - Checked RLS directly against the schema before writing either route,
    not assumed: `candidates`' `candidate_self` policy (`id =
    auth.uid()`, all commands) covers the read+update; `onboarding_
    events`' `onboarding_events_self` policy (INSERT only, `candidate_id
    = auth.uid()`) covers the insert.
  - `src/onboarding.html` replaced outright (was the Sprint 1 stub): 3
    steps in one page — Basics (headline/about/town/postcode_district +
    a profession picker with a primary-profession dropdown that only
    appears once 2+ professions are checked), Skills (clinical skills
    grouped by family), Availability & logistics (availability state
    with a conditional date field, shift prefs, travel radius, min rate,
    right-to-work with a conditional visa-expiry field, driving licence/
    vehicle). Progress dots + labels, back/next, and — genuinely
    resumes from `candidates.onboarding_step` on load rather than
    restarting, by fetching the candidate's existing profile/
    professions/skills and pre-filling/pre-checking everything.
  - After step 3: an honest "rest of the wizard — coming soon" holding
    screen, not a redirect anywhere and not `onboarding_done = true`.
  - **Verification approach, given this sandbox still can't reach
    Supabase**: rather than stop at typecheck/bundle/overflow-audit
    (which don't prove the JS actually works), exercised the real
    wizard with headless Chromium, mocking `fetch` responses shaped
    exactly like the real endpoints' real shapes (read from the actual
    route handlers, not guessed) via Playwright's request interception.
    Confirmed: the full step 1→2→3→4 click-through advances correctly
    with no uncaught page errors; the conditional visa-expiry field
    shows/hides correctly when `right_to_work` changes to/from a visa-
    related value; and, separately, mocking `onboarding_step: 3` on load
    lands the wizard on step 3 directly rather than restarting at step
    1 — the resume behavior actually works, not just plausible-looking
    code. Also: `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
    cleanly, 6-viewport headless-Chromium overflow audit (zero overflow).
- **PR #12 opened, merged, and deployed** (squash-merged into `main`,
  `mergeable_state` confirmed `clean` before merging): employer landing
  page v2, `SPRINTS.md`, the non-negotiable #4 override annotation, and
  Sprints 0-2 (privacy/terms pages, auth helper, sign-up/sign-in/verify
  pages, and the real onboarding wizard) all now live on `main`. CI run
  #13 (https://github.com/genesysc/icare/actions/runs/32938882643)
  confirmed `success`. Branch restarted from `main` per convention.
- **Sprint 3: work history, qualifications, registrations** — the
  wizard's steps 4-6, replacing the Sprint 2 holding screen (now step 7).
  - **Employment history (step 4)**: reused the existing full-CRUD
    `/candidates/me/employment-history` API outright — no backend
    changes needed. New wizard UI: a record-card list (job title ·
    employer, setting, date range) with a single reusable inline
    add/edit form (employer, job title, setting, started/ended dates,
    "I still work here" checkbox that hides the ended-date field,
    description). Each save/delete calls the API immediately and
    re-fetches the list, rather than batching changes for a later
    "Continue" — matches how the professions/skills pickers already
    work, and means nothing is lost if someone abandons the wizard
    mid-step.
  - **Qualifications (step 5)**: **new routes** in `src/candidates.ts`
    — `GET/POST /candidates/me/qualifications`,
    `PATCH/DELETE .../:id`, and `POST .../:id/evidence` (R2 upload,
    same `Content-Type`-must-be-image-or-pdf pattern as the existing
    candidate photo route). RLS checked directly against
    `pg_policies` (`qualifications_self`, `candidate_id = auth.uid()`,
    `ALL`) before writing them — matches exactly. New public
    `GET /qualification-types` route (same pattern as `/professions`/
    `/skills`) populates a grouped-by-family `<select>`.
    **Correction against `SPRINTS.md`'s original assumption**: checked
    the real schema instead of trusting the doc, and a new
    qualification's `status` actually defaults to `none`, not
    `submitted` — it only moves to `submitted` once evidence is
    genuinely uploaded (handled server-side in the evidence route,
    `none → submitted` on first upload, doesn't touch it if evidence is
    replaced later). This reads truer to the enum's own semantics
    (`none → submitted → under_review → accepted/rejected/expired`)
    than "submitted the moment a title is typed in." `SPRINTS.md`
    corrected to match.
  - **Registrations (step 6)**: **new routes**, same CRUD shape —
    `GET/POST /candidates/me/registrations`, `PATCH/DELETE .../:id`.
    RLS checked the same way (`registrations_self`, plus a separate
    `registrations_shortlisted` policy for employer visibility after
    consent — out of scope for this sprint, not touched). `status`
    defaults to `submitted` (matches `SPRINTS.md`'s original
    assumption this time) — a registration is a factual claim
    (regulator + reg number) made up front, unlike a qualification.
  - **Two real layout bugs found and fixed** during the 6-viewport
    responsive audit (rendered actual populated record cards with
    headless Chromium, not just read the CSS):
    - The step-label row (expanded from 3 labels to 6 for the new
      steps) overflowed horizontally below ~390px — `justify-content:
      space-between` doesn't let text shrink. Fixed by giving each
      label an equal flex column (`flex: 1; min-width: 0`) so long
      words wrap within their own column instead of forcing the row
      wider than its container.
    - A qualification/registration record card's action buttons
      ("Add evidence", "Edit", "Delete") overlapped the title text
      when both didn't fit on one row — `.record-main` had no flex
      sizing, so the fixed-width actions squeezed it into a sliver.
      Fixed with `flex-wrap: wrap` on the card plus an explicit
      `flex-basis` on `.record-main`, so actions drop to their own
      line instead of overlapping.
  - **Verification**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly, RLS checked directly against `pg_policies` for
    both new tables before writing routes, and the full step 4→5→6→7
    flow (add/edit/delete on all three record types, the evidence
    upload transitioning `none → submitted`, and resume-on-step-4 for
    an account that finished Sprint 2) exercised with headless
    Chromium + mocked API responses — no uncaught page errors, correct
    state after every action. 6-viewport overflow audit re-run after
    the two CSS fixes: zero horizontal overflow at any tested size.
- **PR #13 opened, merged, and deployed** (squash-merged into `main`,
  `mergeable_state` confirmed `clean` before merging): Sprint 3 (work
  history, qualifications, registrations) now live on `main`. CI run
  #14 (https://github.com/genesysc/icare/actions/runs/32941646689)
  confirmed `success`. Branch restarted from `main` per convention.
- **Sprint 4: DBS status/consent, references, self-expression prompts**
  — the wizard's steps 7-9, replacing the Sprint 3 holding screen (now
  step 10).
  - **DBS status + consent (step 7)**: **new routes** —
    `GET/PUT /candidates/me/dbs`. Checked the schema before assuming
    anything: `dbs_records`' primary key is `candidate_id` itself (one
    row per candidate), so the route is a true upsert
    (`.upsert(update, { onConflict: "candidate_id" })`), not list CRUD
    like the Sprint 3 tables. `level` is `NOT NULL` with no DB default,
    so the route only writes a row when the candidate actually picks a
    level — leaving the picker on "I don't have one yet" and hitting
    Continue advances the wizard without touching the table at all
    (verified: `dbsRow` stayed `null` in the mocked test after a
    skip-continue). `consent_given_at` is entirely server-owned: the
    route reads the existing row first, and only stamps a fresh
    `new Date().toISOString()` when `consent_to_check` is arriving as
    `true` for the *first* time (i.e. it was previously false/absent);
    if consent is unchecked, `consent_given_at` is cleared to `null`.
    This means the timestamp is an honest record of when consent was
    actually given, never something the client could backdate or fake.
    UI copy uses exactly the non-negotiable #3 wording ("Enhanced DBS",
    "I'm registered on the DBS Update Service") and never
    "verified/certified/checked"; the certificate-number field carries
    an explicit "kept private, never shown pre-shortlist" hint.
  - **References (step 8)**: **new routes**, full CRUD
    (`GET/POST /candidates/me/references`, `PATCH/DELETE .../:id`),
    same record-card add/edit/delete UI pattern as Sprint 3's
    qualifications/registrations. RLS checked directly against
    `pg_policies` (`candidate_references_self`, `candidate_id =
    auth.uid()`, `ALL`) before writing them. Only referee details are
    collected this sprint — the actual referee-response flow
    (`candidate_references.token`, an email to the referee) is still
    deferred, since it needs real outbound email and that's blocked on
    the parked domain/Sender.net work (documented as a flagged
    dependency in `SPRINTS.md`, not silently dropped).
  - **Self-expression prompts (step 9)**: **new routes** —
    `GET /candidates/me/prompts`, `PUT/DELETE
    /candidates/me/prompts/:promptId`. Schema check here mattered too:
    `candidate_prompts`' primary key is the composite
    `(candidate_id, prompt_id)`, so `PUT` is an upsert scoped to that
    pair (`onConflict: "candidate_id,prompt_id"`), and clearing an
    answer calls `DELETE` rather than storing an empty string. New
    public `GET /prompts` reference route (same pattern as
    `/professions`/`/skills`/`/qualification-types`) serves the 6 real
    prompts already seeded in the DB — genuine content
    ("Something I'm good at that isn't on my CV", "Why I went into
    care", etc.), not placeholders invented for this sprint. Answering
    any given prompt is optional; the wizard step doesn't require a
    minimum count. On Continue, the step diffs each textarea against
    its loaded value and only fires the network calls for prompts that
    actually changed (unchanged textareas are skipped, not
    re-submitted).
  - **Progress-indicator redesign**: the per-step label row (patched
    once already in Sprint 3, when it grew from 3 labels to 6 and
    started overflowing at narrow widths) was heading toward the same
    failure again at 9 labels. Rather than patch it a third time,
    replaced the whole row with a single dynamic line above the dots —
    `"Step 7 of 9 · DBS & consent"` — computed from a
    step-number-to-label lookup in `showStep()`. The dots themselves
    (no text, just background color) don't have the shrinking-text
    problem the labels did, so they stayed as-is, just extended from 6
    to 9. This removes the recurring bug class outright rather than
    re-fixing it, and scales cleanly for Sprint 5's remaining steps.
  - **Verification**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly, RLS for all three new/changed tables checked
    directly against `pg_policies` before writing routes, and the full
    step 7→8→9→10 flow exercised with headless Chromium + mocked API
    responses — confirmed: skipping DBS writes nothing, filling DBS
    persists exactly the fields sent plus the correct
    server-stamped consent timestamp, adding/editing a reference
    round-trips correctly, answering one prompt and leaving another
    blank results in exactly one row server-side, and resume lands
    directly on step 7 for an account that finished Sprint 3. No
    uncaught page errors. 6-viewport overflow audit (with every new
    step populated with real-shaped data, including a filled reference
    card and an answered prompt) — zero horizontal overflow at any
    tested size.
- **Sprint 5: photo, review, publish, candidate home** — the wizard's
  final two steps (10-11) plus a real candidate dashboard, replacing
  the Sprint 1 stub outright. **Candidate track complete.**
  - **Photo (step 10)**: reuses the existing `POST /candidates/me/
    photo`, but there was no way to get the bytes back — no route
    served R2 objects at all. New `GET /candidates/me/photo`, scoped
    to the caller's own key (`candidates/{userId}/photo`, derived from
    the verified JWT, never client-supplied) rather than a general
    `/media/:key` route, so there's no key-enumeration surface. Skips
    cleanly if the candidate doesn't add one — completeness treats it
    as optional (10 of 100 points), `can_publish()` doesn't require it.
  - **Review & publish (step 11)**: before writing anything, read the
    actual SQL of `publish_my_profile()` and `can_publish()` rather
    than building against `SPRINTS.md`'s one-line description. That
    surfaced two things the doc didn't know: (1) `publish_my_profile()`
    already sets `onboarding_done = true` on success — meaning the
    dedicated `POST /candidates/me/onboarding/complete` route built in
    Sprint 2 and deliberately never called is now confirmed to stay
    unused *by design*, forever — publishing itself is the completion
    signal, not a separate step; (2) publishing is gated by
    `can_publish()`, which requires exactly four things (a profession,
    an employment-history entry, a postcode district, and a
    right-to-work status that isn't `not_stated`) and returns
    `published: false` — not an HTTP error — if any are missing. The
    review step mirrors those exact four conditions client-side
    (`renderPublishChecklist()`) to show a specific, honest "still
    needed" list rather than a generic failure message, and computes a
    live completeness percentage using the identical 8-factor point
    breakdown as the DB's `profile_completeness()` function (professions
    15, postcode 10, availability 10, right-to-work 10, employment 20,
    DBS 10, prompts 15, photo 10), read from the function body, not
    guessed or approximated. Each summary row has an inline "Edit" link
    that calls `showStep(N)` directly (same page, already-loaded data,
    no refetch).
  - **Candidate dashboard** (`src/dashboard.html`, full rewrite):
    loads the profile, professions, employment history, qualifications,
    registrations, DBS, references, prompts, and badges in one
    `Promise.all`, then renders a profile-summary card, a badges
    section, a compact "profile at a glance" section list, and account
    settings. Deliberately **view-only for individual fields** — no
    second copy of every edit form. Instead, "Edit" links point at
    `/onboarding?step=N`, and `onboarding.html` gained a new `?step=`
    query override: it normally always resumes at the highest step
    reached, but now, if a valid `step` param names an
    already-completed step, it jumps there instead — a small, targeted
    addition that reuses every per-step form already built rather than
    duplicating them. New `GET /candidates/me/badges` (read-only, joins
    the `badges` reference table for `label`/`grade`/`family`/
    `description` — confirmed the FK from `candidate_badges.badge_code`
    to `badges.code` exists before relying on the embed syntax, same
    pattern already proven working by the existing `/me/professions`
    route's `professions(...)` embed). Badges render grouped by family
    with a genuinely distinct visual treatment per grade — solid fill
    for `verified` (teal) and `evidenced` (plum), outline for `derived`
    (teal) and `declared` (amber) — per non-negotiable #2, not just
    different text labels on an identical chip.
  - **Account settings**: new `POST /candidates/me/close-account`
    wraps the existing `close_my_account()` RPC (confirmed callable by
    the `authenticated` role via `has_function_privilege` before
    relying on it). UI is a two-step in-page confirm (click reveals a
    warning + a second confirm button) rather than a native `confirm()`
    dialog — easier to test and a more consistent look than a native
    dialog. Copy is honest about what the RPC actually does (unpublishes
    the profile, marks the account closed, logs a closure request) —
    doesn't claim it deletes data, since it doesn't.
  - **Verification**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly, the `candidate_badges → badges` foreign key and
    `close_my_account`/`publish_my_profile` execute privileges checked
    directly against the schema before relying on them. Exercised with
    headless Chromium + mocked API responses: resume-on-step-10 for an
    account that finished Sprint 4; the exact completeness percentage
    (65% for a profile with profession/postcode/availability/
    right-to-work/employment but no DBS/prompts/photo — matches the
    formula by hand-calculation); the publish-blocked path (all 4
    checklist items appear correctly for an empty profile, status
    message shown, no redirect); the publish-succeeds path (redirects
    to `/dashboard`); the photo upload round-trip (correct
    `Content-Type`, preview updates without a page reload); and the
    dashboard's badge rendering (3 badges, 3 distinct grade classes),
    section list (7 rows, correct `?step=N` hrefs), and close-account
    confirm flow. No uncaught page errors anywhere. 6-viewport overflow
    audit on both the review step and the dashboard (populated with
    real-shaped data, including the DBS badge's long label) — zero
    horizontal overflow at any tested size.
- **PR #14 opened, merged, and deployed** (squash-merged into `main`,
  `mergeable_state` confirmed `clean` before merging): Sprint 5 (photo,
  review, publish, candidate dashboard) now live on `main`. CI run #15
  (https://github.com/genesysc/icare/actions/runs/32966651915)
  confirmed `success`. Branch restarted from `main` per convention.
  **Candidate track complete end to end, live in production.**
- **Candidate-side UI/copy review pass** — the user asked to pause sprint
  work and review every candidate screen visually. Rendered all 16
  screens (landing → sign-up/sign-in → verify → all 11 wizard steps →
  dashboard) with headless Chromium against one consistent realistic
  test profile (Registered Nurse, 8 years' experience, fully populated
  across employment/qualifications/registrations/DBS/references/
  prompts) and published them as an artifact for review, with exact
  on-screen copy quoted for the compliance-sensitive screens. Two fixes
  came out of that review:
  - **Professions picker (step 1)**: was a flat checkbox grid, which
    read as carer/nurse-dominated even though the real `professions`
    table already has 28 professions across 6 families (Social care,
    Nursing, Allied health, Dental, Pharmacy, Support) — the gap was
    presentation, not data. Rewritten as a grouped `<select>` dropdown
    (optgroups by family, matching the qualification-type picker's
    existing convention) + removable chips for what's picked, with a
    "Primary" tag on whichever chip matches the primary-profession
    selection. Field hint copy now states the breadth explicitly
    ("From care roles to nursing, allied health, dentistry, and
    pharmacy..."). A real ordering bug was caught and fixed while
    building this: the primary-tag logic read the primary `<select>`'s
    value *before* its options were rebuilt for the new pick, so it
    lagged a render behind — fixed by rebuilding the select first, then
    reading its settled value for the chip tags.
  - **DBS status wording (step 7)**: the non-negotiable #3 phrase
    ("Enhanced DBS · on Update Service") was never actually shown
    together as one line during data entry — only as two separate
    inputs (a level dropdown, a separate Update Service checkbox), with
    the combined phrase only appearing later as a badge label. Added a
    live preview line under the Update Service checkbox that composes
    the exact phrase from the current level + checkbox state and states
    the "never verified/certified, only the Update Service can confirm"
    rule in plain language, updating live as either input changes.
  - Verified: `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
    cleanly, both flows exercised with headless Chromium (multi-pick,
    remove-by-chip, primary-reassignment for professions; all 4 DBS
    level/update-service combinations for the preview text), zero
    horizontal overflow at 3 viewport widths including the longest DBS
    label case.
  - Not yet pushed as a PR — this is a fix within the review pause, not
    a new sprint; will fold into whichever sprint's PR comes next unless
    the user asks to ship it separately.
- **CV import (upload → parse → review → apply)** — the user's original
  request from the very start of onboarding planning, picked up during
  the review pause rather than deferred to the employer track. The
  `cv_imports` table was already fully modeled in the schema (`status`
  lifecycle `uploaded→parsing→parsed→review_complete/failed/unreadable`,
  `confidence`, `sensitive_found` columns) — confirms this was designed
  intent, not new scope invented mid-session.
  - **Backend** (`src/candidates.ts`): `POST /candidates/me/cv` (body:
    raw PDF, `Content-Type: application/pdf`, max 8MB) inserts a
    `cv_imports` row (`status: "parsing"`), stores the file in R2
    (`candidates/{id}/cv/{importId}.pdf`), then calls the Claude API
    (`@anthropic-ai/sdk`, model `claude-opus-5`) with the PDF as a
    `document` content block and a single forced tool call
    (`tool_choice: {type:"tool", name:"extract_cv_data"}`, `strict:
    true`) to extract headline/about/town, profession/skill ids,
    employment history, qualifications, registration, and which
    sensitive categories were noticed. **Architectural enforcement of
    non-negotiable #5** (never auto-apply an AI parse): this route only
    ever writes to `cv_imports` — it never touches `candidates`,
    `employment_history`, `candidate_professions`, or any other profile
    table. Those are only written later, by the candidate's own "Apply"
    click on the review screen, which calls the exact same
    already-built, already-RLS-scoped routes a manual-entry candidate
    uses (`PATCH /candidates/me`, `PUT .../professions`, `PUT
    .../skills`, `POST .../employment-history`, `POST
    .../qualifications`, `POST .../registrations`), one call per item
    the candidate left checked.
  - **Non-negotiable #6 (data minimisation) enforced two ways**: (1) the
    system prompt explicitly forbids extracting DOB, nationality,
    immigration/visa status, marital status, gender, religion,
    ethnicity, health info, NI number, or photo — anywhere, including
    inside free-text fields — and instead instructs the model to flag
    the category in `sensitive_categories_noticed`; (2) the tool's JSON
    Schema has no field that could carry those values at all, so even a
    model mistake has nowhere structurally to put them. The review
    screen surfaces `sensitive_found` as an explicit notice ("We noticed
    but didn't extract: date of birth, nationality — add them yourself
    only where the platform actually asks").
  - **No fuzzy-matching step needed, by construction**: `profession_ids`/
    `skill_ids`/`qualification type_id`/`registration.regulator` are
    constrained as JSON Schema `enum`s built from the live
    `professions`/`clinical_skills`/`qualification_types` tables (plus a
    fixed 7-regulator list) at request time, so the model can only ever
    return ids that already exist in our system — no separate
    reconciliation pass between "what the model guessed" and "what's
    actually in the DB".
  - `GET /candidates/me/cv/latest` and
    `POST /candidates/me/cv/:id/mark-applied` round out the lifecycle
    (the latter stamps `status: "review_complete"` + `applied_at` once
    the candidate confirms).
  - **Frontend** (`src/onboarding.html`): restructured the page's DOM
    into three top-level screens — a CV intro (choose "Upload my CV" vs.
    "Fill it in myself"), an upload zone + parsing spinner, and a review
    screen — shown only on a genuine first visit (`onboarding_step === 1`
    and no `?step=` override); returning via an explicit step link still
    goes straight to the wizard. The review screen is fully editable
    before anything is written: text inputs for headline/about/town,
    removable-style checkbox chips for professions/skills (default
    checked), and a checkbox-per-entry card list for employment history/
    qualifications/registrations (default checked, uncheck to drop an
    item) — "Looks good — continue" only submits what's still checked.
    After a successful apply, the page reloads to `/onboarding?step=1`
    (not a bare `/onboarding`) specifically so the candidate lands on
    their now-pre-filled Step 1 form instead of seeing the CV-choice
    screen again — `onboarding_step` itself doesn't advance until the
    candidate clicks Continue on step 1 for real.
  - **Config**: added `"compatibility_flags": ["nodejs_compat"]` to
    `wrangler.jsonc` — required because `@anthropic-ai/sdk`'s
    credential-chain module has static top-level imports of `node:fs`/
    `node:path` (used for `ant auth login` profile auth, unused here
    since this route passes `apiKey` explicitly, but the import still
    executes at module load). Confirmed via `wrangler deploy --dry-run`:
    warned before the flag, clean after.
  - **Verified**: `tsc --noEmit` clean against the real installed SDK
    types; `wrangler deploy --dry-run` bundles cleanly (~1.49MB / 311KB
    gzip). Exercised end-to-end with headless Chromium and a mocked
    upload response shaped exactly like the real endpoint's real output:
    intro screen shows on first load, choosing upload reveals the file
    picker, submitting shows the parsing spinner then the review screen
    with every field/chip/card correctly pre-filled from the mock,
    unchecking one of two employment entries before applying results in
    exactly 1 (not 2) `employment-history` POST firing and `mark-applied`
    being called — confirms partial-apply (keep some entries, drop
    others) actually works, not just full-apply. 5-viewport overflow
    audit (375/430/768/1280/1920px) across the intro, upload-zone, and
    review screens — zero horizontal overflow at any size.
  - **⚠️ Blocked on provisioning `ANTHROPIC_API_KEY`**: this route needs
    an `ANTHROPIC_API_KEY` secret (`wrangler secret put
    ANTHROPIC_API_KEY`) to actually call Claude in production. This
    session's local `wrangler` has no live Cloudflare authentication
    (`wrangler whoami` → "You are not authenticated") — checked directly
    rather than assumed — so the secret can't be provisioned from here
    even with a key value supplied. The user (or CI, or an authenticated
    session) needs to run `wrangler secret put ANTHROPIC_API_KEY`
    against the real `icare` Worker before this feature works live; the
    route is otherwise complete and deployable as-is (it'll just 500 on
    the Claude call until the secret exists).
  - Not yet pushed as a PR — same review-pause status as the professions/
    DBS fixes above.
- **Sprint 6: employer sign-up / sign-in UI** — the employer track's
  first sprint, resumed after the review pause. Read
  `handle_new_user()`'s real SQL before assuming anything needed to be
  built server-side, and it surfaced something useful: an employer
  signup **already** creates both the `employers` row (`org_name`,
  `is_verified: false`) and an `employer_verification_requests` row
  (`submitted_org_name`, `submitted_email`) automatically — so Sprint 6
  itself needs zero new backend routes, exactly as `SPRINTS.md` scoped
  it, and Sprint 7's job is reviewing/completing that request, not
  creating it from scratch.
  - **`src/employer-sign-in.html`** (new): same one-file sign-up/sign-in
    toggle pattern as `src/sign-in.html`, but re-themed to match
    `employers.html`'s own purple/teal design system (`--purple:
    #330072`, `--teal: #00a499`) rather than reusing the candidate
    pages' plum/teal palette, and with an organisation-name field added
    alongside name/email at signup. Posts the existing
    `POST /auth/request-code` with `role: "employer"`. Mounted at both
    `/employer/sign-up` and `/employer/sign-in`.
  - **`src/verify.html`** (shared, not duplicated): gained an optional
    `?role=` query hint, set by whichever sign-in page redirected here.
    It only steers cosmetic bits — the "use a different email" link
    target and the offline-fallback landing page if `/auth/me` can't be
    reached — never the actual post-verify redirect, which now calls the
    **existing** `GET /auth/me` first and branches on the account's real
    `role`: employers go to the new `/employer/home`, candidates keep
    the exact same `onboarding_done`-based `/onboarding` vs `/dashboard`
    check as before. This was a deliberate choice over building a
    separate `employer-verify.html` — one shared page, avoids
    duplicating the whole verification form a second time.
  - **`src/employer-home.html`** (new stub): the non-broken landing
    target for a signed-in employer — the same role Sprint 1's
    `onboarding.html`/`dashboard.html` stubs played for candidates
    before later sprints replaced them. Deliberately minimal, matching
    Sprint 6's actual scope: greets by name via the existing
    `GET /auth/me` (no new route needed just to say hello), shows a
    static "Verification: pending" status line and a 3-item roadmap
    card (organisation verification → chat search → pipeline). Sprint 7
    onward replaces its body outright, same as Sprint 2 replaced the
    candidate stub.
  - **Cross-links added both directions**: candidate sign-in now shows
    "Hiring instead? Employer sign in", employer sign-in shows "Looking
    for work instead? Candidate sign in" — someone who lands on the
    wrong audience's page isn't stuck re-typing a URL.
  - **Left alone on purpose**: the `/employers` marketing/waitlist page
    itself — no CTA there points at the new real sign-up flow yet, same
    as the candidate landing page was left unlinked to `/sign-in` after
    Sprint 1. Pre-launch marketing and the real signed-in product stay
    deliberately separate until the user decides to connect them.
  - **Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly (~1.51MB / 314KB gzip). Exercised with headless
    Chromium against mocked `/auth/verify-code` + `/auth/me` responses:
    an employer login correctly redirects to `/employer/home` and
    **never** calls `/candidates/me`; a candidate login is unaffected
    (still redirects to `/onboarding` or `/dashboard` based on
    `onboarding_done`, both branches re-confirmed as a regression
    check); the unauthenticated `employer-home.html` guard correctly
    redirects to `/employer/sign-in?next=...`; the signup form's actual
    POST payload confirmed `role: "employer"` plus the typed
    organisation name both reach the server correctly, unmodified.
    (`window.location.href` navigation itself can't complete under
    `file://` in this sandbox — there's no server behind those paths —
    so redirects were verified via the attempted navigation request's
    URL rather than the final loaded page; same limitation already
    documented elsewhere in this file, not new.) 5-viewport overflow
    audit across all 4 new/changed pages, including the employer form in
    both its sign-in and sign-up states — zero horizontal overflow
    anywhere.
  - Not yet pushed as a PR.
- **PR #15 opened, merged, and deployed** (squash-merged into `main`,
  `mergeable_state` confirmed `clean` before merging): bundles all three
  pieces above — the professions/DBS review-pause fixes, CV import, and
  Sprint 6 (employer sign-up/sign-in) — now live on `main`. CI run #16
  (https://github.com/genesysc/icare/actions/runs/33000995853) confirmed
  `success`. Branch restarted from `main` per convention. The
  `ANTHROPIC_API_KEY` provisioning blocker for CV import is called out in
  the PR body as follow-up work, not silently dropped.
- **Sprint 7: employer verification flow** — the employer track's second
  sprint. Checked the real schema before writing anything, same
  discipline as every prior sprint, and it surfaced the actual shape of
  the gate: `employers.is_verified` (not `employer_verification_requests
  .status`) is what the **existing** `is_verified_employer()` RPC
  checks, and a DB trigger (`lock_employer_verification()`) enforces
  that only `service_role` can ever flip it — reading its real SQL
  first confirmed the app layer can never accidentally grant
  verification, even by bug. `employer_verification_requests` itself is
  append-only by RLS (INSERT + SELECT only, confirmed no UPDATE policy
  exists, and no unique constraint on `employer_id`) — each submission
  is a new audit row, not an edit of a previous one, matching the
  `evidence_status` enum's own `submitted → under_review →
  accepted/rejected/expired` lifecycle.
  - **New `src/employers.ts`** router, mounted at `/employers`:
    - `GET /employers/me` — the employer's own row
      (`org_name`/`cqc_provider_id`/`is_verified`) plus their full
      verification-request history (newest first), so the UI can show
      not just current status but why a rejection happened.
    - `POST /employers/me/verification-requests` — submits or
      re-submits for review. Requires at least one of a CQC provider ID
      or Companies House number (validated server-side, not just in the
      UI). `submitted_org_name`/`submitted_email` are stamped
      server-side from the employer's own current `employers`/
      `accounts` rows rather than trusted from the client — same
      philosophy as the DBS route's server-stamped `consent_given_at`
      from Sprint 4. When a CQC provider ID is supplied, also updates
      the live `employers.cqc_provider_id` so the "currently claimed"
      value and the latest submission never drift out of sync.
    - A `PATCH /employers/me` general-profile-edit route was drafted
      and then deliberately removed before committing — nothing in this
      sprint's UI called it (the verification POST route already keeps
      `cqc_provider_id` current), and adding an unused route wasn't
      warranted by this sprint's actual scope.
  - **UI** (`src/employer-home.html`, replacing Sprint 6's static
    "Verification: pending" line with a real, data-driven card): four
    distinct visual states, each with its own copy and status-row
    color — no identifier submitted yet (amber, prompts for one),
    submitted/under review (amber), rejected (red, shows the
    `reviewer_note` verbatim if present), and verified (teal, the form
    disappears entirely — nothing left to submit). The CQC ID field
    pre-fills from the employer's current claimed value on every load,
    so resubmitting after a rejection doesn't mean retyping it.
  - Review stays entirely manual via the Supabase dashboard for now —
    same reasoning as Sprint 3's qualifications/registrations — no admin
    review UI in this sprint.
  - **Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly (~1.52MB / 316KB gzip). Exercised with headless
    Chromium against mocked `GET /employers/me` responses covering all 4
    states plus a live form submission: confirmed the exact POST body
    sent, the success message, and that submitting with both fields
    blank is caught client-side before any network call. 5-viewport
    overflow audit on the rejected state (longest content on the page,
    including a long reviewer note) — zero horizontal overflow anywhere.
  - Pushed to the branch; **PR #16 opened** (not yet merged — user asked
    to open it, hasn't asked to merge yet).
- **CV import: switched off the Claude API to Cloudflare Workers AI** —
  the founder's response on seeing the Anthropic API is metered: "not
  willing to do that... can we use other tools instead?" Presented three
  real alternatives rather than picking one unilaterally — Cloudflare
  Workers AI (no new vendor, free daily allowance, needs a PDF-to-text
  step since its models don't read PDFs natively like Claude), Google
  Gemini's free tier (closest to the existing architecture, PDF-native,
  but a new vendor and a rate-limited trial allowance not a guarantee),
  or dropping the LLM entirely for regex parsing (free but genuinely
  poor quality on real CVs). The founder picked Workers AI.
  - **Researched the real API shape before writing anything** — same
    discipline as every schema check this session, just aimed at
    Cloudflare's docs instead of Supabase's: confirmed via
    `search_cloudflare_documentation` and the installed
    `@cloudflare/workers-types` definitions (not guessed) that (a)
    `env.AI.toMarkdown()` extracts PDF text natively — no separate PDF
    library needed — and that Cloudflare's own docs state image
    conversion (not plain text extraction) is the part that invokes
    billed models, so a text-based CV's extraction step is effectively
    free; (b) `env.AI.run()` accepts a `response_format: {type:
    "json_schema", json_schema}` parameter directly (OpenAI-compatible
    JSON mode), confirmed against the real
    `Ai_Cf_Meta_Llama_3_3_70B_Instruct_Fp8_Fast_Messages` type, not the
    OpenAI-SDK-wrapper examples the docs mostly show; (c)
    `@cf/meta/llama-3.3-70b-instruct-fp8-fast` is free-plan-eligible
    (some newer models like Kimi K2.7/GLM-5.2 now require Workers Paid —
    checked the current list before picking a model, since it had
    changed since training) and supports function calling / JSON mode.
  - **Rebuilt `POST /candidates/me/cv`** (`src/candidates.ts`): removed
    `@anthropic-ai/sdk` entirely (`npm uninstall`), removed the
    `nodejs_compat` compatibility flag (only ever needed for the
    Anthropic SDK's credential-chain module — confirmed nothing else in
    the codebase needs Node builtins before removing it), added
    `"ai": {"binding": "AI"}` to `wrangler.jsonc`. Two Workers AI calls
    now replace the single Claude call: `env.AI.toMarkdown()` (PDF →
    text, with `conversionOptions.pdf.images.convert: false` explicitly
    turned off — a deliberate, not default, choice: without it, an
    embedded CV photo would get run through an object-detection +
    image-to-text model and described in the output, which is exactly
    what non-negotiable #6 (data minimisation) forbids for photos; this
    is the same principle Sprint 5's design already applied to text
    fields, just extended to catch an image path the Claude version
    never had to think about since it never auto-converted embedded
    images at all) followed by `env.AI.run("@cf/meta/llama-3.3-70b-
    instruct-fp8-fast", {messages, response_format})` for the structured
    extraction itself.
  - **The one real trade-off, faced head-on rather than glossed over**:
    Claude's forced tool-use with `strict: true` guaranteed every
    returned profession/skill/qualification-type id was real, because
    the API itself enforced the schema's `enum`. Workers AI's JSON mode
    on an open-weight model doesn't come with that same guarantee. Built
    a new `sanitizeParsed()` function that replaces the guarantee
    explicitly and server-side: every id/regulator/category the model
    returns is checked against a `Set` of the real, freshly-fetched
    reference-table values (or the fixed regulator/sensitive-category
    lists) and dropped — not coerced, not guessed — if it doesn't match;
    malformed nested objects (wrong type, missing required sub-fields)
    are dropped per-entry rather than corrupting the whole parse; total
    garbage input degrades to a safe, fully-null/empty shape rather than
    throwing. This is arguably a stronger guarantee than before, since
    it's explicit, auditable code instead of trusting the model
    provider's schema-adherence claims.
  - **Verified without a live model call** (this sandbox still has no
    live Cloudflare auth, same limitation as before — `wrangler dev`
    requires real Cloudflare auth for Workers AI even locally, per
    Cloudflare's own docs: "Using Workers AI always accesses your
    Cloudflare account... even in local development"): `tsc --noEmit`
    clean, `wrangler deploy --dry-run` bundles cleanly (1521KB → 1099KB
    after dropping the Anthropic SDK, no `nodejs_compat` warning after
    removing the flag), and — since `sanitizeParsed()` is pure logic
    with no I/O — reimplemented it standalone in plain Node and ran it
    against 10 adversarial inputs (hallucinated profession/skill ids
    mixed with real ones, an invalid qualification `type_id` on an
    otherwise-valid entry, a qualification missing its required title,
    an invalid registration regulator, a valid registration, an
    employment entry missing `job_title`, invalid sensitive-category
    values mixed with real ones, a nonsense `overall_confidence` string,
    a fully empty object, and non-array/non-object garbage for every
    array field) — all 10 passed, confirming the safety net holds
    regardless of what a real model call would actually return. The
    existing frontend Playwright test (`cv-import-check.js`, unchanged
    since the frontend contract — the `parsed` JSON's field names —
    didn't change) was re-run and still passes end-to-end.
  - Committed and pushed to the branch. Not yet its own PR — will fold
    into whichever PR comes next unless asked to ship separately.
- **PR #16 merged** (squash into `main`, `mergeable_state` confirmed
  `clean`), the user asked directly for the merge. CI deploy run #17
  (https://github.com/genesysc/icare/actions/runs/33004189020)
  confirmed `success`. Branch restarted from `main` per convention.
  Directly answered a question about CQC verification the user asked in
  the same turn: it's currently fully manual (submit → pending →
  human confirms via a raw Supabase dashboard edit), and CQC's public
  API existence is unverified in any session so far — flagged rather
  than guessed at.
- **Supabase migrations mirrored to the repo, employer verification
  corrected to multi-regulator, and stage-completion email templates
  written** — three pieces of follow-up work from one founder message
  covering emails, migrations, employer verification scope, and asking
  for a status check.
  - **Migration mirroring**: fetched all 11 then-existing migrations'
    real SQL verbatim from `supabase_migrations.schema_migrations`
    (its `statements` array column holds the exact text each migration
    ran) and wrote them to `supabase/migrations/<version>_<name>.sql`,
    matching the exact filename convention the Supabase CLI itself
    uses. Wrote migration `0001_init` directly to establish the
    pattern, then delegated the mechanical repeat-11-times fetch-and-
    write work for `0002`-`0011` to a background agent — a
    well-defined, judgment-free task, so protecting this session's own
    context for the two more involved pieces below was the right call.
    The agent completed cleanly, correctly noticed and left alone the
    `0012` migration (below) that hadn't existed when it was briefed,
    and flagged that instead of silently working around it.
  - **Employer verification generalised beyond CQC**: the founder's
    message pointed out two real gaps in Sprint 7's original design in
    one breath — deprioritising Northern-Ireland-specific agency
    licensing entirely ("carry them on as long as they are a UK based
    company with companies house registration"), and that CQC isn't
    universal across the UK ("Scotland's Care Inspectorate and N.
    Ireland's RQIA"). Read this as: Companies House registration is the
    real minimum bar going forward, not region-specific care-regulator
    licensing — and added Wales's CIW to the enum for completeness
    (the product is UK-wide; flagged this addition explicitly since the
    user only named three of the four home nations' regulators).
    Migration `0012_employer_verification_multi_regulator`: renamed
    `cqc_provider_id` → `regulator_reg_number` on both `employers` and
    `employer_verification_requests` (same generalised meaning, just
    correctly named), added a `care_regulator` enum (`cqc` /
    `care_inspectorate_scotland` / `rqia` / `ciw`) on both, and added
    `companies_house_no` directly on `employers` (mirroring the
    existing "current claimed value on employers, audit trail on
    requests" pattern the old `cqc_provider_id` column already used).
    `src/employers.ts`'s `POST /me/verification-requests` now requires
    `companies_house_no` and treats `regulator`/`regulator_reg_number`
    as optional-but-paired (reject if only one of the two is given).
    `employer-home.html`'s form reordered to put Companies House number
    first, added a care-regulator `<select>` with a
    registration-number field that only appears once a regulator is
    picked. **A real bug caught by re-running the Playwright suite
    against the new form**: setting the HTML `required` attribute on
    the conditionally-required registration-number field triggered the
    browser's own native constraint-validation UI, which intercepts
    form submission *before* the page's JS `submit` handler ever runs —
    meaning the custom, branded error messages (matching how every
    other form in this app validates) were silently unreachable dead
    code. Fixed by dropping the native `required` attributes and
    relying entirely on the existing JS validation path, consistent
    with the rest of the codebase. Re-verified: all 8 Playwright
    scenarios (four render states, the regulator-reveals-field toggle,
    three submit-validation paths including the newly-fixed one) pass,
    plus a 5-viewport overflow audit on the longest-content state.
  - **Stage-completion emails**: the founder pushed back specifically on
    *how* — not *whether* — CV parsing used an LLM (a separate
    conversation this session), and separately asked to "check if you
    can build and customize emails for each stage completion." Wrote
    three new templates in `src/emails/` (`candidate-profile-
    published.ts`, `employer-verification-submitted.ts`,
    `employer-verified.ts`), matching the existing
    `waitlist-welcome.ts` pattern (a typed data object in, `{subject,
    html}` out, inline-styled table-based HTML for email-client
    compatibility) and each page's own design system (candidate
    plum/teal vs. employer purple/teal). Wired the two with a genuine
    trigger point at their call sites, using the existing safe no-op
    `sendTransactionalEmail()` so nothing breaks with sending still
    off: `POST /candidates/me/publish` now emails the candidate once
    `publish_my_profile()` actually returns true, and `POST /employers/
    me/verification-requests` now emails a submission confirmation
    with the exact Companies House number and (if given) regulator
    that was recorded. `employer-verified.ts` is written but
    **deliberately not wired** — flagged rather than silently built
    as if it worked: `employers.is_verified` is only ever flipped by a
    manual Supabase dashboard edit today, with no API call behind it to
    hook a send into; firing this automatically needs either a Postgres
    database webhook or a real admin review route, a decision for the
    founder, not assumed here.
    **Genuinely tried to fill in the actual Sender.net API call** in
    `src/email.ts` (not just left the stub alone) and hit two real,
    independent blockers: the Sender MCP connector had disconnected
    mid-session (confirmed via `ToolSearch` returning no matches, and
    the disconnect notice earlier in the transcript), so the live
    account (verified domains, templates, workflows) couldn't be
    inspected; and `WebFetch` to `api.sender.net`, `www.sender.net`,
    and `developers.sender.net` all returned `EGRESS_BLOCKED` from this
    sandbox's network proxy — the same class of restriction that blocks
    `*.supabase.co` and `api.anthropic.com` elsewhere in this build.
    Did not guess Sender.net's request shape to route around this —
    that would have violated the exact "don't guess API usage, verify
    it" discipline this session has followed for Supabase RLS, Cloudflare
    Workers AI, and everything else. `src/email.ts`'s comment documents
    both blockers precisely so the next person picking this up doesn't
    waste time re-discovering them.
  - **Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly throughout. The three new email templates were
    sanity-checked directly in Node (via `npx tsx`) — confirmed each
    renders without throwing, correctly substitutes the given data, and
    the conditional regulator block in the verification-submitted email
    renders correctly both with and without a regulator present.
  - Committed and pushed to the branch. Not yet its own PR.
- **Sprint 8: chat infrastructure + candidate search** — the employer
  track's foundation sprint, per the user's direct instruction to start
  it. Built on Workers AI throughout, not the Claude API originally
  specced in `SPRINTS.md` — the founder's cost preference from the
  CV-import conversation is now a standing default, applied here without
  re-asking.
  - **Real schema check first**, same discipline as every sprint: listed
    every `public` table before assuming anything was missing, and
    found the original `candidate_search` view (from `0001_init`) had
    **no verification gate at all** — its `WHERE` clause only checked
    `is_published`, meaning any authenticated role able to query it saw
    every published candidate regardless of `is_verified_employer()`.
    This predates Sprint 8 but was latent until now, since no
    employer-facing search UI existed to exploit it. Also confirmed
    directly against `pg_policies` that `candidate_professions` and
    `candidate_skills` already had `is_verified_employer()`-gated
    read policies for employers (built ahead of this sprint,
    apparently anticipating it) while `employment_history` and
    `accounts` had none — informing the join-vs-RLS design below.
  - **Migration `0013_employer_chat_and_search`**: dropped and rebuilt
    `candidate_search` (a `CREATE OR REPLACE VIEW` can't reorder/insert
    columns before existing ones — checked `pg_depend` first to confirm
    nothing referenced the old column order before doing a clean
    drop+recreate instead). The new view adds `accounts.full_name`
    (never email/phone — those stay behind `candidate_contact` +
    shortlist consent, untouched), the candidate's current
    `employment_history` row via a `LATERAL` join, `total_experience_
    months()` (an existing function from `0001_init`, not
    reimplemented), and full `profession_ids`/`skill_ids` arrays — and,
    critically, now requires `is_verified_employer()` in its own
    `WHERE` clause, closing the gap above. Chose a view over RLS
    policies on `accounts`/`employment_history` directly: views created
    by the migration role run with that role's own table privileges
    (confirmed this is why the original view worked with zero RLS
    policies of its own), so the view's column list becomes the *only*
    exposure surface — safer and more precise than broadening RLS on
    two tables that also hold real contact/audit data. New
    `employer_chat_messages` table (RLS self-only, `ALL USING (employer_
    id = auth.uid())`) persists the conversation; a same-day follow-up
    migration `0014` added a `results_snapshot jsonb` column so a page
    reload replays real result cards, not just a count — added once it
    became clear a bare count made for a worse reload experience,
    rather than building it in from the start on spec.
  - **`src/employer-chat-guardrail.ts`** (new): the protected-
    characteristics guardrail non-negotiable #5 explicitly requires
    ("a real validation layer, not just a prompt instruction"). Three
    independent layers — structural (the tool schema has no field for
    a protected characteristic at all), a deterministic keyword/
    proximity regex check run in code before the model ever sees the
    message, and a system-prompt instruction as pure defense-in-depth.
    Wrote a 30-case test suite (Node, via `npx tsx`, no DB/model call
    needed since it's pure logic) covering all nine Equality Act 2010
    characteristics plus national origin/immigration status, and it
    caught **two real bugs** before they shipped: (1) the first version
    used strict word-adjacency (`\s+`) between a characteristic word and
    a role noun, which "female care staff preferred" slipped straight
    through (the word "care" sitting in between broke the match) — fixed
    with a bounded-proximity match (up to 3 filler words) instead; (2)
    fixing #1 by widening the match then let "people" as a trigger word
    false-block "experience working with young people" and "supporting
    older people at home" — both completely standard care-sector
    phrasing describing the *client population* a candidate works with,
    not the candidate's own age. Fixed by giving the age category its
    own narrower qualifier-word list that excludes "people/person/
    someone" entirely, rather than trying to patch the ambiguity with a
    lookaround exemption. All 30 cases pass after both fixes.
  - **`src/employer-chat.ts`** (new router, mounted at `/employers/
    chat`): `POST /` — validates the employer is verified
    (`is_verified_employer()` RPC, re-checked server-side even though
    the UI already gates on it), persists the user message, runs the
    guardrail (if blocked, the model is never called at all for that
    message), fetches the live professions/skills catalogues, calls
    Workers AI with the `search_candidates` tool definition and up to
    10 recent messages for conversational continuity (safe to replay to
    the model since assistant messages are always either a fixed
    template sentence or a plain reply, never raw candidate data), then
    either executes the deterministic Supabase query (via `.contains()`
    for profession/skill array membership, `.ilike()` for town,
    `.lte()`/`.eq()` for radius/availability) or — if the model didn't
    call the tool — returns its plain conversational reply. Tool-call
    arguments are sanitized against the live reference sets before use,
    same pattern as CV import's `sanitizeParsed()`. `GET /` replays the
    persisted thread.
  - **UI** (`src/employer-home.html`): widened `.wrap` to 720px for the
    chat card while keeping the verification card's own width pinned at
    560px (`.card { max-width: 560px; margin: 0 auto; }`) so it doesn't
    stretch oddly now that its container is wider. New chat section
    (message thread + input) shown only once `employer.is_verified`;
    result cards render name/role/location/experience/skills plus
    grade-distinct badge chips (new public `GET /badges` route, same
    pattern as `/professions`/`/skills`, feeding a `code → grade` map
    client-side) — honoring non-negotiable #2 on the employer side, not
    just the candidate dashboard where it was originally built. Removed
    the "Chat-based candidate search — coming soon" line from the
    roadmap list now that it's real; "Shortlisting & pipeline" (Sprint
    9) is the only item left.
  - **Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run`
    bundles cleanly throughout. Guardrail test suite (30 cases) run
    standalone. Full chat UI exercised with headless Chromium against
    mocked responses: unverified employers never see the chat section;
    a verified employer's persisted history (including snapshotted
    result cards) replays correctly; sending a message posts the
    correct body and renders the reply plus result cards; a guardrail
    redirect renders with zero results; a zero-result search renders
    zero cards. Re-ran the Sprint 7 verification-form suite afterward
    specifically to check the layout changes hadn't regressed it, which
    caught a third real bug: `loadChatHistory()` was the only fetch in
    the file without a `.catch()`, throwing an unhandled rejection
    whenever the request failed (visible as a stray `pageerror` in an
    unrelated Sprint 7 test run that happened to also exercise the
    verified-employer code path). Fixed by adding the same non-fatal
    `.catch()` every other fetch in this file already uses. 5-viewport
    overflow audit on the chat+results state, including a long
    candidate name, a long job title/employer, and a long user message
    — zero horizontal overflow anywhere.
  - Committed and pushed to the branch. Not yet its own PR.
- **Candidate self-expression posts (same day, 2026-08-26, following a
  founder question about how "the totality of a candidate's identity" —
  opinions, stories, experiences — would be searchable).** See the
  "⚠️ Correction" note under "Product direction" above for the consent-model
  decision (open by default, superseding the original per-post-consent
  brief — explicit founder confirmation, not assumed).
  - Migration `0015`: `candidate_posts` (candidate-owned, RLS self-manage
    via `candidate_posts_self`), `candidate_post_search` view (same
    bypass-RLS-via-view pattern as `candidate_search`: published, not
    flagged, candidate published, `is_verified_employer()`), and
    `flag_candidate_post()` — a security-definer RPC so a verified
    employer can report a post without any direct UPDATE grant on the
    table (RLS blocks that entirely; only the owning candidate can write
    their own row).
  - `src/candidates.ts`: `GET/POST/PATCH/DELETE /me/posts`, matching the
    existing CRUD field-list convention. `src/employers.ts`:
    `POST /posts/:id/report` — thin pass-through to the RPC.
  - `src/employer-chat.ts`: `search_candidates` gained an optional
    `post_topic` field. Post matching runs as its own deterministic
    `ilike` query against `candidate_post_search` **before** the
    candidate_search query, then intersects via `.in("id", ...)` — doing
    it the other way round (filtering only within whatever 25 candidates
    candidate_search happened to return first) would silently miss
    relevant candidates whenever `post_topic` was the only real filter
    given. A new stage 3 was added after the existing two: for up to 5
    matched candidates, one **isolated** Workers AI call per candidate
    (that candidate's post text only, never another candidate's data, no
    comparison across candidates) produces a short factual, non-evaluative
    summary — falls back to a deterministic truncated excerpt if the call
    errors. This keeps non-negotiable #5 ("descriptive, not evaluative")
    true by the same structural argument as the rest of Sprint 8: the
    model that ever sees a post is never shown more than one candidate at
    a time, so there is nothing for it to rank or compare even if
    instructed to. `checkProtectedCharacteristics()` needed no change —
    it runs on the employer's raw message before any tool argument exists,
    so "find someone who posted about being pregnant" is already blocked
    exactly like the structured-field version of the same request.
  - `src/dashboard.html`: new "Your posts" card — compose form (optional
    title, body up to 8000 chars, live character count), a one-line
    confidentiality reminder shown at compose time ("don't name or make
    identifiable any patient, service user, colleague, or employer" —
    care workers are independently bound by their own professional
    conduct rules here; this is a nudge, not a filter, matching the
    founder's "no topic restriction" instruction), and a list of the
    candidate's own posts with delete, showing a "Reported — under
    review" state instead of delete once flagged.
  - `src/employer-home.html`: result cards now show a `post_excerpt` block
    (quoted, italic) with a "Report this post" action wired to the new
    RPC-backed route.
  - Tested: `tsc --noEmit` + `wrangler deploy --dry-run` clean. Headless
    Chromium smoke tests for both new UI surfaces (posting, deleting, a
    flagged post rendering its review state on the candidate side;
    post-excerpt + report action on the employer side, including the
    button's disabled/confirmed state after a successful report) — all
    passed on the first pass, no bugs found this time. 2-viewport
    (375/1920) overflow check on the new posts card with a long title and
    a long body — zero overflow.
  - Committed and pushed to the branch. Not yet its own PR.
- **Sprint 9 (partial): shortlist + fixed pipeline via chat, plus two new
  search filters (same day, 2026-08-26)** — triggered by a founder
  walkthrough of the intended flow ("found 42 people... shortlist 10 for
  me... they should appear in iRecruit").
  - Migration `0016`: `shortlists` gained `stage` (text + check
    constraint, not a native enum — founder asked for "provisions to add
    more stages later," which a constraint swap serves better than
    `ALTER TYPE ... ADD VALUE`) and `stage_updated_at`; a
    `(employer_id, candidate_id)` unique constraint so "shortlist 10" is
    safely re-runnable without creating duplicate rows; a new
    `shortlists_employer_update` RLS policy (employers had INSERT+SELECT
    from Sprint 6 hardening but no UPDATE policy at all — needed for
    stage moves). `candidate_search` gained `qualification_type_ids`
    (array, excludes `rejected`-status quals) and `order by c.id` for
    deterministic result ordering — "shortlist the first 10" needs a
    stable order across repeated calls, not whatever an unordered query
    happens to return.
  - **Consent model confirmed before building**: the founder's own
    example ("shortlist 10 for me") is a count, not named individuals —
    non-negotiable #5 means the AI can't pick "the best 10." Asked
    directly rather than guessing: confirmed "first N in result order,"
    deterministic and non-evaluative, over an extra confirm-first round
    trip. Also confirmed the fixed pipeline stages already speced in
    `SPRINTS.md` (shortlisted/interview/offer/hired/rejected) were right,
    with the founder explicitly wanting room to add more later.
  - `src/employer-chat.ts`: three new tools alongside `search_candidates`.
    `shortlist_candidates` (count or `all`) reads the most recent
    assistant message with a non-null `results_snapshot`, takes the
    first N ids, upserts into `shortlists` with `ignoreDuplicates: true`
    (skips already-shortlisted candidates rather than resetting their
    stage back to `shortlisted`). `move_candidate_stage` and
    `get_pipeline_status` operate on a fresh per-request pipeline fetch,
    included in the system prompt as `candidate_id: name (stage)` so the
    model can resolve "move Sarah to interview" — `move_candidate_stage`
    still validates the candidate_id against the real pipeline set
    server-side before writing, same defense-in-depth pattern as every
    other tool call in this file. All replies for all three tools are
    fixed templates, same as `search_candidates` — no path for the model
    to add evaluative commentary about a candidate it just moved.
    `search_candidates` gained `min_experience_years` (`.gte()` on the
    already-computed `experience_months`) and `qualification_type_id`
    (validated against the real `qualification_types` table, matching
    the founder's own example: `nvq2`/`nvq3` are literally labeled "NVQ /
    Diploma L2/L3 Health & Social Care" in the live data — checked before
    assuming it existed). The zero-result/found-N reply templates were
    extended to hint at shortlisting and the new filters.
  - `src/employers.ts`: new `GET /pipeline` — a read-only supporting view
    (chat remains the primary way to act on the pipeline; this is just so
    the employer can see what the chat commands built), joining
    `shortlists` with `candidate_search` for the same fields already
    shown pre-shortlist.
  - `src/employer-home.html`: new "iRecruit" pipeline card, grouped by
    stage, refreshed on load and after every chat send (since a chat
    message might have just shortlisted or moved someone). Removed the
    now-shipped "Shortlisting & pipeline" roadmap placeholder (and its
    now-dead `.coming-list`/`.coming-item*` CSS) from the verification
    card.
  - Tested: `tsc --noEmit` + `wrangler deploy --dry-run` clean. Headless
    Chromium smoke tests: pipeline renders grouped/counted correctly
    across three candidates in two stages, empty-pipeline state, and a
    chat send correctly triggers a pipeline refetch. 2-viewport
    (375/1920) overflow check with a long name/role/employer combination
    — zero overflow.
  - Committed and pushed to the branch. Not yet its own PR.
- **Sprints 9 (remainder), 10, and 11 (same day, 2026-08-26)** — on direct
  founder instruction to "run the remaining sprints." Closes out the
  employer track's roadmap in `SPRINTS.md` short of Sprint 12
  (iCompliance, explicitly not scheduled, deliberately left alone) and
  video interviews (a separate later initiative).
  - **Sprint 9 remainder — candidate consent flow.** Migration `0017`:
    `set_shortlist_consent(employer_id, consent)` — security-definer RPC,
    same "one narrow audited action" pattern as `flag_candidate_post`,
    since RLS can't restrict to a single column and a broad UPDATE policy
    would've also let a candidate rewrite `employer_id`/`created_at` on
    their own row. Revocable, matching `dbs_records.consent_to_check`'s
    philosophy. Migration `0018`: candidates had no read access to
    `employers` at all (`employers_self` was the only policy) — added a
    narrow policy scoped to only employers who've actually shortlisted
    that candidate, so `dashboard.html`'s new "Employer interest" card can
    show who to consider consenting to. `src/candidates.ts`:
    `GET /me/shortlists`, `POST /me/shortlists/:employerId/consent`.
    Video upload didn't exist at all before this (`candidates.
    intro_video_path` sat unused since `0001_init`) — added
    `POST/GET/DELETE /me/video`, mirroring the existing photo routes
    exactly. Employer side: `GET /employers/candidates/:id/{photo,video,
    cv}`, gated by an explicit `shortlistConsented()` check (R2 has no RLS
    of its own) — CV additionally goes through `cv_imports`' pre-existing
    `cv_read_shortlisted` RLS policy as a second, independent check on the
    same condition. Frontend: buttons, not plain `<a href>` links — this
    app's auth is Bearer-token-in-header via `icareAuthFetch`, so a plain
    anchor navigation would send no Authorization header and 401. Opens a
    blank window synchronously inside the click handler, then navigates it
    once the authenticated fetch resolves a blob — doing the `window.open`
    only inside the `.then()` gets silently blocked by stricter popup
    blockers since it's no longer a direct result of the user gesture.
  - **Sprint 10 — `who_is_summary`.** Checked `pg_policy` directly before
    designing anything: `employment_history` and `qualifications` had **no
    employer-facing RLS policy at all** (candidate-self only) — unlike
    `candidate_professions`/`candidate_skills` (published-gated) or
    `registrations`/`dbs_records`/`candidate_contact` (shortlist+consent-
    gated). Rather than bolt RLS onto five different tables for one
    feature, migration `0019` adds a single security-definer
    `get_candidate_dossier()` RPC, gated at shortlist+consent (the richer-
    data gate, matching photo/video/CV, not the looser published-only
    gate). Deliberately excludes candidate posts from the dossier even
    though they now exist — noted in `SPRINTS.md` as a scope decision, not
    an oversight. `SPRINTS.md` calls this tool "the sharpest edge of
    non-negotiable #5 in the whole employer product," so it got two
    independent controls instead of one: the system prompt (descriptive
    only, explicit banned phrasing), and a new
    `containsEvaluativeLanguage()` deterministic output-side scan in
    `employer-chat-guardrail.ts` — if the model's output trips it anyway,
    the reply falls back to `buildFallbackSummary()`, built only from
    structured fields, rather than shipping evaluative prose on trust
    alone. Tested standalone: 8 evaluative phrasings ("strong candidate,"
    "great fit," "highly recommend," "stands out," "not suitable," etc.)
    all correctly flagged; 6 legitimate factual candidate summaries
    (experience, quals, employment history, a verbatim self-expression
    prompt answer) all correctly passed through — zero false positives on
    the first pass.
  - **Sprint 11 — `bulk_move_stage` + a minimal dashboard piece.** The
    bulk tool takes `from_stage`/`to_stage`/optional `since_days` — a
    deterministic SQL filter (stage + how long they've been there), same
    non-evaluative-selection principle as `shortlist_candidates` — never
    the model picking who's "ready." Realized pipeline and shortlists
    were already the same concept covered by Sprint 9's iRecruit card, so
    the only genuinely missing "dashboard" piece was org profile, which
    disappeared entirely once verified (the verification form hides on
    `is_verified`, per Sprint 7). Added a small read-only "Organisation"
    summary block in its place instead of a new page — keeps the chat-
    first decision intact.
  - Tested throughout: `tsc --noEmit` + `wrangler deploy --dry-run` clean
    after every step. Headless Chromium: candidate shortlist card renders
    the shortlisting employer's name and toggles consent correctly (RPC
    call payload confirmed both directions); employer org profile shows
    once verified with correct regulator label; iRecruit pipeline media
    buttons render only for consented candidates and correctly fetch/open
    a blob. 2-viewport (375/1920) overflow checks on the shortlist card
    (long org name) and the org profile + pipeline media (long org name,
    long regulator label, long candidate/job-title/employer combination)
    — zero overflow everywhere.
  - Committed and pushed to the branch. Not yet its own PR.
- **Debugging pass over Sprints 1-5 (candidate track), same day, on direct
  founder instruction ("start debugging sprints 1-5").** No live browser/
  network access to the deployed worker from this sandbox (`curl` to
  `https://icare.icare-181.workers.dev` timed out — confirmed the egress
  block isn't scoped to `*.supabase.co` alone), so this was the same
  methodology as everything else: static cross-checks, then a live
  headless-Chromium walkthrough against mocks shaped like the real,
  current backend.
  - Static checks (all clean, no drift found): every `jsend`/`jget` call
    in `onboarding.html` cross-referenced against `candidates.ts`'s actual
    current routes and `WRITABLE_FIELDS`/`EMPLOYMENT_FIELDS`/
    `QUALIFICATION_FIELDS`/`REGISTRATION_FIELDS`/`DBS_FIELDS`; every
    `getElementById()` call cross-referenced against real HTML `id`
    attributes (Python regex diff, zero dangling references); every
    `[data-*]` selector cross-referenced the same way (a few false
    positives from dynamically-templated record-card markup, verified by
    hand, not real bugs); `renderPublishChecklist()`'s 4 conditions
    re-checked against `can_publish()`'s real SQL (`pg_get_functiondef`)
    — still an exact match, no drift since Sprint 5.
  - **Real bug found and fixed**: `onboarding.html`'s step 1 ("Basics") and
    step 3 ("Availability & logistics") `PATCH /candidates/me` handlers
    never captured the response back into the page's local `candidate`
    variable — it was only ever assigned once, at initial page load. Every
    downstream reader of that variable (`renderPublishChecklist()`,
    `completenessPercent()`, `renderReviewSummary()`) kept reading the
    stale, pre-save values for the rest of that session. Concretely: a
    brand-new candidate filling out the wizard start-to-finish in one
    sitting — the single most common real path through this product —
    would hit a false "postcode missing" / "right-to-work missing" block
    at step 11 and be unable to publish, even though both were correctly
    entered and saved minutes earlier, until they reloaded the page (which
    re-fetches `candidate` fresh and silently "fixes" it, which is likely
    why this had never been caught by any test — the headless-Chromium
    suites in Sprints 1-5 each tested individual steps/mocked states in
    isolation, never one continuous unbroken session through all 11
    steps). Fixed by assigning `candidate = result.body.candidate;` after
    both successful `PATCH` calls — the route already returns the full
    updated row (`select()` with no column list), so this is a safe full
    replacement, not a partial merge. Confirmed via a full unbroken
    11-step headless-Chromium walkthrough (fill basics → skills →
    availability → add one employment record → skip quals/regs/DBS/refs/
    prompts/photo → review → publish): checklist incorrectly blocking and
    `published: false` before the fix, checklist clear and
    `published: true` after, same script, same session, no reload.
  - `dashboard.html` checked for the same anti-pattern — clean, it never
    `PATCH`es `/candidates/me` at all (all edits route back into the
    wizard), so there's no in-page mutation for its `candidate` variable
    to go stale against.
  - Committed and pushed to the branch. Not yet its own PR.
- **Debugging pass continued into Sprints 6-8 (employer track), same
  session.** `employer-sign-in.html`, `verify.html`'s shared role-hint/
  redirect logic, and `employer-home.html`'s verification-submit flow all
  checked clean — the verification form specifically does NOT have the
  Sprint 1-5 staleness bug's pattern, since it always calls
  `loadVerification()` (a full fresh `GET /employers/me` re-render) after
  a successful submit rather than hand-patching local state. Confirmed
  live via an unbroken session: unverified → submit → (server-side flip,
  matching how review actually works) → reload → chat/pipeline/org-
  profile all correctly gated on the real `is_verified`.
  - **Real bug found and fixed**: `.chat-msg-guardrail` (the amber
    warning style for a protected-characteristics-guardrail redirect) was
    defined in CSS but never actually applied anywhere in the JS — a
    blocked message rendered as a plain, visually-identical assistant
    reply, silently losing the "this was blocked for compliance reasons"
    visual distinction the styling was clearly built for. Root cause: the
    guardrail-blocked branch of `POST /employers/chat` never told the
    frontend a message was a guardrail block at all — no such marker
    existed in the API response or in what `GET /employers/chat` (history)
    returned. Fixed by stamping `tool_call: { blocked: true }` on the
    saved message (mirrors this codebase's existing tool_call-as-metadata
    convention) — returned live as `blocked: true` in the POST response,
    and now selected by `GET /employers/chat` for history replay — with
    `appendChatMessage()` taking a new `blocked` param that adds the CSS
    class. Verified both paths live: a fresh guardrail-triggered send and
    a page-reload history replay both now render with the intended amber
    styling.
  - **Noted, not fixed (cosmetic, not a bug)**: `onboarding.html` has
    three genuinely dead CSS classes (`.holding`, `.soon-tag`,
    `.review-item-detail` + its textarea rule) — leftover from Sprint 2's
    original "rest of the wizard — coming soon" holding screen, superseded
    once Sprints 3-5 filled out the full 11 steps. Nothing references them
    in markup or JS; harmless, just unused weight. Left alone since this
    was a debugging pass, not a cleanup one — flagging in case a future
    pass wants to remove them.

- **2026-08-28: Custom domain connected.** User purchased `icareltd.com`
  (registrar stays GoDaddy) and moved DNS to Cloudflare — confirmed live
  via a direct `dns.resolveNs()` lookup from this sandbox (Node, no
  external DNS tool available):  nameservers are
  `chan.ns.cloudflare.com` / `jermaine.ns.cloudflare.com`. Restarted this
  branch from `origin/main` first (prior PR #19 had already merged).
  Added `routes` to `wrangler.jsonc` — `icareltd.com` and
  `www.icareltd.com`, both `custom_domain: true` — pointing the existing
  `icare` Worker at the domain (one Worker serves both landing page and
  app — see the landing-page correction below). Validated with
  `wrangler deploy --dry-run`, then opened and merged PR #20. Deploy
  failed twice before going green: (1) the `CLOUDFLARE_API_TOKEN` GitHub
  secret lacked Zone-scoped `Workers Routes: Edit` (+ `Zone: Read`)
  permission — account-level `Workers Scripts: Edit` alone was enough for
  the original no-routes deploy but not for Custom Domain creation; user
  fixed the token's permissions (after one false start editing the wrong
  token). (2) Two leftover DNS records survived Cloudflare's GoDaddy
  import scan — an A record on the root and one on `www` — both being
  externally-managed records blocked Custom Domain creation
  (`[code: 100117]`) until the user deleted them from the Cloudflare DNS
  records page. Confirmed live: `deploy.yml` run succeeded (`conclusion:
  success`) after the third `workflow_dispatch` retrigger. This sandbox
  still can't reach the deployed Worker directly to double-check
  end-to-end (no network egress, same restriction noted throughout this
  doc) — CI's own success signal is the confirmation here. User also set
  up `info@icareltd.com` on Zoho Mail this
  session (MX/SPF/DKIM records talked through, added to the Cloudflare
  zone by the user directly — not done via any tool here). Confirmed
  with the user: Sender.net remains the intended SMTP relay for outbound
  mail, still parked pending Sender.net API access (see "Not started
  yet" below) — domain is no longer the blocker there, Sender.net
  account/API access is.

- **2026-08-28: New landing page live (PR #21).** User supplied a new
  landing page design (purple/teal palette, invite-deck hero,
  verification-badge explainer, "what we will never do" section) to
  replace the previous waitlist page. Swapped in `src/landing.html`
  keeping every visual detail of the new design; the new design's "Join
  the waiting list" CTA in the final section had no form behind it
  (just `<a href="#">`) — added a real `<form id="waitlist-form">`
  restyled to the new dark final-section palette, using the same proven
  submit logic as the page it replaced: `POST /waitlist`, live
  `GET /waitlist/count`, `already_joined` handling, error states.
  Verified directly against live Supabase schema (not assumed) that the
  `waitlist` table and `waitlist_count` RPC already match what
  `src/waitlist.ts` expects — no backend changes needed. Tested in a
  headless browser against mocked API responses: successful signup
  (correct POST body, form hides, success panel shows, counter
  increments), `already_joined` (status message, form stays visible),
  400 error (message surfaced, button re-enabled), and empty-field
  submit (blocked client-side by native `required`, no request sent).
  `wrangler deploy --dry-run` and `tsc --noEmit` both clean before
  pushing. PR #21 merged, `deploy.yml` confirmed `conclusion: success`.
  User said they'll pick the Sender.net email-testing work back up
  later — not resumed this session past this point.

- **2026-08-28/29: B2B recruitment workflow handover + dossier v2 mockup
  received and filed — planning material, no code changes.** User uploaded
  two new reference documents, saved into the repo (not just summarized
  here, unlike earlier session docs) since they're substantial enough to
  need direct reference later:
  - `docs/iCare_B2B_Recruitment_Workflow_Handover.md` — addendum to
    `HANDOVER.md` and `iCare_Group_Strategy_Handover.md`, covering the
    employer-side search → bookmark → invite → interview flow in full.
    Explicitly **not yet merged into `HANDOVER.md`** — the doc itself
    says that merge should happen "once the employer-side build actually
    starts," and this project is still candidate-side-first. Key
    decisions captured, none built yet:
    - Full workflow: NL prompt → count + summary (chat is search-only,
      never renders scrollable results itself) → separate card/list
      browse UI, neutral non-ranked sort → **two distinct save actions**
      (private Bookmark vs. commitment-triggering Send Invite) → invite
      → candidate Interested/Not interested (binary, no partial states)
      → on accept, full profile unlocks *scoped to that job's pipeline
      only* → Decline or Invite to Interview → async self-scheduled
      video interview (transcribed/summarised for time, explicitly
      **not scored/ranked** — extends the existing no-AI-scoring
      non-negotiable to video) → next stage TBD.
    - **Search exclusion is scoped to (company × job), not company-wide**,
      and only triggers on Send Invite, never Bookmark. Rejection is not
      permanent suppression — candidate returns to that company's
      searchable pool with a visible history flag. The one true permanent
      block is candidate-initiated "do not contact me again."
    - **New `jobs` module, required before any invite can be sent** — Send
      Invite is hard-gated on a job record existing (no free-text
      one-off-hire fallback, by design, for GDPR/Conduct Regs
      auditability). Same propose/confirm split as the CV parser: AI
      drafts the narrative body, employer explicitly confirms all
      structured fields (title, location, pay, hours, contract type,
      notice period, quals, H&S risks). New **mandatory three-state
      sponsorship field** (no sponsorship / can sponsor an existing
      Health & Care Worker visa transfer / can sponsor a new applicant) —
      option 3 must be platform-*enforced* as unselectable for Care
      Worker and Senior Care Worker job classifications specifically, not
      left to employer honesty. Pipelines scope to jobs, not companies —
      a candidate can legitimately sit in more than one pipeline at the
      same company at once. New entities implied: `jobs`,
      `job_pipelines`/`pipeline_candidates`, `bookmarks`, `invites`
      (must snapshot job details at send-time, not just FK — so a later
      pay/hours edit can't retroactively change what was consented to),
      `profile_summaries`, `interviews`.
    - **New non-negotiable, on par with the existing list: profile access
      is pipeline-scoped and revocable, never a standing grant.** Full
      profile access granted on candidate acceptance ties to that
      specific job pipeline's lifetime — closes/rejects/withdraws →
      access actively revokes, candidate drops back to the standard
      gated view for that employer. Implementation implication flagged
      explicitly: access checks must be "is there a currently-active
      pipeline," not "was access ever granted."
    - **Two separate, visually distinct AI summaries** shown to employers
      (never blended): factual (pulled directly from profile data, no
      interpretation) and descriptive-character (drawn only from
      employer-consented posts, strictly descriptive per the existing
      evaluative-language ban — doc gives a worked good/bad example pair).
      Both **generate once, at invite acceptance, frozen for that
      pipeline's lifetime** even if the candidate's live profile changes
      — a fresh pipeline gets a fresh generation.
    - **DBS verification — three-state model, exact copy specified:**
      "Not Yet Verified" (default — cert number + upload on file, pending)
      → "Current — no new information" (confirmed via DBS Update Service)
      → "New information reported" (flagged, distinct urgent state, own
      red treatment). Explicit and load-bearing: a certificate number
      plus an uploaded scan is **never** sufficient to claim verification
      (matches the existing non-negotiable) — the only legitimate
      mechanism is an online DBS Update Service status check, and even
      that has an unresolved gap (DBS's own guidance wants the *original
      physical certificate* viewed too, which doesn't have a clean answer
      for a remote-first platform — flagged for legal input, not decided).
      Whether the confirmed-state check is a real Update Service API
      integration vs. manual staff portal lookups is also unresolved,
      with real scaling implications either way.
    - Referee consent is flagged as a real open gap, not an assumed-safe
      default: a nominated referee hasn't agreed to anything, and their
      name/relationship being shown to an employer is third-party
      personal data under UK GDPR that needs its own consent design,
      separate from the candidate's own consent framework.
  - `docs/mockups/candidate-profile-dossier-v2.html` — static design
    mockup (not wired to any route, not imported anywhere — deliberately
    kept out of `src/` so it can't accidentally get bundled/served as a
    live page) of the employer-facing full-profile "dossier" view once a
    candidate accepts an invite. Three-column desktop-first layout
    (recruiters on large monitors, explicitly not a mobile priority for
    this screen): sticky left ID column (photo in a "verification scan"
    ring, trust-grade badges as a status-light readout, a standalone
    non-badge DBS status element per the three-state model above,
    deliberately visually separated from the four-tier
    Verified/Evidenced/Derived/Declared badge system given the
    safeguarding stakes); middle column with References (nominated
    referees, contact details withheld until a reference request is
    formally sent — the placeholder safeguard for the unresolved referee-
    consent question), Employment history (new `employment_history`
    entity, timeline view), Qualifications; right column with the
    descriptive-summary quote, a Media grid (uploaded photos/video,
    new), and consented Posts. Three-typeface system (Libre Caslon Text
    reserved for the candidate's name + descriptive quote only, Courier
    Prime for paper-sheet body content, Space Grotesk for dark-chrome UI)
    — branding/exact colours not yet reconciled with the live iCare
    brand system, explicitly a layout/density exploration pass, not a
    final build target.
  - Both files copied as-is into the repo (previous session-upload docs
    like `LANDING_PAGE_COPY.md` and the Group Strategy handover were only
    ever summarized into `HANDOVER.md`/this file, never saved as raw
    files — this is the first time raw reference docs have been
    committed, per this session's explicit request).
  - **Nothing in `src/` changed.** No `jobs`/`pipelines`/`bookmarks`/
    `invites` tables exist yet, no employer-side UI for any of this workflow
    exists yet. This is planning material for a future B2B-workflow build
    phase, consistent with the project remaining candidate-side-first per
    the existing non-negotiables. Don't start building against this
    without the user explicitly kicking off that phase — several pieces
    (sponsorship field copy, DBS mechanism, referee consent model) are
    explicitly flagged in the source doc as needing legal sign-off before
    they're build-ready, not just engineering-ready.

## Not started yet
- ~~Employer-side API (profile, verification-request flow, browsing
  published candidates, shortlisting, pipeline, consent-gated media, "who
  is X" summaries, bulk pipeline actions)~~ — Sprints 6-11 all shipped
  2026-08-26, closing the employer track short of Sprint 12 (iCompliance,
  not scheduled) and video interviews (separate later initiative). See
  "Done" above for Sprints 9's remainder/10/11.
- ~~Candidate self-expression posts~~ — shipped this session (see "Done"
  below and the "⚠️ Correction" note under "Product direction" above).
  Not built: a peer-facing feed (posts are only ever candidate-authored/
  employer-searchable right now, no "visible to other candidates" surface
  exists) — not asked for, not started.
- **Supabase email template fix** — the "Magic Link" template needs to
  reference `{{ .Token }}` for `verify-code` to work at all. Manual
  Dashboard step, not yet done (see Stack section). Untested end-to-end
  until this is done — the code is deployed but a real OTP flow hasn't
  been verified against a live inbox yet.
- Candidate paid "boost" feature — will not be built. (Was previously
  listed as blocked-on-legal; now settled as a hard no.)
- Employer-facing landing page — separate piece of work, not started.
- A real signed-in app UI (dashboard, profile editor, etc.) — nothing
  exists yet for a user to land on after authenticating via `/auth/*`.
  The old landing page draft stashed a session in `localStorage` for this;
  the new waitlist-first page doesn't authenticate anyone yet, so that's
  moot until there's a real post-launch flow.
- Employer verification review flow (`employer_verification_requests`,
  `is_verified`) — who reviews these and how is undecided.
- ~~Custom domain for iCare~~ — resolved 2026-08-28, see "Done" above.
  `icareltd.com` and `www.icareltd.com` are both live Custom Domains on
  the `icare` Worker — confirmed via a successful `deploy.yml` run
  (PR #20 merged, two follow-up fixes needed: a Cloudflare API token
  permissions gap, then two leftover GoDaddy DNS records on the root and
  `www` hostnames blocking Custom Domain creation — both resolved by the
  user, deploy succeeded on the third retry).
- ~~No dedicated marketing landing page for `icareltd.com`~~ — this was
  wrong, corrected same day: `src/landing.html` already exists and is
  already served at `/` (see the "old landing page draft"/"new
  waitlist-first page" note just above — this doc already had it right
  there, the domain-item edit earlier today just contradicted it).
  `icareltd.com` is now live showing this real landing page, not the
  candidate app.
- Auth-email templates (signup confirmation, magic link/OTP, invite) —
  not designed or written yet. The domain blocker is cleared; still
  blocked on Sender.net API access (see below). (No password reset
  template needed — there are no passwords.)
- Sender.net API integration itself — `src/email.ts` has a documented
  stub but the actual transactional-send API call was never looked up/
  written, since sending is blocked on the domain anyway.

## 2026-08-30 — Wireframe review links + Next.js/workflow reference docs filed, reconciliation flagged

Founder uploaded `jobseeker-wireframes.html` and `employer-wireframes.html`
(the candidate-side icareltd.com and employer-side iRecruit click-through
wireframes referenced throughout this doc and HANDOVER.md) and asked for
separate, non-live testing links to review them visually and check the
fields. Published both as private Claude Artifacts (not part of this repo,
not deployed anywhere) — a sitemap-nav'd click-through of every screen on
each side, verbatim from the uploaded HTML (no redesign — these were
already fully art-directed, so the job was publishing them faithfully, not
improving them). Links given directly to the founder in chat, not recorded
here since they're ephemeral to this session.

Founder then uploaded four more documents and asked that they be read,
stored, and folded into `HANDOVER.md`/`PROGRESS.md`:

- `iCare_Group_Strategy_Handover.md` (27 Aug 2026) — brand architecture
  (iRecruit umbrella + candidate-facing verticals) and B2B/B2C pricing,
  most of it new detail beyond what HANDOVER.md §12 already had (full
  pricing tables for in-house/agency tiers, white-label status).
- `iCare_B2B_Recruitment_Workflow_Handover.md` — already existed in
  `docs/` from a prior PR (6557f53); confirmed byte-identical, nothing new
  to store, but its content is now cross-referenced properly in
  HANDOVER.md §14 rather than sitting unlinked.
- A newer, fuller `handover.md` for the **separate Next.js candidate-side
  build** — stored as `docs/iCare_NextJS_Candidate_Track_Handover.md`
  (distinct name from this repo's own `HANDOVER.md` to avoid confusion).
  This is a more current version of the "earlier Next.js build" handover
  this repo's own HANDOVER.md §1/§3 already referenced fragments of.
- `candidate-profile-dossier-v2.html` — also already existed in
  `docs/mockups/` from the same prior PR; confirmed byte-identical.

All four (two new, two already-present-and-confirmed-identical) are now
under `docs/` — reference material, not wired into the Worker.

Mid-session, the founder separately pushed the actual **Next.js/Tailwind
source code** for the candidate-side reference build straight to `main`
(commit `12f0b2c`, outside any PR) at
`docs/icare-jobseeker-app-code/icare-jobseeker-app/` — 28 files (`lib/
types.ts`, `app/*/page.tsx`, `components/**/*.tsx`). Fast-forward merged
into this session's branch. Read all of it: wireframe-fidelity, all mock
data, no Supabase wiring, no auth, only onboarding step 3 fully built
(steps 1/2/4–7 are placeholders). `lib/types.ts` hardcodes the same
compliance-locked values already enforced in this repo's own schema/routes
(three DBS strings, the five always-hidden-pre-acceptance fields, six
fixed decline reasons) — independently consistent with this repo's
non-negotiables, just in a different stack.

**Found, on reading the workflow spec against what's actually shipped
here**: the employer-side mechanics in the new workflow doc/wireframes/
`lib/types.ts` diverge materially from Sprints 6–11 as built in this repo
— different pipeline stage names (six-stage `shortlisted/invited_for_
interview/pending_interview_result/successful/rejected/onboarding` vs.
this repo's `shortlisted/interview/offer/hired/rejected`), a Bookmark-vs-
Invite distinction this repo doesn't have (one `shortlist_candidates` tool
does what the spec now splits into two actions), a `jobs` module the spec
requires as a hard gate on sending any invite (doesn't exist here — Sprint
scoping had explicitly assumed "no job postings" meant no job entity at
all, which the new spec clarifies isn't the same thing: no *candidate-
facing* postings, but an internal, never-public job record is required),
and a scoped/revocable/frozen-at-acceptance profile-access model
materially stronger than the current boolean `set_shortlist_consent()`.
Wrote all of this up as HANDOVER.md §14, with a comparison table and five
concrete open items, rather than silently reconciling or silently building
against the newer spec — this is a genuine "which spec wins" architecture
question (candidate side now built in two stacks; employer-side pipeline
naming disagrees across three independent documents that all *agree with
each other* but not with what's live) that only the founder can resolve,
not something to guess past. No employer-track code touched this session.

Founder then confirmed the direction via `AskUserQuestion`: **migrate now**,
with the six-stage mapping `interview → invited_for_interview`, `offer →
pending_interview_result`, `hired → successful` (`shortlisted`/`rejected`
unchanged, `onboarding` new). Sequenced the reconciliation as five sprints
in `SPRINTS.md` (13–17, dependency-ordered, one PR per sprint per this
repo's usual convention rather than one giant migration) and built the
first one this session.

**Sprint 13 (Jobs module) shipped.** Read `shortlists`'/`employers`' real
schema and RLS conventions first (`*_self` policy pattern, text+check
constraints instead of native enums for extensible fixed lists, the CV
parser's propose/confirm pattern) rather than inventing new conventions.
Migration `0020_jobs` (applied via `apply_migration` against the real
`care-register` project, then mirrored to `supabase/migrations/` per this
repo's archive convention — see HANDOVER.md §4): new `jobs` table,
employer-owned, never public/candidate-facing (doesn't reopen "no job
postings" — see HANDOVER.md §14). Structured fields are explicit employer
input; `description_body` is the one AI-drafted field. Mandatory 3-state
`sponsorship_offered` (none / can-sponsor-existing-visa-holder-switching /
can-sponsor-new-applicant) — the third state is blocked at the DB layer
(`jobs_sponsorship_restricted_roles` check) for `care_assistant`/
`senior_carer` (this schema's ids for what non-negotiable #8 calls Care
Worker/Senior Care Worker), not left to employer honesty, same standard
the badge/DBS non-negotiables already hold the app to.

New `src/jobs.ts`, mounted at `/employers/jobs`: `POST /draft` (Workers
AI drafts `description_body` from title/location/hours/pay — plain-text
completion, no JSON-mode needed for one free-text field, unlike the CV
parser's multi-field extraction), `POST /`, `GET /`, `GET /:id`,
`PATCH /:id` (blocked once closed), `PATCH /:id/close`.
`validateJobInput()` duplicates the DB constraint as a friendly 400 —
same belt-and-braces pattern as `sanitizeParsed()` in `candidates.ts`
rather than relying solely on a raw Postgres constraint-violation error
reaching the client.

**Verification, given this sandbox still can't reach Supabase from
`wrangler dev`**: `get_advisors` (security) run immediately after the
migration — no new findings attributable to `jobs`, only pre-existing
ones. Then tested directly against the real schema via `execute_sql`: a
`new_applicant` + `senior_carer` insert correctly rejected by the check
constraint (error text confirmed the right constraint name), a
`transitional_switch_only` + `senior_carer` insert correctly succeeded,
test row deleted, `select count(*) from jobs` confirmed back at 0 — same
insert-then-delete-then-recount pattern this doc already used to verify
the `hiring_for`/hiring_for check constraint back in the employer landing
page work. `npm install` (fresh checkout, no `node_modules` yet this
session), `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
cleanly (1167 KiB / 239 KiB gzip).

## 2026-08-30 (same day, continued) — Sprint 14: Bookmark/Send Invite split + six-stage pipeline

User confirmed the earlier "read the uploaded jobs code" message actually
meant continue building, not just report back — asked to "go on and
finish." Picked up Sprint 14 directly from `SPRINTS.md`'s existing scope.

**Migration `0021_bookmarks_and_six_stage_pipeline`** (applied, mirrored):
new `bookmarks` table (employer-owned, deliberately **no candidate-read
RLS policy at all** — that omission is the actual enforcement of "a
candidate is never told they've been bookmarked," not just a UI choice);
`shortlists` gains `job_id` (nullable — old rows predate the jobs module)
and `job_snapshot` jsonb (same pattern as `employer_chat_messages.
results_snapshot`); `shortlists.stage`'s check constraint migrated from
the five-value set to the six-stage set, per the founder-confirmed
mapping recorded in HANDOVER.md §14.

**Real bug found while writing the migration, not anticipated in
`SPRINTS.md`'s plan**: queried `shortlists`' actual constraints
(`pg_constraint`) before writing the send_invite insert logic, rather
than assuming, and found **two** separate unique constraints on
`(employer_id, candidate_id)` — one inline from `0001_init`, one
re-declared in `0016`. Both predate the jobs module and only ever
contemplated one pipeline per employer/candidate pair. Under this
constraint, a candidate invited to a second job at the same employer
would hit a unique-violation — directly breaking the workflow handover's
own stated requirement ("the same candidate can legitimately sit in more
than one pipeline at once for the same company... for two different open
roles"). Fixed with a second migration, `0022_shortlists_unique_per_job`,
dropping both old constraints and adding one on `(employer_id,
candidate_id, job_id)`. Caught this by reading the real schema before
building against it, the same discipline this repo has used throughout —
would have shipped a real, employer-visible bug otherwise (an employer
trying to invite an already-shortlisted candidate to a second role would
just get a opaque 23505 error).

**`src/employer-chat.ts` rewritten**: `shortlist_candidates` split into
`bookmark_candidates` (private, own table, no job) and `send_invite`
(requires `job_id`, resolved against a new active-jobs catalogue added to
the system prompt — same "never trust a model-supplied id without
checking it against real reference data" pattern already used for
profession/skill/qualification ids — snapshots the job onto the invite).
`move_candidate_stage` re-keyed from `candidate_id` to `pipeline_id` (the
`shortlists` row's own id) — a second real correctness issue found while
building, not in the original plan: once a candidate can hold multiple
pipelines with one employer, `candidate_id` alone can no longer address a
single pipeline entry unambiguously; the old handler would have silently
updated whichever row `.eq("candidate_id", ...)` matched, which is wrong
the moment two exist. `get_pipeline_status`/`bulk_move_stage` moved to
the six-stage set with human-readable labels (`PIPELINE_STAGE_LABEL`).

**Supporting reads updated to match**: `src/candidates.ts`'s `/me/
shortlists` and `src/employers.ts`'s `/pipeline` both now select
`job_id`/`job_snapshot` and surface a job title (the only thing that
distinguishes two pipelines for the same candidate now); new `GET
/employers/bookmarks` + `DELETE /employers/bookmarks/:candidateId`.
`dashboard.html` (candidate) and `employer-home.html` (employer) — both
static, no-shared-import HTML pages — had their own hardcoded five-stage
label maps and pipeline/shortlist row rendering; updated both to the
six-stage labels and to show the job title per row, otherwise
`employer-home.html`'s `PIPELINE_STAGE_ORDER.forEach` filter would have
silently dropped any row in a stage it didn't recognise (a real,
easy-to-miss bug: not a crash, just candidates vanishing from the
employer's own pipeline view).

**Verified directly against the real schema** (this sandbox still can't
reach Supabase from `wrangler dev`): inserted two `send_invite`-shaped
rows for the *same* candidate against two *different* jobs — both
succeeded, proving the `0022` fix actually works (would have 23505'd
under the old constraint); ran a `move_candidate_stage`-shaped update by
`pipeline_id` and confirmed only the targeted row changed, the sibling
pipeline for the same candidate untouched; inserted and confirmed a
bookmark independently. Deleted all test rows (2 jobs, 2 shortlists, 1
bookmark) afterward; `shortlists`/`bookmarks`/`jobs` all confirmed back
at 0 rows. `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
cleanly (1177 KiB / 241 KiB gzip).

**Deliberately deferred, not half-built**: (company × job) search
exclusion — `search_candidates` isn't job-scoped yet, so real per-job
exclusion isn't meaningful to build until it is; flagged in `SPRINTS.md`
and `HANDOVER.md` §14 rather than faked with something that looks right
but isn't. Sprints 15–17 (profile-access rework, interview stage, dossier
UI) untouched. Not yet pushed as a PR.

## 2026-08-30 (same day, continued) — Sprint 15: Scoped, revocable, frozen-at-acceptance profile access

User said "go on and finish" after Sprint 14 landed — continued straight
into Sprint 15, the "single biggest privacy-model change" flagged in
`SPRINTS.md`'s own scope note for it.

**Migration `0023_pipeline_scoped_access_and_frozen_summaries`**: new
`shortlists.closed_at`. Two existing `SECURITY DEFINER` functions
rewritten to require it: `set_shortlist_consent()` (also re-scoped from
`(p_employer_id, p_consent)` to `(p_shortlist_id, p_consent)` — Postgres
won't let `CREATE OR REPLACE` rename a parameter even with an identical
signature, so this needed an explicit `DROP FUNCTION` first, and its
`anon` revoke from migration `0017` had to be reapplied since a fresh
`CREATE FUNCTION` resets grants to the public-executable default — caught
by testing `has_function_privilege()` directly rather than trusting the
revoke silently carried over) and `get_candidate_dossier()`. New
`profile_summaries` table: `factual` jsonb + `descriptive` text, RLS with
candidate and employer SELECT policies but **no UPDATE/DELETE policy
anywhere** — the absence is the actual "frozen, immutable audit record"
guarantee, same pattern this repo already used for `employer_verification_
requests`' append-only design.

**Real bug #1, found while writing this migration, not anticipated**:
`set_shortlist_consent()` still matched by `(employer_id, candidate_id)`
alone even after Sprint 14 made multiple pipelines per employer possible
— meaning consenting to *one* job's invite would have silently consented
(or withdrawn) *every* pipeline that candidate has with that employer.
Same bug class as Sprint 14's `move_candidate_stage` fix, just missed
there and caught now. Fixed by re-scoping to `p_shortlist_id`.

**`src/candidates.ts`**: consent route re-scoped to `/me/shortlists/:id/
consent`. On first `consent: true`, generates and freezes the profile
summary — `buildFrozenProfileSummary()` pulls factual data directly via
the candidate's own existing RLS access (no new RPC needed; considered
reusing `get_candidate_dossier()` but it's gated on being called by the
*employer* with consent, not the candidate themselves, so duplicating the
handful of `select`s in TypeScript was simpler than forking the SQL
function), then one Workers AI call over the candidate's recent
published, non-flagged posts for the descriptive text, reusing
`containsEvaluativeLanguage()` from `employer-chat-guardrail.ts` as the
same output-side check `who_is_summary` already relied on — an
evaluative descriptive summary never gets frozen into the permanent
record just because the model didn't follow the prompt once. New `POST
/me/shortlists/:id/withdraw`.

**`src/employer-chat.ts`**: `who_is_summary` re-keyed from `candidate_id`
to `pipeline_id` (same reasoning as Sprint 14's `move_candidate_stage`
fix — a candidate can have more than one pipeline with this employer, so
`candidate_id` alone is ambiguous for "which consent, which summary").
Reads the frozen `profile_summaries` row when one exists; falls back to
the original live-generation path for a pre-Sprint-15 row that was
consented before this existed, and best-effort backfills the result so
the next call reads frozen. `move_candidate_stage`/`bulk_move_stage` now
set `closed_at` when moving to Rejected and refuse to act on an
already-closed pipeline (`bulk_move_stage` also gained `.is("closed_at",
null)` on its `from_stage` match, so it can't accidentally "move" — i.e.
reopen — an already-closed row sharing that stage).

**Real bug #2, found while wiring the backfill insert**: `who_is_
summary`'s fallback insert into `profile_summaries` runs under the
*employer's* own RLS-scoped client, but only a candidate-scoped INSERT
policy existed on that table from migration `0023` — the backfill would
have silently failed RLS on every single call (not an error the user
would see, since it was wrapped `.then(() => {}, () => {})` as
"best-effort"; would just never actually persist). Fixed with a small
follow-up migration, `0024_profile_summaries_employer_insert`, adding an
employer INSERT policy scoped to exactly the three conditions `who_is_
summary` itself already checks (employer of record, candidate consented,
pipeline open) — can't be used to fabricate a summary for a
non-consented candidate.

**Real bug #3, found while auditing `employers.ts` for anything else
Sprint 14 might have broken**: `shortlistConsented()` (gates the photo/
video/CV routes) used `.maybeSingle()` keyed by `(employer_id,
candidate_id)` — which throws once a candidate has more than one
shortlist row with an employer, a state Sprint 14 made possible. Fixed
to check for any currently open (`closed_at is null`), consented row —
media access isn't job-specific, so "any" is the correct semantics, not
"a specific one." `src/jobs.ts`'s close route now cascades `closed_at`
to that job's still-open pipelines, matching the workflow handover's
third closure trigger (candidate rejected / candidate withdraws / job
closes). `dashboard.html`'s consent toggle re-keyed to the shortlist row
id and now hides entirely (with a plain "this role is closed" note)
once a pipeline closes, rather than offering a button that would just
error; `employer-home.html`'s pipeline rows do the same for the photo/
video/CV buttons.

**Verified directly against the real schema**, and for the first time
this reconciliation genuinely needed to simulate `auth.uid()` per role
rather than just insert/delete checks, since this sprint's correctness
lives inside `SECURITY DEFINER` function logic: used `select set_config
('request.jwt.claim.sub', '<uuid>', true)` to impersonate first the
candidate then the employer within the same session. Confirmed consent
granted → `get_candidate_dossier` accessible; **first attempt** at
testing the closed-pipeline path was itself a real lesson, not just a
verification step — combined the reject+close UPDATE and the subsequent
`get_candidate_dossier` denial-check in one multi-statement call, the
denial raised as expected, but that raised exception rolled back the
*entire* call including the UPDATE that was supposed to persist,
producing a false read on the next query. Redid it with the UPDATE
committed on its own first, then confirmed in separate calls: `get_
candidate_dossier` correctly denied post-close, `set_shortlist_consent`
correctly raises "This pipeline is closed" rather than silently
succeeding. All test rows (1 job, 1 shortlist) deleted afterward, all
four affected tables (`jobs`/`shortlists`/`bookmarks`/`profile_
summaries`) confirmed back at 0 rows. `get_advisors` re-run after each
migration — no new findings either time, only the same pre-existing
accepted-risk items already present before this session (e.g. several
`SECURITY DEFINER` functions remaining `anon`-executable at the grant
level despite an explicit `revoke ... from anon` — traced this down for
`set_shortlist_consent` specifically via `has_function_privilege()` and
confirmed it's a *pre-existing* gap dating to migration `0017`, not
something this session introduced: the revoke only removes the specific
grant to `anon`, not the default `PUBLIC` grant every function gets on
creation, and every function's own internal `auth.uid() is null` check is
the actual, already-relied-upon gate — flagging honestly rather than
scope-creeping into an unrelated repo-wide grants audit). `tsc --noEmit`
clean, `wrangler deploy --dry-run` bundles cleanly (1185 KiB / 243 KiB
gzip).

**Not done this session**: Sprints 16 (async video interview) and 17
(employer-facing dossier UI) — both flagged in `SPRINTS.md` as needing
their own scoping/design pass before building, not started. Employer
track reconciliation (Sprints 13–15) is now complete and pushed to
`claude/jobseeker-employer-wireframes-rc5uss`, not yet opened as a PR.

## 2026-08-31 — PR #29 opened for Sprints 13–15, wireframe-vs-live gap flagged by founder, Sprint 18 (jobseeker Invites screen) shipped

**PR #29 opened.** Updated the branch's auto-created PR with a full
title/body covering Sprints 13–15 (jobs module, bookmark/invite split,
six-stage pipeline, revocable frozen-at-acceptance access), all five
real bugs found while building, verification method, and deliberate
omissions. Subscribed to PR activity and set up a recurring 60-minute
self-check-in (`trig_01Jo9kkfKDWdSqd8czrbLFae`) — this repo's CI only
triggers on push to `main`, not on pull_request, so there's no PR-level
CI check to watch; check-ins confirm mergeable state / new comments /
merge status instead. Several check-ins fired with nothing changed
(re-armed silently, per instruction).

**Founder asked to see the jobseeker site.** Sandboxed Playwright
couldn't reach `icareltd.com` live (proxy `ERR_CONNECTION_RESET`);
worked around it by `curl`-ing the real production HTML (curl respects
the sandbox's `https_proxy` automatically) and rendering it locally via
Playwright loading a `file://` URL instead of navigating live. Sent
real landing-page screenshots, then real sign-in/onboarding/dashboard
screenshots (the latter two via fixture data injected through Playwright
route interception, since the live pages require real OTP auth that
nobody — not just this sandbox — can currently complete, because
Sender.net email sending is still a deliberate no-op).

**Founder then asked for a URL to click through and test.** Built an
interactive test harness: a `window.fetch` override (`mock-shim.js`)
providing a full in-memory mock backend (auth, reference catalogues,
candidate CRUD, DBS, prompts, badges, posts, shortlists) built from the
real API shapes and real seed data, injected into unmodified copies of
the real `sign-in.html`/`onboarding.html`/`dashboard.html`. First
attempt used a single `<iframe>` with `srcdoc` reassigned per tab click —
worked correctly (verified via DOM inspection: real positioned, styled
content) but Playwright's *screenshot capture* of it stayed blank after
a dynamic `srcdoc` swap, a CDP/headless compositing quirk specific to
this sandbox, confirmed non-functional by forcing an external viewport
resize (fixed the screenshot without changing any page code). Rebuilt
to load all three pages into three separate iframes up front (each
`srcdoc` set during initial page load, matching the one tab that always
rendered correctly) and toggle visibility instead of reassigning
`srcdoc` per click — this fixed the screenshot capture issue entirely
*and* is better UX regardless (preserves in-progress wizard state across
tab switches). Verified end-to-end: clicked through the onboarding
wizard to "Step 4 of 11 · Experience" inside the published wrapper with
zero JS errors. Published as a private Claude Artifact
(`applicant-ui-preview`) with an honest caption: real unmodified
production code, mocked backend only, file uploads disabled in the
preview, final "Publish" step won't resolve inside the artifact (switch
tabs instead).

**Founder then compared the live site against `jobseeker-wireframes.
html` directly and flagged the mismatch**: no tab-bar app shell, no
dedicated Invites/Pipelines/Network/Credentials/Visibility screens, no
consent-moment screen, Invites/Pipelines merged into one dashboard
section. Correct — Sprints 13–15 only reconciled the employer-track
*backend*; the candidate-facing HTML predates the wireframe and was
never rebuilt against it. Said so plainly rather than downplaying it,
laid out the concrete screen-by-screen gap, and asked whether to start
on the frontend.

**Founder said to start.** Shipped Sprint 18 (see `SPRINTS.md` for full
detail): `src/invites.html`, the wireframe's own "most important
screen" — Invites list + invite-detail consent moment — against the
existing `/me/shortlists*` routes, no new backend concept beyond a
`decline_reason` column + optional `reason` param on the existing
withdraw route (migration `0025`), needed because the wireframe
explicitly requires a decline always carry one of a fixed set of
reasons. Linked from `dashboard.html` (nav + new-invites badge).
Verified against the live schema with a full test candidate provisioned
through the real `handle_new_user()` trigger (no real candidates exist
in production yet) — declined-with-reason, accepted-then-withdrew, and
an invalid-reason rejection, all via the exact RLS-scoped path the
routes themselves use; all test rows deleted after, tables confirmed
back at 0. `tsc --noEmit` clean, `wrangler deploy --dry-run` bundles
cleanly (1213.91 KiB / 248.05 KiB gzip), `get_advisors` re-run with no
new findings.

**Not done this session**: the rest of the wireframe gap — tab-bar app
shell, dedicated Pipelines/Network/Credentials/Visibility screens, the
7-day invite auto-expiry, the Home social feed, onboarding step-count
reconciliation. Flagged in `HANDOVER.md` §14 and `SPRINTS.md`'s Sprint
18 note, explicitly not sequenced without the founder's input. Sprint 18
pushed to the same branch/PR as Sprints 13–15
(`claude/jobseeker-employer-wireframes-rc5uss`, PR #29).

## 2026-08-31 (same day, continued) — Sprint 19: Tab-bar shell + Pipelines screen

Founder's own sequencing after the Sprint 18 handoff: "Build the tab-bar
shell first, then Pipelines."

**Shipped**: `src/nav-shell.html`, a new reference file (same "not
imported, copy verbatim" convention as `auth-client.js`) defining a
bottom-fixed tab bar — Home/Invites/Pipelines/Network/Profile,
hand-authored inline SVG icons, an unread dot on Invites — copied into
`dashboard.html` and `invites.html`. `dashboard.html` is now understood
as the wireframe's Profile tab rather than a standalone page; its Sprint
18 "Dashboard" text link on `invites.html` was replaced by the shell
itself. New `src/pipelines.html` (`/pipelines`) implements wireframe
screen 05 against the same `GET /me/shortlists` data `invites.html`
already uses — no new backend route — scoped to ever-accepted rows only
(`candidate_consented_at is not null`), matching the wireframe's own
principle that a pipeline only exists after the invite decision. Detail
view has a real five-stage progress tracker plus a distinct terminal
marker for Rejected, and a Withdraw action / closing note depending on
state. New `src/home.html`/`src/network.html` — small, honestly-labelled
placeholder pages, not fake feature content, so the shell's five
destinations all resolve. All routes registered in `index.ts`.

**One deliberate wireframe deviation, documented rather than silently
matched**: the wireframe's own screen 05 example files a "Successful"
pipeline under Closed. This backend's `closed_at` means access-revoked
specifically (set only on reject/withdraw/job-close), never "reached a
terminal stage" — a Successful/Onboarding pipeline has `closed_at =
null` in real data and correctly stays Active here. Matching the
wireframe's example literally would have meant inventing a second,
schema-less notion of "closed."

**Bug caught before shipping** (re-reading the diff, not from the
click-through): both `invites.html` and the new `pipelines.html` used
`data-tab` as the attribute name for their own in-page pill tabs, the
same name `nav-shell.html`'s bottom bar uses for its five nav links —
`querySelectorAll("[data-tab]")` in both tab-switch handlers would have
caught the nav links too. Harmless in practice (the `<a href>` navigates
away immediately after), but still wrong; fixed by scoping both to
`.tabs .tab`.

**Verified**: no new migration/route this sprint (pure frontend) — `tsc
--noEmit` and `wrangler deploy --dry-run` both clean (1255.52 KiB /
254.67 KiB gzip). Extended the existing mock-shim Playwright harness
(from the earlier applicant-UI-preview Artifact work) with richer
shortlist fixtures — a new invite with a full `job_snapshot`, two active
pipelines at different stages (including Onboarding, to prove the
"stays Active" deviation actually renders that way), a candidate-
declined-with-reason closed row, an employer-rejected closed row — and a
`/withdraw` handler the shim didn't have yet. Click-through confirmed
zero JS errors and correct rendering across all five pages: stage
tracker states, the Rejected-only marker, both closing-note branches,
the Invites unread dot, and the Active/Closed split correctly excluding
the still-undecided invite. Pushed to the same branch/PR as Sprints
13–15/18 (`claude/jobseeker-employer-wireframes-rc5uss`, PR #29 — not
yet merged).

**Not done this session**: the rest of the wireframe gap — the actual
Home feed and Network features behind their new placeholder pages, the
7-day invite auto-expiry, dedicated Credentials/Visibility screens,
onboarding step-count reconciliation. Flagged in `HANDOVER.md` §14 and
`SPRINTS.md`'s Sprint 19 note, sequencing still open for the founder.

## 2026-08-31 (same day, continued) — Sprint 20: Credentials screen

Founder said "Go on" after the Sprint 19 handoff, which had offered
Credentials as the next wireframe screen — proceeded with it (screen 07).

**Shipped**: `src/credentials.html` (`/credentials`), linked from
`dashboard.html`'s badges card (a drill-in from Profile, not a sixth
tab-bar item — matches the wireframe's own information architecture).
Badges section copied verbatim from `dashboard.html`; DBS and
sponsorship-status blocks are new, both against existing routes
(`GET /me/dbs`, `GET /me`'s `right_to_work`) — no new backend.

**Real gap surfaced, not new**: before building the DBS block, checked
whether the wireframe's three-state DBS model ("Not Yet Verified" /
"Current — no new information" / "New information reported") actually
exists anywhere in the live schema. It doesn't — `dbs_records` (migration
0001) has no `state` column at all, only level/issued_on/on_update_
service/consent_to_check/consent_given_at/certificate_number/workforce.
This was already flagged as unbuilt in the 2026-08-30 PROGRESS.md entry,
along with an unresolved policy question (DBS guidance wants the
physical certificate viewed too, no clean remote-first answer) that
needs legal input before it can be decided, let alone built. Rather than
inventing the three-state copy client-side (which would misrepresent a
confirmation the platform has never performed), the DBS block shows only
what's real: level, Update Service registration, consent — documented
both in the file's own header comment and here.

**Bug caught before shipping** (first screenshot, not code review): the
DBS block's two status pills stretched to full card width instead of
sizing to content — a `display:flex; flex-direction:column` container
without `align-items` set defaults its children to `stretch` on the
cross axis, and `inline-flex` on the pills themselves only controls
their own internal layout, not how the parent sizes them. Fixed by
wrapping the two pills in their own row and setting `align-items:
flex-start` on the facts container generally.

**Verified**: no new migration/route — `tsc --noEmit` and `wrangler
deploy --dry-run` clean (1275.66 KiB / 258.28 KiB gzip). Mock-shim
click-through (fixture extended with a populated DBS record and a
`right_to_work` value) confirmed correct rendering after the pill fix.
Pushed to the same branch/PR as Sprints 13–15/18/19
(`claude/jobseeker-employer-wireframes-rc5uss`, PR #29 — not yet
merged).

**Not done this session**: real DBS three-state confirmation (blocked
on the legal/policy question above), Visibility screen, the actual
Home/Network features behind their placeholder pages, invite
auto-expiry, onboarding step-count reconciliation. Sequencing still
open for the founder.

## 2026-08-31 (same day, continued) — Sprint 21: Visibility screen

Founder said "Go" after the Sprint 20 handoff, which had offered
Visibility as the next wireframe screen (screen 08).

**Shipped**: `src/visibility.html` (`/visibility`), linked from a new
"Visibility" card on `dashboard.html`. The master "Findable by
employers" switch is real, not decorative — new `POST /candidates/me/
unpublish` (`candidates.ts`) fills a genuine gap: `is_published`
already existed and `/me/publish` already turned it on (completeness-
gated via `publish_my_profile()`), but there was no way back to `false`
short of closing the whole account. Checked whether this needed new RLS
first — it didn't; `candidate_self` already allows a candidate to write
any column on their own row, `is_published` was only excluded from the
generic PATCH's application-layer allow-list so publishing stays gated.
The new route is a narrow, single-purpose off-switch, matching how
`/me/publish`/`/me/close-account` are already separate routes rather
than folded into the generic PATCH.

**Deliberately not built**: the wireframe's field-by-field visibility
matrix (About/Experience Public, Registrations/Availability Employers-
only, Current employer/Documents Private, each independently
toggleable). Read `candidate_search`'s actual definition before
assuming this was a simple frontend wire-up like the last two screens —
it's a single fixed view, no per-field preference exists in the schema
anywhere, and the wireframe's own claim doesn't hold today regardless:
`about`/`proud_of` are explicitly excluded from that view, contradicting
its "About you: Public" line. Real per-field visibility would need new
preference storage and a rewritten conditional-select view — a genuine
backend project, not something to fake with toggles that do nothing.
The page instead shows an accurate, read-only breakdown of what's
actually visible and when.

**Verified against the live schema**, since this sprint added a real
mutating route (unlike Sprint 20's pure frontend pass): provisioned a
test candidate via the real signup trigger, manually published it
(since a fresh profile would correctly fail the completeness gate),
then ran the exact RLS-scoped update the new route performs — succeeded.
Confirmed the RLS boundary still holds by attempting the same update
against a different account's id while authenticated as the test
candidate — zero rows affected. Test candidate deleted, table confirmed
back at 0. `tsc --noEmit`/`wrangler deploy --dry-run` clean (1294.39 KiB
/ 261.07 KiB gzip); mock-shim click-through confirmed the switch renders
and toggles correctly both directions. Pushed to the same branch/PR as
Sprints 13–15/18–20 (`claude/jobseeker-employer-wireframes-rc5uss`, PR
#29 — not yet merged).

**Not done this session**: real per-field visibility preferences
(genuine backend project), the actual Home/Network features, invite
auto-expiry, the DBS three-state confirmation flow, onboarding
step-count reconciliation. Sequencing still open for the founder.

## 2026-08-31 (same day, continued) — Sprint 22: Real Home feed (peer visibility)

Asked "Is this built yet: the actual Home feed, Network/connections,
invite auto-expiry" — answered honestly that none of the three were
(Home/Network are Sprint 19 placeholder pages, no auto-expiry exists at
all). Followed by "Let's build it now. Start with the home page."

Before writing frontend, checked whether a cross-candidate feed was
actually possible: it wasn't. `candidate_posts_self` RLS (migration
0015) is self-read-only; `candidate_post_search` is employer-only
(`is_verified_employer()`-gated). This exact gap was already flagged in
an earlier session's PROGRESS.md entry as deliberately unbuilt ("no
surface exists for 'visible to other candidates only,' and none was
asked for"). Rather than deciding alone whether to open a new privacy
surface, asked the founder directly: keep Home scoped to your own
content (no schema change), or add real peer visibility. Founder chose
peer visibility explicitly, and noted the your-content-only option was
really describing Profile, not Home — fair point.

**Shipped**: migration `0026_candidate_peer_feed.sql` — a new view,
same security-definer-view pattern already used by `candidate_search`/
`candidate_post_search`, gated by the existing `current_role_is
('candidate')` helper instead of `is_verified_employer()`. Attribution
is deliberately identical to what employers already see pre-consent —
headline, primary profession, town, no name — extending the existing
protection to a new audience rather than inventing a laxer rule. New
`GET /candidates/feed` route. `src/home.html` rebuilt from the Sprint 19
placeholder: pinned new-invites strip, composer (reusing the existing
`POST /me/posts`), a real profile-strength bar (`candidates.
completeness`, already existed), and the feed.

**Verified against the live schema**: two test candidates — one posts,
the other reads the feed through the exact route path — correctly saw
the post with name-free attribution, alongside genuine pre-existing
seed-candidate posts (confirming the view surfaces real content, not
just test rows). Negative test: the same view queried as the existing
verified employer account returned zero rows, confirming the role gate
actually excludes employers. Test rows deleted, tables confirmed back
at 0. `get_advisors` showed exactly one new finding — the new view
flagged as security-definer, same accepted class as the two pre-existing
ones. `tsc --noEmit`/`wrangler deploy --dry-run` clean (1305.50 KiB /
263.08 KiB gzip); mock-shim click-through (fixture feed data + composer
round-trip) confirmed correct rendering. Pushed to the same branch/PR
as Sprints 13–15/18–21 (`claude/jobseeker-employer-wireframes-rc5uss`,
PR #29 — not yet merged).

**Not done this session**: Network/connections (same kind of privacy-
surface decision as the feed, not yet asked about), invite auto-expiry,
real per-field visibility preferences, the DBS three-state confirmation
flow, onboarding step-count reconciliation.

## 2026-08-31 (same day, continued) — Sprint 23: Real Network (LinkedIn-style connections)

Asked whether Home/Network/invite-auto-expiry were built (none were),
then "Go and look" at Network specifically. Checked the schema before
proposing anything — zero backend for connections/follows, and the
wireframe's own screen 09 notes flag real unresolved questions (what
does Connect actually do, is a connections list visible to anyone,
does following an org opt you into its search). Reported that back
plainly rather than guessing.

Founder gave direct product instruction: LinkedIn-style send/accept/
decline between candidates, org Follow deprioritised, then asked "is
there anything I missed?" Answered with three design choices, each
extending a mechanic already established elsewhere in the schema:
(1) accepting reveals real names mutually — the same "hidden until
explicit accept" rule as employer consent, applied peer-to-peer, photo
reveal excluded this pass; (2) discovery by profession/location, not
name, consistent with names not being searchable anywhere else either;
(3) connections list private by default, per the wireframe's own
job-hunting-outing warning. Proceeded without re-asking since these
followed directly from Sprint 22's precedent.

**Shipped**: migration `0027` (`connections` table + `candidate_
discover` view, same `current_role_is('candidate')`-gated pattern as
Sprint 22's peer feed). New routes: `GET /discover`, `GET /network`,
`POST /network/request`, `POST /network/:id/accept`, `DELETE /network/
:id`. `src/network.html` rebuilt from the Sprint 19 placeholder with
Connections/Requests/Discover tabs.

**Two real gaps found and fixed during live-schema testing, via their
own follow-up migrations, not silently patched**:
- `0028` — realized before writing the route that `candidate_discover`
  had no actual way to reveal a connected peer's name, since
  `accounts_read_self` RLS means a candidate can only read their OWN
  account row. Fixed by folding the reveal condition into the view
  itself rather than trusting a route to enforce it separately.
- `0029` — the FIRST live-schema insert attempt failed outright: the
  insert policy's "is the addressee published" check ran under the
  requester's own RLS, and candidates RLS only lets a candidate read
  their own row or lets a verified EMPLOYER read published rows — never
  another candidate. Every request was silently blocked. Fixed with a
  new `candidate_is_published()` security-definer helper.

**Also caught before shipping** (reading my own code, not a test
failure): the `/discover` search interpolated the raw `q` param
directly into a `.or()` filter string — unlike `.ilike()`, which takes
its value as a real parameter, `.or()` takes a raw filter string, so
this was a real injection risk and inconsistent with this codebase's
existing safer pattern (`employer-chat.ts`'s parameterised `.ilike()`
calls). Fixed by stripping PostgREST filter-syntax characters from `q`
first.

**Verified end to end** with three test candidates: request (blocked
first by the 0029 gap, then confirmed fixed) → visible correctly on
both sides → reverse-direction duplicate correctly rejected by the
unique index → accept → mutual name reveal confirmed both directions →
a fourth uninvolved candidate confirmed to still see null names → a
third party's attempt to accept someone else's request correctly
blocked. All test rows deleted, tables confirmed back at 0.
`get_advisors` showed exactly the two expected new findings, same
accepted class as existing ones. `tsc --noEmit`/`wrangler deploy
--dry-run` clean (1323.70 KiB / 265.91 KiB gzip); mock-shim click-
through confirmed correct rendering including a discover profile
correctly showing "Request sent" instead of a live Connect button.
Pushed to the same branch/PR as Sprints 13–15/18–22
(`claude/jobseeker-employer-wireframes-rc5uss`, PR #29 — not yet
merged).

**Not done this session**: org Follow (deprioritised, not decided
against), invite auto-expiry, real per-field visibility preferences,
the DBS three-state confirmation flow, onboarding step-count
reconciliation.

## Sprint 24 — correct peer-visibility model: identity free-for-all within iCare

Founder course-corrected Sprints 22 and 23 with a direct, explicit
instruction (verbatim, dictated-style): "For this particular tab or
module, um, the network should, um, follow how LinkedIn works. That's
it. Um, in general, um, in the eye care community, in the eye care
platform itself, um, again, it's assumed that everyone everyone is,
you know, a health care professional. None of them are looking at each
other. None of them are looking at profiles. to recruit. Okay? They're
all there as carers, um, health care assistants, nurse, doctor, um, a
chemist, a locum, um, chemist, uh, you know? So, basically, it should
be a free for all when it comes inside, um, eye care. The only thing
the only thing or the restriction on photos and and names being being
blocked or screened would be in the employer sign, which is the i
recruit platform. But for the iCare platform, it should be... the the
names would be visible. The photo would be visible. You know, the
headliner of, you know, the candidate's profile. And, yeah, in terms
of the posts, that the user in eye care is doing. The post could be
private. The post could be a public post depending on how they post or
how they choose to post their content on eye care. So that... yeah. If
it's a public one, everybody, even someone who's not get a connection,
can view it. If it's a private one, well, then, obviously, anyone
outside of the network of that specific user cannot see that post."

This reversed a real design mistake, not a new requirement: Sprints 22
and 23 had both extended the employer-consent identity-hiding pattern
(hidden until shortlist consent / hidden until connection accept) to
candidate-to-candidate visibility, reasoning it was "consistent" with
the rest of the app. That reasoning didn't hold — the employer-consent
pattern exists because an employer is evaluating a candidate for
recruitment (Equality Act 2010 exposure, HANDOVER.md non-negotiable
#4); nothing like that risk exists between two candidates, who are
never evaluating each other. The identity-hiding rule belongs only on
the employer/iRecruit side. The LinkedIn-style Connect/Accept/Decline
mechanic itself (built in Sprint 23) stays exactly as built and
correct — what changed is what it gates: previously it gated identity
reveal, now it gates "connections-only" post visibility instead.

**Migration `0030_peer_identity_and_post_visibility.sql`**:
- `candidate_posts.visibility text not null default 'public' check
  (visibility in ('public', 'connections'))` — new column.
- `candidate_discover` rewritten: dropped the Sprint 23 `case when
  exists(accepted connection) then a.full_name else null end`
  conditional-reveal logic entirely — `full_name`/`has_photo` are now
  always selected unconditionally for every published candidate.
- `candidate_peer_feed` rewritten: still gated by `current_role_is
  ('candidate')` and `is_published`/`not is_flagged`, but now always
  returns `full_name`/`has_photo` unconditionally, and adds a new
  `visibility` filter — a row is included if `cp.visibility = 'public'`
  OR an accepted `connections` row exists between the viewer
  (`auth.uid()`) and the poster, in either direction.
- `candidate_post_search` (the employer-facing view, unchanged
  audience) gained `and cp.visibility = 'public'` to its `where`
  clause, so a connections-only post never surfaces in employer search
  either — connections-only means "hidden from everyone outside the
  poster's network," which includes employers, not just other
  candidates.
- **Real Postgres error hit and fixed before applying**: the first
  draft of `candidate_peer_feed`'s rewritten `select` list put
  `cp.visibility` before `cp.created_at`, which Postgres rejected with
  `ERROR: 42P16: cannot change name of view column "created_at" to
  "visibility"` — `CREATE OR REPLACE VIEW` can only append new trailing
  columns, never reorder or insert mid-list. Fixed by moving
  `visibility` to the end of the column list, keeping migration 0026's
  original `id, candidate_id, title, body, created_at, headline, town,
  primary_profession` order exactly as it was, with `full_name`/
  `has_photo`/`visibility` appended after. Re-applied successfully.

**`src/candidates.ts`**:
- `POST_FIELDS` gained `"visibility"`; `POST /me/posts` now validates
  an optional `visibility` against a fixed `["public", "connections"]`
  list, 400s on anything else.
- New `GET /candidates/:id/photo` route, placed after the existing
  `GET /me/photo` (Hono's router prioritizes the static route over the
  `:id` param route regardless of declaration order, so no conflict).
  Deliberately does **not** reuse `employers.ts`'s consent-gated
  `shortlistConsented()` pattern — the only gate is
  `current_role_is('candidate')` (blocks any employer account outright)
  plus a new `candidate_is_published(p_candidate_id uuid)`
  security-definer helper (checks the target's `is_published` flag
  without granting broader row access). Serves the R2 object directly
  with its stored content type, same pattern as the existing photo
  routes.

**`src/home.html`**: rewritten from the Sprint 22 version — feed items
now show `post.full_name` (falls back to "A candidate" only if somehow
null) instead of profession/headline as the display name, add a
"Connections only" pill tag when `post.visibility === "connections"`,
and load a real avatar photo via the new route
(`icareAuthFetch` → blob → object URL, the same pattern already
established in `employer-home.html`, since `<img src>` can't carry a
bearer token) when `post.has_photo` is true, falling back to initials
otherwise. Composer gained a two-option Public/Connections-only toggle
(`selectedVisibility`, defaults `"public"`) whose value is now sent as
part of the `POST /me/posts` body.

**`src/network.html`**: rewritten from the Sprint 23 version —
`personLabel()` simplified to always use `profile.full_name`, dropping
the old profession-as-name fallback for unconnected profiles. New
`fillAvatar()` helper (same photo-loading pattern as home.html) used
at all four render call-sites (Connections, Requests incoming/
outgoing, Discover) in place of the old initials-only fill. The page's
own "your connections list is private" framing is unchanged and still
accurate — only identity reveal changed, not connection-list privacy.

**`src/dashboard.html`**: composer gained the same Public/Connections-
only toggle as home.html; the candidate's own post list now shows
which visibility each post has via a small pill tag, and the card
copy was corrected from "Employers who search can find and read
these, same as your CV and skills" to explain the real model: public
posts are visible to everyone on iCare and to employers who search;
connections-only posts are visible only to people the candidate is
connected to.

**Verified directly against the live schema** with two test
candidates (one with a `photo_path` set): confirmed `candidate_
discover` always reveals `full_name`/`has_photo` with zero connection
required; confirmed a connections-only post is invisible to an
unconnected viewer via `candidate_peer_feed` and becomes visible the
moment an accepted `connections` row exists between them; confirmed
`candidate_post_search` (the employer view) excludes connections-only
posts even for a verified employer; confirmed a verified-employer
account fails `current_role_is('candidate')` and is blocked from the
new `GET /:id/photo` route. All test rows deleted afterward, confirmed
0 leftover across `candidate_posts`/`connections`/`candidates`/
`auth.users` for the test ids. `get_advisors` showed no new findings
beyond the expected/pre-existing security-definer-view class. `tsc
--noEmit` clean; `wrangler deploy --dry-run` clean (1330.28 KiB /
267.44 KiB gzip).

**Mock-shim Playwright click-through** (fixtures updated with real
`full_name`/`has_photo`/`visibility` values, replacing the Sprint 22/23
name-free ones; a new photo-route 404 mock added): zero `pageerror`s.
Screenshots confirmed correct rendering — real names shown
unconditionally on the Home feed (composer + both feed items) and on
all three Network tabs (Connections/Requests/Discover); the
"Connections only" pill renders on the gated post; the Public/
Connections-only toggle's active state switches correctly on click;
Network's "your connections list is private" copy is intact and
accurate.

Pushed to the same branch/PR as Sprints 13–15/18–23
(`claude/jobseeker-employer-wireframes-rc5uss`, PR #29 — not yet
merged).

**Not done this session**: org Follow, invite auto-expiry, real
per-field visibility preferences, the DBS three-state confirmation
flow, onboarding step-count reconciliation — all still open, unchanged
from prior sprints, not the subject of this correction.

## 2026-08-31 → 2026-09-10 — Live end-to-end testing session: real staging environment, several real bugs found and fixed, one unresolved

Founder asked to actually test the built-out candidate journey
end-to-end on a real, working site rather than the mock-shim harness —
"let's go so we can finally test everything." This section covers
everything that came out of that: a real staging deployment, several
genuine bugs found by actually using the product (not by re-reading
code), and one still-open issue at the end.

**Staging environment** — no test target existed that could run real
Supabase auth / R2 uploads / Workers AI without either faking it
(mock-shim) or deploying straight to the live `icareltd.com` custom
domain. Added `wrangler.staging.jsonc` (separate Worker `icare-staging`,
`workers.dev` only, no custom-domain routes, same real Supabase/R2
bindings) — deployed via `CLOUDFLARE_API_TOKEN=<token> npx wrangler
deploy --config wrangler.staging.jsonc` using a Cloudflare API token
the founder generated and pasted in-session (used only inline, never
written to a committed file). Also tried wiring a CI path
(`deploy.yml`'s `workflow_dispatch` gained a `target: production|
staging` input) but the GitHub Actions runner sat queued for several
minutes on this account for reasons unclear (not a workflow bug — the
production `push`-triggered runs on the same repo have always started
instantly) — the direct CLI deploy became the actual working path used
for every fix this session. Live at
`https://icare-staging.icare-181.workers.dev`.

**Bug 1 — OTP code input hardcoded to 6 digits.** This Supabase
project issues 8-digit codes; `verify.html`'s input had
`maxlength="6"`, silently truncating any code the founder tried to
type from the Supabase Dashboard's own "copy the code" admin tool.
Widened to `maxlength="10"`, copy made digit-count-agnostic.

**Bug 2 — magic-link email always redirected to a dead page.** Two
compounding issues, found and fixed together:
- `auth.ts`'s `signInWithOtp` never set `emailRedirectTo`, so Supabase
  used whatever "Site URL" was configured in its own Auth settings — a
  leftover `localhost` from an earlier dev setup on this same Supabase
  project. Fixed by computing `emailRedirectTo` from the incoming
  request's own origin (`/verify?email=...&role=...`), so it's
  automatically correct on staging or production.
- `verify.html` only ever supported typing a code — it had no code path
  for being opened via the link at all. Added: read
  `#access_token=&refresh_token=` off the URL hash (Supabase's implicit
  flow, the default for `signInWithOtp` with no `flowType` override)
  and complete sign-in directly from those, no second network round
  trip.
- Even after both fixes, the founder reported the link still "looped
  back to the landing page." Root cause: Supabase's Redirect URLs
  allow-list evidently still didn't match our exact target, so it kept
  falling back to the bare Site URL (by then fixed to `icareltd.com`,
  not localhost) — i.e. this page's root, which had no code to read the
  token hash at all. Fixed defensively rather than chasing the
  Dashboard setting further: `landing.html` now checks for
  `#access_token=` the instant it loads, before anything else runs, and
  forwards to `/verify`. This works regardless of whether the Supabase
  Redirect URLs list is ever exactly right, since GoTrue's fallback
  always targets Site URL's root.

**Sender.net wired up for real** (`src/email.ts`) — the Sender MCP
connector was reachable this session and confirmed `icareltd.com` is a
fully verified sending domain (SPF/DKIM/DMARC all passing at the time).
Replaced the no-op stub with a real `POST https://api.sender.net/v2/
message/send` call (endpoint/payload shape confirmed via Sender's own
current docs through WebFetch, not guessed), gated on a new
`SENDER_API_KEY` Worker secret (`wrangler secret put`, both staging and
— after explicit founder confirmation, since this activates real
sending on the live domain — production) plus `SENDER_FROM_EMAIL`/
`SENDER_FROM_NAME` vars. Verified with a real send (`emailId` returned,
arrived quickly, not spam). Also added `waitlist.invited_at` (migration
`0031`) for a founder-requested "invite a waitlist member to sign up"
capability — no self-serve admin UI exists (no admin auth flow
anywhere in this codebase; out of scope to build one unprompted), so
for now this is staff (or Claude, asked directly) looking up the row
and calling `/auth/request-code` with its stored name/email, then
stamping this column.

**Bug 3 — CV parsing: "Model response wasn't valid JSON" on every
single attempt.** Founder reported CV parsing "not working." Root
cause, found by temporarily adding a debug route that called the exact
same Workers AI request directly and inspected the raw output (removed
immediately after): with `response_format: json_schema`,
`result.response` comes back as an **already-parsed JavaScript
object**, not a JSON string — `candidates.ts` called `JSON.parse()` on
it unconditionally, which stringifies the object to `"[object Object]"`
first and then fails to parse. The model's own extraction was correct
the entire time; every CV import had been failing on our bug, not a
model limitation. Fixed to handle the object shape directly, with the
string+`JSON.parse` path kept as a fallback in case that response shape
ever changes.

**Bug 4 — CV-apply failing whenever a role has no clear start date.**
Next real error, this time self-diagnosing correctly because the
previous fix's improved error surfacing showed the actual per-request
failure reasons: `invalid input syntax for type date: "January 2025"`
(and several more). Two related issues:
- `employment_history.started_on` is `NOT NULL` in the database, but
  the CV extraction schema correctly allows `null` (this project's own
  rule against ever guessing a date the CV doesn't state) — any CV with
  one undated role failed the *entire* batch save, and retrying "Apply"
  hit the same wall every time. Fixed at `onboarding.html`'s review
  screen: a role with no start date now renders unchecked and disabled
  with a note to add it manually in Step 4, so it's never sent, instead
  of crashing the whole save.
- The model *did* extract dates, just not in the requested `YYYY-MM-DD`
  format ("January 2025", "November 2022", a bare "2012") — asking an
  open-weight model to follow a format doesn't guarantee it, the exact
  same class of problem `sanitizeParsed()` already solved for
  profession/skill/qualification-type ids, just not yet for dates.
  Added `asDate()` to `sanitizeParsed()`: normalizes "Month YYYY",
  "YYYY-MM", a bare year, and common written-out dates into real
  `YYYY-MM-DD` (reformatting what the model already found, not
  inventing new information); genuinely unparseable strings still
  become `null`, which then combines with the fix above rather than
  crashing anything.
- Also improved the CV-apply error message generally: it now surfaces
  the real per-request failure reason(s) instead of a single generic
  "some of this didn't save," which is what made bug 4 itself
  diagnosable in the first place rather than a repeat mystery.

**⚠️ Unresolved — OTP/magic-link delivery regression, root cause found,
fix not yet applied.** Days after the above was all confirmed working
("arrived quickly, not spam"), the founder reported new sign-in emails
had stopped arriving entirely — not even in spam. Diagnosed
systematically rather than guessed at:
- Sender.net account: `ACTIVE`, not suspended.
- `icareltd.com` domain: still `verified`/`ready_to_send` in Sender.net.
- The specific recipient (`mjm.refugio@gmail.com`) in Sender.net:
  `channel_status.temail: "active"`, `bounced_at: null`,
  `unsubscribed_at: null` — not suppressed on Sender's side.
- A **direct Sender.net API test send** (bypassing Supabase's SMTP
  relay entirely, using a fresh API token the founder pasted in-session)
  returned `success: true` with a real `emailId` — but never arrived
  either, confirming the problem isn't specific to the SMTP-relay path,
  and that Sender's API "accepted" response isn't proof of delivery.
- Checked live DNS directly (Google's DNS-over-HTTPS, since this
  sandbox has no `dig`/`nslookup`): **two conflicting TXT records at
  `_dmarc.icareltd.com`** — Sender.net's intended `v=DMARC1; p=none;`
  alongside a stale **GoDaddy default record**
  (`v=DMARC1; p=quarantine; ...; rua=mailto:dmarc_rua@onsecureserver.net`)
  never cleaned up when DNS moved to Cloudflare. Two DMARC records at
  one name is invalid per spec, and this exact shape (a stricter,
  malformed duplicate alongside a permissive one) is a documented cause
  of Gmail silently discarding mail rather than spam-foldering it —
  matches the symptom exactly.
- No tool available in this session edits Cloudflare DNS records (only
  Workers/D1/KV/R2/Hyperdrive management was available) — **the founder
  was given the exact record to delete** (Cloudflare Dashboard →
  icareltd.com → DNS → Records → the `_dmarc` TXT pointing at
  `onsecureserver.net`, keeping the `p=none;` one).

**Same day, follow-up — DMARC fix applied, confirmed via DNS, but
delivery still not restored.** Founder deleted the stale record; a
fresh DNS-over-HTTPS lookup confirmed only `v=DMARC1; p=none;` remains.
Triggered a real OTP send (`POST /auth/request-code` on staging,
`create:false`) at the exact moment confirmed via `auth.users.
recovery_sent_at` (Supabase processed it within 1 second). Founder
reported: still never arrived, checked spam — **but Sender.net's own
delivery log shows the message as "delivered."** This is real forward
progress (the earlier direct-API test during diagnosis never got that
far) but not the same as reaching the inbox — Sender.net's "delivered"
only confirms Gmail's SMTP server returned 250 OK, not that Gmail
actually surfaces the message anywhere the user can see. Gmail is known
to silently accept-then-discard suspicious mail specifically to avoid
tipping off senders via a bounce.

**Founder then supplied the likely real root cause directly**: the
Supabase SMTP relay's configured sender address is `info@icareltd.com`
— which is a genuine, separate mailbox hosted on **Zoho Mail** (its own
MX/SPF/DKIM records were set up for it when the domain was configured
— see §8 item 1 in HANDOVER.md). Sending automated OTP mail claiming to
be from that address via Sender.net (a completely different sending
system than Zoho) is a real infrastructure mismatch — a from-address
with established sending history on one provider suddenly sending via
another is a known trigger for exactly this kind of silent Gmail
filtering, especially compounded by a young domain and a shared-IP
free-tier ESP.

**Resolved, same day.** Founder changed the SMTP relay's sender address
in Supabase Dashboard (Authentication → Emails → SMTP Settings → Sender
email) from `info@icareltd.com` to `hello@icareltd.com`. Re-triggered
the exact same test (`POST /auth/request-code` on staging for
`mjm.refugio@gmail.com`, `auth.users.recovery_sent_at` confirmed
processed within 2 seconds) — founder confirmed the email arrived.
OTP/magic-link delivery via the Supabase SMTP relay is working
end-to-end again.

Documented the underlying rule as a firm one in `HANDOVER.md` §2 (Email
address ownership), since the founder's own question afterward — "what
does Zoho have to do with Supabase and Sender.net?" — showed the
relationship wasn't obvious and was worth making explicit rather than
just fixed once: `info@icareltd.com` is a real Zoho-hosted human inbox,
never used for automated sending; `hello@icareltd.com` is the one
address all automated app mail goes out as, always via Sender.net
(both the Supabase Auth SMTP relay and `email.ts`'s direct API calls);
the two must never overlap again.

**End state of this whole multi-day testing/bugfix arc**: staging
environment live and working, real Sender.net email sending (both
paths) confirmed working end-to-end, magic-link sign-in fixed, CV
parsing fixed (two separate real bugs), OTP delivery regression
diagnosed and fixed (two contributing causes: a stale DMARC record and
a sender-address/mailbox-provider mismatch). No known blockers left on
the candidate-journey testing path as of 2026-09-10.

All of the above pushed as individual commits to the same branch/PR as
every other sprint this session
(`claude/jobseeker-employer-wireframes-rc5uss`, PR #29 — still not
merged).

## 2026-09-10 — Launched-state landing page (`/welcome`)

After the OTP arc closed out, the user flagged the `#join` magic-link
redirect symptom — a real magic link was landing back on the waitlist
page's `#join` anchor, which just re-asks for name/email. Traced the
Site URL (confirmed correctly configured by the founder — "yup
everything checks out") and `waitlist-welcome.ts` (confirmed it has no
`#join` link anywhere in it) — both ruled out. The user then named the
actual root problem directly, and said they'd flagged it before: there
simply isn't a page anywhere in the app with a real Log In / Sign Up
entry point on it. `/` is waitlist-only by design; `/home` is the
signed-in candidate feed, not a public entry point — pointing a magic
link anywhere on this site was always going to dead-end into one of
those two.

Built `src/welcome.html`, mounted at `GET /welcome` in `src/index.ts`.
It reuses `landing.html`'s design system verbatim (CSS custom
properties, Fraunces/Public Sans/IBM Plex Mono, the same hero/band/
why/badges/promise section structure and the illustrative invite-card
deck) so it reads as the same product, but the final section and the
hero's CTA row swap the waitlist capture form for real entry points:
primary button → `/sign-up`, secondary → `/sign-in`, plus a nav bar
(Log in / Sign up / For employers) that `landing.html` doesn't have,
and a "Hiring instead? Sign up as an employer" link → `/employer/
sign-up`.

Per the user's explicit choice ("New page, keep / as waitlist for now")
`/` was not touched — it still serves `landing.html` unchanged.
`/welcome` isn't linked from anywhere yet (not from `/`, not from any
nav); it exists as a real destination but nothing in the app points to
it yet. That linking decision — replace `/` with it at actual launch,
or keep both — is left open for a later session.

Verified before pushing: `npm run typecheck` clean. No Cloudflare API
token was available in this fresh session (the prior session's copy
was inline-only and not persisted, per policy), so rather than asking
for a new one, deployed to the existing `icare-staging` Worker via the
GitHub Actions `deploy.yml` workflow's `workflow_dispatch` (`target:
staging` input, added in an earlier session specifically for this
purpose) using `mcp__github__actions_run_trigger`, dispatched against
this branch. Run succeeded; confirmed live with a direct `curl` against
`https://icare-staging.icare-181.workers.dev/welcome` (200, correct
`<title>`, three `/sign-up` links and three `/sign-in` links present —
nav, hero, final section) and re-confirmed `/`, `/sign-up`, `/sign-in`
still 200 on the same deploy (no regression from the router change).
Nothing deployed to production.

## 2026-09-11 — Merged everything to production; two real bugs found and fixed live

User's call: "safe to put everything in production now since there are
no users yet and I can test everything live." Reviewed the full state
of what's built vs. not (candidate track complete, employer track
complete, `/privacy`/`/terms` still DRAFT/not lawyer-reviewed, no admin
tooling, iCompliance/video-interview/dossier-UI deliberately deferred —
full list given to the user directly), user said keep `/privacy`/
`/terms` as-is and go ahead.

**PR #29** (this whole session's work — jobs module, bookmark/invite
split, six-stage pipeline, jobseeker invites/pipelines/credentials/
visibility/home/network, peer-visibility correction, real Sender.net
email, CV import bug fixes, `/welcome`) merged to `main` (squash),
deploying automatically via `deploy.yml`'s `push: branches: [main]`
trigger. Deploy succeeded.

**Immediately sanity-checked every key production route after that
deploy** rather than assuming a green CI run meant a working site —
good thing: `GET /employers` (the public employer marketing page) was
returning **401**, not the page. Root cause: `src/index.ts` registered
`app.route("/employers", employersApi)` — which mounts `requireAuth`
on `"*"` — *before* the public `app.get("/employers", ...)` landing-
page route. Hono runs matching middleware in registration order, so
every unauthenticated request to the bare `/employers` path hit that
auth middleware and got rejected before the landing-page handler ever
ran. This bug shipped inside PR #29 itself — the route order was never
exercised end-to-end against a live, unauthenticated request before
now. Fixed by moving the public route above the API mount (**PR #30**,
merged, redeployed). One immediate re-check after that redeploy still
showed a stray 401 — a stale edge response caught mid-propagation, not
a real failure — three consecutive clean checks right after confirmed
`/`, `/welcome`, `/employers`, `/sign-up`, `/sign-in`,
`/employer/sign-in`, `/privacy`, `/terms` all 200.

**Second bug, found from a real user's live test, not a sanity check**:
uploading a CV returned `"We couldn't read that CV (8007:
{"error":{"message":"This model's maximum context length is 24000
tokens... your prompt contains at least 21001 input tokens..."`) — a
raw Workers AI provider error surfaced verbatim to the candidate.
Checked the obvious suspect first — the professions/skills/
qualification-type catalogues baked into the CV-extraction system
prompt — directly against the live `care-register` DB (28/14/14 rows,
~1650 characters combined, nowhere near large enough to matter) before
concluding the CV's own extracted text was what pushed the request over
`@cf/meta/llama-3.3-70b-instruct-fp8-fast`'s 24000-token context window.
Fixed in `src/candidates.ts`: truncate the CV markdown to ~55,000
characters (a conservative token estimate leaving headroom for the
3000-token response and tokenizer variance) before sending it to the
model, with an explicit note in the prompt telling the model the
document was cut off so it doesn't treat that as the real end of the
candidate's history. `POST /candidates/me/cv` now returns
`cv_text_truncated`; `onboarding.html`'s CV review screen shows a new
notice ("This CV was very long, so we only read part of it...") using
the same visual pattern as the existing sensitive-info notice, telling
the candidate to check the rest and fill in anything missing. Also
stopped leaking raw provider-error JSON into the candidate-facing
message on any other AI failure — the real detail is logged
server-side (`console.error`), the candidate sees a plain-language
message instead. Shipped as **PR #31**, merged, redeployed, confirmed
via `npm run typecheck` clean before pushing (couldn't re-test the
actual upload path live in this session — no PDF file available to
upload through the sandbox — so this needs a real re-test on the next
CV upload attempt).

**Dev branch (`claude/jobseeker-employer-wireframes-rc5uss`) reset to
match `main`** after each merge, per this repo's stated branch
convention. `icareltd.com` is now running everything from PR #29 + the
two follow-up fixes (#30, #31).

## 2026-09-11 continued — Founder's own onboarding walkthrough: 5 more real issues

Founder went through the full 11-step wizard on a real account and
reported findings step by step. Four were genuine bugs, one a copy
mismatch with actual mechanics, one a real content gap — worked
through all of them live rather than batching for later:

1. **Step 4 (employment history) save failed for everyone** —
   `"new row violates row-level security policy for table
   candidate_badges" — however, it allowed me to continue`. Traced to
   `refresh_experience_badges()`, called by an AFTER trigger on every
   `employment_history` insert/update/delete, never marked `security
   definer` even though `candidate_badges` deliberately has no client
   write policy (0001_init's own comment: "writable only by the
   service role"). `publish_my_profile()` already calls the same
   function and never hit this because IT is `security definer` — the
   direct trigger path (every wizard save, not just publish) had no
   such cover. `0005_security_hardening.sql` had already hardened its
   `search_path`, which only makes sense for a security-definer
   function — a strong sign this was meant to be one from day one and
   the actual clause was simply missed. Fixed with migration `0032`
   (single `ALTER FUNCTION ... SECURITY DEFINER`, no body change).
   **Verified live, not assumed**: simulated the exact insert as the
   affected real candidate using the `request.jwt.claims` trick
   established earlier this session — reproduced the RLS violation
   before the fix, confirmed it gone after, cleaned up the test row.
   Also directly explains "it allowed me to continue": the frontend's
   error handling was already correct (shows the error, doesn't fake
   success) — the wizard just doesn't hard-block advancing past Step 4
   without a saved role, only the final publish gate does, so the
   founder could keep going through later steps with nothing actually
   saved in Step 4.

2. **Right-to-work "Prefer not to say yet" removed** — founder's
   words: "we cannot give option to Prefer not to say yet... We want
   them to give us the truth." Replaced with a required, unselectable
   placeholder (`<option value="" disabled selected hidden>`); Step 3
   now hard-blocks advancing without a real answer instead of quietly
   defaulting to the DB's `not_stated` enum value. The DB default
   itself is left alone (still needed as the column's `not null`
   default before Step 3 is ever reached) — this is a frontend-only
   change to stop offering/defaulting to it as a candidate-facing
   choice.

3. **CV import: the SAME-DAY truncation fix regressed live.** Queried
   `cv_imports` for the founder's own account to check what actually
   happened rather than guessing: the CV that had twice failed on
   context-length overflow came back "parsed" the moment the
   truncation fix went live — but with **zero** `employment_history`
   entries. Root cause: truncating from the head only assumes the
   important content is near the start, but this CV's work-history
   section fell after a long qualifications/training list and got cut
   off entirely by the 55,000-character head-only truncation. Switched
   to a head+tail (60/40) slice with an "omitted middle" marker instead
   of a pure head truncation, and nudged the budget up slightly to
   62,000 chars — employment history now survives wherever it falls in
   the document, whichever end.

4. **DBS consent checkbox reworded.** Founder: "I consent to a DBS
   status check via the Update Service once I'm shortlisted for a
   role — I think we should rephrase this. They should consent from
   the beginning... Thoughts?" Checked the actual mechanics before
   touching the copy: consent was already captured immediately, at
   publish time (`dbs_consent` → `consent_to_check`), gating the
   `dbs_update` badge right away in `publish_my_profile()`. That badge
   is graded `evidenced`, not `verified` — its own description already
   says "We have not verified the certificate — you must check it
   yourself." So the real Update Service check was always meant to be
   run later by whichever employer shortlists the candidate, not by
   iCare itself — iCare running it directly would require DBS
   Registered Body status, a real external registration step, not a
   code change. The mechanics were right; only the wording read as
   deferred consent. Reworded to "I consent now to any employer who
   shortlists me running a DBS Update Service check."

5. **Professions/clinical_skills catalogues expanded.** Founder: "No
   doctors! Deep dive and research so we can improve this list" (on
   professions) and "This feels very limited. We need to expand this"
   (on clinical skills). Checked the live catalogue first rather than
   assuming: `professions` had 28 rows, zero in a "Medicine" family,
   despite the `regulator` enum already having an unused `gmc` value
   since `0001_init` — and zero Optometry despite `goc` also unused.
   `clinical_skills` had only 14 entries across 3 families, all
   social-care/nursing-flavoured, nothing tailored to the allied
   health professions already listed (physio, OT, SLT, dietetics,
   radiography all shared the identical generic list). Migration
   `0033` adds the standard UK medical career grades (Foundation
   Doctor through Consultant, GP, GP Registrar, SAS Doctor, Locum
   Doctor, Clinical Fellow — all GMC-regulated) plus the two
   GOC-regulated optical professions (39 professions total now), and
   expands `clinical_skills` to 43 entries across the existing
   families plus two new ones (Medication, Allied health). Kept at the
   same granularity the existing catalogue already uses — broad
   roles/skills, not an exhaustive sub-specialty list.

6. **Step 10 (photo) — founder reported "Not working!"**, clarified on
   follow-up as "clicked Upload, nothing happened — no error, no
   photo." Read both the frontend handler and the backend route in
   full; found nothing structurally wrong in either (same upload
   pattern as the already-working CV upload — raw `File` body, an
   explicit `Content-Type` header, `icareAuthFetch`), and couldn't
   reproduce without a live browser session in this sandbox. The one
   real gap found: the click handler had no outer `try/catch`, so any
   synchronous JS exception before the `fetch` call would abort
   silently with zero visible feedback — exactly matching the symptom
   even without knowing what would throw. Wrapped the whole handler so
   any such failure now always surfaces a status message instead of
   silently doing nothing. **Not confirmed fixed** — genuinely unknown
   root cause pending a real retry; if it recurs, the status message
   (or a browser console error) should finally say what's actually
   throwing.

Confirmed no data was lost through any of this: every step besides 4
saves to the server immediately on its own "Next"/"Save" action, not
to browser storage — nothing client-side to lose on refresh or logout.
Step 4 specifically never had anything to lose, since the RLS
violation meant the save never actually completed in the first place.

Shipped as three separate PRs (kept small and reviewable rather than
one giant one): **#33** (Step 4 fix + right-to-work + CV truncation
regression + catalogue expansion, migrations 0032/0033 applied live
before the PR), **#34** (DBS copy), and **#35** (photo-upload
defensive fix). Dev branch reset to match `main` after each merge,
same as every round today.

## 2026-09-11 continued — Ran my own full onboarding test, steps 1-11

User asked directly: "can you do your own testing, from start to
finish... debug, fix." Two approaches attempted:

**Approach 1, real browser (Playwright), abandoned as unsupported.**
Installed Playwright into the scratchpad (browser binaries were
already pre-installed at `/opt/pw-browsers`), minted a real signed
session for a throwaway test candidate (see below), and tried to
drive `icareltd.com/onboarding` end to end in headless Chromium.
Every attempt — with and without an explicit `--proxy-server` flag,
with HTTP/2 and QUIC disabled — failed with `net::ERR_CONNECTION_RESET`
on the very first navigation, and the environment's own agent-proxy
status endpoint showed `ws_closed_mid_exchange` against `icareltd.com`
alongside a burst of the same failure against unrelated Google
hosts. The proxy's own README lists this exact class ("many parallel/
multiplexed HTTP/2 streams over one relay tunnel") as not reliably
supported and says to report it rather than work around it — so
stopped there rather than fighting it further (no cert bypass, no
proxy disabling).

**Approach 2, direct API calls with a real session — this is what
actually ran.** Created one clearly-labelled throwaway test candidate
directly in `auth.users` (email `qa-e2e-test-2026-09-11@icareltd.com`,
a real bcrypt password via `pgcrypto`'s `crypt()`/`gen_salt('bf')`,
`email_confirmed_at` set) so `handle_new_user()` provisioned it exactly
like a real signup. Got a genuine access token via Supabase Auth's own
password-grant endpoint (not this app's OTP flow, but the same
underlying GoTrue backend and the same JWT shape `icareAuthFetch` reads
out of `localStorage`). Then replayed the **exact sequence of API
calls** `onboarding.html` makes for every one of its 11 steps, in
order, with the same payload shapes — `PATCH /me`, `PUT /me/
professions`, `PUT /me/skills`, `POST/PATCH /me/employment-history`,
`POST /me/qualifications`, `POST /me/registrations`, `PUT /me/dbs`,
`POST /me/references`, `PUT /me/prompts/:id`, `POST /me/photo` (a real
PNG), through to `POST /me/publish` — 31 calls total, checking every
response.

**Result: all 31 calls returned 2xx.** The profile ended up 100%
complete, actually published (`is_published: true`), with a photo
that round-tripped through `GET /me/photo` correctly. This confirms
today's earlier fixes (Step 4 RLS, right-to-work requirement, CV
truncation) hold up under a real full run, not just the isolated
checks done at the time — and it means Step 10's "clicked Upload,
nothing happened" report is very likely a genuinely client-side/
browser issue, not a backend bug: the identical POST with real image
bytes and the real Content-Type header worked perfectly at the API
layer.

**One more real bug found this way, missed by every fix so far**:
after publishing, checked which badges actually got awarded.
`exp_3` (3+ years' experience) was there, correctly, but `dbs_update`
was NOT — even though the DBS step was filled in with `level:
enhanced`, `on_update_service: true`, `consent_to_check: true`,
exactly matching `publish_my_profile()`'s award condition. Queried
`dbs_records` directly: `on_update_service` had landed as `false`
in the database despite being sent as `true`. Root cause: `PUT
/candidates/me/dbs`'s `DBS_FIELDS` allow-list
(`["level","issued_on","certificate_number","workforce"]`) never
included `on_update_service` — the exact field the frontend's "I'm
registered on the DBS Update Service" checkbox sends. It was silently
dropped on every save, for every candidate, since this field existed.
No candidate could ever have earned the `dbs_update` badge through the
app. Fixed with a one-line addition to the allow-list (**PR #36**,
merged, deployed). **Re-verified against the same live test account**:
re-PUT the same payload, `on_update_service` now lands as `true`;
re-published, `dbs_update` badge now appears in `candidate_badges`
alongside `exp_3`.

Also cross-checked every other field allow-list
(`EMPLOYMENT_FIELDS`, `QUALIFICATION_FIELDS`, `REGISTRATION_FIELDS`,
`REFERENCE_FIELDS`, `WRITABLE_FIELDS`) against what `onboarding.html`
actually sends for each of those forms — all matched exactly. This
was the only instance of this bug class.

**Test account fully cleaned up afterward**: deleted the `auth.users`
row directly (cascades through `accounts` → `candidates` → every
child table — confirmed via `pg_constraint`), then verified 0 rows
left across `accounts`, `candidates`, `employment_history`,
`candidate_badges`, `dbs_records`, and `auth.users` for that id.
Nothing left in the database from this testing pass.

**Still open, unresolved**: Step 10's "nothing happened" symptom.
Backend confirmed correct by this test; the defensive try/catch from
the previous fix (PR #35) is live, but the actual root cause — if it's
a real bug and not a one-off — needs either a real retry from the
founder or a way to drive an actual browser through this session's
proxy (not currently possible here).

## 2026-09-12 — Photo bug, finally root-caused (three rounds, then a screenshot broke it open)

Founder retried after PR #35 (defensive try/catch) — still "still
nothing at all" on iPhone Safari specifically, with the photo picker
itself opening and a file visibly selectable (confirmed via a
follow-up question), which ruled out the input/picker layer entirely.

**Round 2 fix, PR #38**: since the backend was proven correct (30+
direct API calls, previous entry) and every code path in the frontend
handler already led to a status message, the remaining plausible
explanation was a real, documented WebKit inconsistency: sending a
raw `File`/`Blob` as a `fetch` body with a manually-set `Content-Type`
(`file.type || "application/octet-stream"`, unlike the working CV
upload's fixed `"application/pdf"`) behaves inconsistently on some
Safari versions. Switched to `FormData` — the standard, most reliable
way to send a file via `fetch` — and fixed a related latent bug in
`icareAuthFetch` itself (it was defaulting to `Content-Type:
application/json` for any body without an existing header, which
would have silently corrupted a `FormData` body the moment anything
used one). `POST /candidates/me/photo` updated to parse
`multipart/form-data` via `Request.formData()`, with the old raw-body
path kept as a fallback. Verified against a fresh throwaway test
account: both the new multipart path and the old raw-body path work
and round-trip correctly. Shipped honestly labelled as "not confirmed
as THE fix" — no way to reproduce the exact failure without a real
iPhone.

**Round 3 — the founder sent an actual screenshot of Step 10**, and it
changed everything: a file WAS selected (visible filename + thumbnail
next to "Choose File", contradicting what a text-only answer had
suggested), and critically: *"My photo is showing in the Home page
but not in my profile page... upon clicking upload there is no
prompt, message or anything that says it's uploaded."* That's not
"the upload fails" — that's "the upload silently succeeds and nothing
says so." A completely different, much more precise bug report than
either "nothing happened" answer had conveyed on its own — the kind of
detail only a screenshot reliably surfaces.

**Actual root cause, confirmed by reading the code, not guessed**:
`GET /candidates/me/photo` requires an `Authorization` bearer header
(`requireAuth` middleware). Both `onboarding.html`'s Step 10 preview
and `dashboard.html`'s profile view rendered the photo with a plain
`<img src="/candidates/me/photo?t=...">` tag. A browser never attaches
custom headers to a plain image load — so that request always hit the
route unauthenticated, got a 401 JSON body back as the "image", and
rendered as a broken-image icon, every single time, for every
candidate, regardless of browser. `home.html` and `network.html`
already had this right (`icareAuthFetch` → `.blob()` →
`URL.createObjectURL`) for peer photos — that's exactly why the same
photo displayed correctly on `/home` but not in the wizard or the
dashboard. This explains the *entire* symptom on its own: the upload
always worked (confirmed independently in the previous entry), the
preview never could have worked, and there was never any success
message to fall back on either.

Fixed both `onboarding.html` and `dashboard.html` to use the same
authenticated-fetch-to-blob-URL pattern as `home.html`/`network.html`,
and added a "Photo uploaded." success status message on the wizard
(there had genuinely been no positive confirmation at all before this
— error paths existed, success didn't). Shipped as **PR #39**.

**Lesson worth keeping**: two rounds of "what exactly happens" text
answers ("nothing happened," "still nothing at all") pointed at
plausible-but-wrong root causes (a synchronous JS throw, then a
WebKit fetch-body quirk) that were reasonable hypotheses given the
information available, and the fixes from those rounds (defensive
try/catch, FormData) are still worth keeping as real hardening — but
neither was the actual bug. The screenshot supplied the one fact that
mattered ("it shows on Home but not on my profile") in a single
glance. Ask for one when a bug report has been through more than one
text-based round without resolving.

---

## 2026-09-12 — Candidate-to-candidate Messages shipped; a parallel duplicate build reconciled first

**Context worth recording carefully, since it explains an unusual git history entry on this branch.** A different agent session (out of credits, handed off) built Sprints 13-24 directly on `main` — Home feed, Network, Invites, Pipelines, Credentials, Visibility, the `nav-shell.html` tab-bar shell, real Sender.net email — none of which was visible to this session until now, because this session had been working from an older branch checkpoint. Meanwhile this session independently built its own parallel "Rounds/Network/Messages/Profile" feature (referred to in conversation as "the Clone") on a stale base, unaware of the above — substantial overlap with the already-live Home/Network/Profile screens (referred to as "Production"), under a completely different file/route structure (`rounds.ts`/`network.ts`/`app.html`/4-tab nav vs. Production's routes-in-`candidates.ts`/5-tab nav). The user caught this before it shipped and asked for the two to be compared rather than the Clone being merged as-is.

**A real live incident was found and fixed during that investigation**: this session's migrations had already been applied directly to the shared Supabase project (the two efforts share one database), and one of them (a `candidate_discover` view change excluding already-accepted connections) broke Production's live Network "Connections" tab in place — that route looks candidates up by id through the same view regardless of connection status. Reverted immediately (migration `0040`) once found.

**Decision**: don't ship the Clone's parallel Home/Network/Profile duplicate. Its non-duplicate pieces (reactions, comments, @mentions, check-in with media, direct messaging) stay parked for the user to decide on individually. Today's ask was specifically: ship messaging.

**What shipped**: candidate-to-candidate 1:1 messaging, gated to accepted connections only.
- Schema was already live from the Clone's earlier work and needed no changes: `conversations`/`messages` tables (migration `0036`), `get_or_create_conversation()` RPC (hard-requires an accepted `connections` row, canonical `candidate_a_id < candidate_b_id` ordering so a unique constraint caps one conversation per pair), `conversation_inbox` view (migration `0037` — other party's name/photo + last-message preview + unread count, same bypass-RLS-via-view pattern as `candidate_discover`).
- Merged current `main` into this branch, resolved conflicts in Production's favor everywhere (kept Production's real `candidates.ts`/`index.ts`/`dashboard.html`; removed the Clone's now-superseded `rounds.ts`/`network.ts`/`messages.ts`/`app.html` and their post-media/check-in additions to `candidates.ts` — none of that shipped).
- New routes directly in `candidates.ts`, matching how Production already keeps candidate-side routes (not a separate file): `GET /messages` (inbox), `GET /messages/unread-count`, `POST /messages/start` (calls the RPC), `GET /messages/:id` (thread, marks the other party's messages read on open), `POST /messages/:id` (send).
- New `src/messages.html`, same design system/conventions as `network.html` (plum/teal palette, fetch-as-blob photo loading, `jget`/`jpost` helpers). Reachable via a new "Message" button on `network.html`'s Connections tab (`/messages?with=<id>`, starts-or-resumes the thread on load) and via a new sixth tab-bar destination.
- `nav-shell.html`'s tab bar gained a sixth item (Messages, between Network and Profile) — copied into all six pages that embed it (`dashboard.html`, `invites.html`, `pipelines.html`, `home.html`, `network.html`, `messages.html`), per that file's own "copy verbatim, update every page" convention. Each page's tab-bar markup now carries a `data-messages-dot` element for a future unread indicator — **not wired up yet** (only `messages.html` itself computes/shows it correctly right now); deliberately scoped out to keep this change small, see "Not started yet."
- Verified: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean, `candidates.ts` diffed byte-identical against `origin/main` before the messaging routes were added (confirms nothing Clone-specific leaked in unnoticed), headless-Chromium smoke test on `messages.html` (inbox render, unread badge, open thread, send, back-to-inbox) with zero page errors. No real accepted-connection pair exists yet in the live DB to test the RPC end-to-end against real rows — logic-verified only, not yet exercised by a real user action.

---

## 2026-09-12 (continued) — Rounds reactions/comments/composer media, Network requests merged into Connections

Same session, immediate follow-up to the messaging ship above — the founder reviewed the live site against what had been discussed and asked for several more pieces from the Clone to be turned on, plus one structural change to Network.

**Shipped:**
- **Reactions and comments turned on** in the real feed (now Rounds, see below) — `POST /candidates/posts/:id/reaction` (toggle_post_reaction RPC), `GET`/`POST /candidates/posts/:id/comments` (post_comments_feed view / add_post_comment RPC), `DELETE /candidates/comments/:id`. All backed by schema already live from the earlier Clone work (migration 0035) — no new migrations needed.
- **Post visibility toggle (Public/Connections only) kept as-is**, unchanged — explicitly not touched per the founder's instruction.
- **"Profile strength" card removed** from the feed page.
- **Home renamed to Rounds** — file `src/home.html` → `src/rounds.html`, route `/home` → `/rounds` (old path 301-redirects), nav-shell tab label/icon updated across all 8 pages that embed it (`dashboard.html`, `invites.html`, `pipelines.html`, `network.html`, `messages.html`, `credentials.html`, `visibility.html`, `nav-shell.html` itself).
- **Composer gained the Clone's progressive-disclosure "+ Add to your post"** — Photo/Video/Document/Mention/Check-in, collapsed by default. New routes: `POST /candidates/me/posts/media` (two-step upload), `GET /candidates/posts/:id/media` (serves any visible post's media, checked via `candidate_peer_feed` first then the candidate's own row), `GET /candidates/mention-search` (platform-wide, `candidate_mention_search` view, migration 0038), `GET /candidates/checkin/venues` (employer directory + Nominatim, named venue only — never raw coordinates), `GET /candidates/posts/:id/mentions` (post_mentions_feed). `POST /me/posts` extended to accept `post_type`/media fields/check-in fields/`mentioned_candidate_ids` alongside the existing title/body/visibility fields — visibility handling untouched.
- **Network: Requests folded into the Connections tab**, presented above the connections list (was a separate third tab) — Discover stays a fully separate tab, untouched otherwise per the founder's explicit instruction ("the rest of the Network Tab on live should not be touched"). The Connections tab button now carries the pending-request count badge that used to live on the removed Requests tab.
- **Connect flow gained an optional note** — tapping Connect no longer sends immediately; it reveals a note textarea + Send request/Cancel, matching the Clone's UX. `connections.note` (migration 0034) already existed; `POST /candidates/network/request` now accepts it, `GET /candidates/network` now returns it on incoming requests, rendered as a quoted line under the request.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean, headless-Chromium smoke tests on both `rounds.html` (feed render sans profile-strength, reactions, comments open/read/write, check-in line, mention chip, composer add-toggle → mention search → attach, checkin search → attach, submit) and `network.html` (Connections tab shows Requests above Connections with the note rendered, Discover tab separate, Connect reveals note box, Send request) — zero page errors in either.

**Not done in this pass** (not asked for): reworking Discover's own search/rendering, video/photo/document rendering polish beyond what the Clone had, and the messages-unread nav dot on pages other than `messages.html` (pre-existing gap, noted in the previous entry).

---

## 2026-09-13 — Profile page reworked: name/position/location header, purple identity-verified check gated on manual DBS review

Founder request, investigated before building (real schema/code checked, not guessed):

- **Real bug found and fixed**: `dashboard.html`'s location line was showing the postcode district (`candidate.postcode_district`) alongside the town — the founder's "don't show postcode" ask was catching a real, currently-live behavior, not a hypothetical.
- **Header rebuilt**: photo (already left-positioned) → Name (now the account's real `full_name`, fetched via the existing `GET /auth/me` — previously this H1 showed the free-text `headline` field, not the candidate's actual name at all) → Position now (the current role from `employment_history` where `is_current`, not `headline`) → Location (town only) → Badges section below, unchanged position.
- **Identity-verified check added, purple not teal** — the `identity_verified` boolean has existed in `candidate_peer_feed`/`candidate_discover`/`my_connections` since migration 0037 but was never rendered on any shipped page. It was also fully automatic (right_to_work set + a DBS certificate number present, no human check). Per the founder's explicit instruction, this needed a real human review step — for now, checking the certificate number manually against the government DBS checker (secure.crbonline.gov.uk). Migration 0041 adds `dbs_records.reviewed_at`/`reviewed_by` (same pattern already used by `qualifications`/`employer_verification_requests`) and the three views now require `reviewed_at IS NOT NULL` too. Marking a DBS reviewed is a manual Supabase-dashboard edit for now — there's no admin UI anywhere in this app, matching how qualification/employer review already work.
- **Right to work + ID line added**, showing the real `right_to_work` label next to an honest "ID on file: Not yet collected" — investigated first: there is genuinely no passport/ID upload anywhere in this app (onboarding's right-to-work step is a bare dropdown, `credentials.html`'s own header comment already flagged this exact gap on 2026-08-30). Asked the founder whether to build the upload now or show the gap honestly — chose the latter (`AskUserQuestion`, "Recommended" option): Profile now accurately reflects that no ID evidence exists yet, rather than building a new sensitive-document upload pipeline (non-negotiable #6 territory) without a deliberate design pass.
- **Real CSS bug found and fixed during testing**: the new `.verified-check` class set its own `display: inline-flex`, which — because author CSS always beats the UA stylesheet — silently defeated the element's `hidden` attribute (an author rule of equal specificity to `[hidden]` wins over the browser default). `dashboard.html` had no global `[hidden] { display: none !important; }` override (unlike `rounds.html`/`network.html`/`messages.html`, which already have one) — added it. Caught by an actual Playwright render test across three DBS states (not reviewed / reviewed / none), not by reading the CSS: the check mark rendered visible in all three before the fix.

**Not done, flagged for later**: `credentials.html`'s own DBS section still doesn't surface the new `reviewed_at` state — it continues to show exactly what it showed before (this page wasn't part of this request); passport/ID upload itself remains unbuilt, a deliberate, separate decision.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean, headless-Chromium test across three DBS states confirming the verified check only shows when a certificate number AND a review timestamp are both present, position/location/name/right-to-work render correctly, no page errors.

---

## 2026-09-13 (continued) — Two-tier identity check (purple/teal), reusing the existing badges system

Founder clarified the identity check from earlier today should be icon+colour (matching the Clone's small circle-check, not a text label) and split into two tiers, plus a separate verified-driver concept. Investigated before building — found the codebase already has almost exactly this catalogued in `badges`/`candidate_badges` (the existing non-negotiable #2 grade system: verified/evidenced/derived/declared), just unused for identity:

- `id_verified` (family Identity, grade verified, "Government-issued photo ID checked") already existed in the `badges` catalog table but **nothing ever awarded it** — confirmed by checking every badge-writing function (`publish_my_profile()`, `refresh_experience_badges()`); only `available_now`, `driver` (self-declared — `has_driving_licence` + `has_own_vehicle`, no evidence), `sponsorship`, `dbs_update` (self-declared consent, "we have not verified the certificate" per its own description), and `exp_*` are ever actually inserted.
- Migration 0042 adds two more catalog rows: `dbs_certificate_verified` (verified/Safeguarding — the certificate number checked against secure.crbonline.gov.uk AND the certificate copy/"green slip" reviewed) and `driving_licence_verified` (verified/Practical — an actual licence shown, distinct from the existing self-declared `driver` badge, left untouched). Both are manual-only: staff awards a `candidate_badges` row via a direct Supabase-dashboard insert, same as every other review step in this app (no admin UI exists anywhere).
- `dashboard.html`'s identity check is now driven by these badges, not raw field presence: **purple** ("Fully Verified") requires `id_verified` + `dbs_certificate_verified` + `right_to_work` actually stated; **teal** ("Identity Verified") shows when only `id_verified` is present — teal deliberately reuses this codebase's existing "verified" badge-grade colour (already used for NMC/HCPC/GMC-registered chips), not a new arbitrary colour. Superseding this morning's migration-0041-based single-tier boolean on this page (0041's view-level `identity_verified` column is left in place, unused by any shipped page currently — noted as a future reconciliation item, not touched now since it wasn't asked).
- Verified driver: no new UI needed — `driving_licence_verified` renders correctly as a teal "verified"-grade chip in the existing "Your badges" card once awarded, the same as any other badge.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean, headless-Chromium test across four badge states (none / id_verified only / both / dbs-only-without-id) confirming exactly the right tier (or none) shows each time, zero page errors.

---

## 2026-09-14 — Profile page rebuilt LinkedIn-style; badges folded into one section with real icons

Founder asked to rebuild the Profile page copying LinkedIn's format, with badges folded into one collapsible section instead of an always-open grid, and real icons per badge rather than text-in-a-pill.

**Honesty note, stated up front rather than silently assumed**: this isn't a literal scrape of LinkedIn's current live DOM — their profile pages sit behind a login wall from this sandbox. It replicates the well-established, essentially unchanged-in-years standard LinkedIn profile shape (banner + overlapping photo header → About → Experience → Licenses & Certifications → Skills → Activity) from general knowledge, not a fresh fetch.

**What changed** (`src/dashboard.html`, full rebuild, same backend endpoints/data — no new migrations):
- **Header**: LinkedIn-style gradient banner with the profile photo overlapping it (LinkedIn's signature layout), name + purple/teal identity check, position, location, an "Open to new roles" pill (this app's #OpenToWork equivalent, driven by the existing `availability` field — also puts a teal ring around the photo when open, another LinkedIn touch), published tag, right-to-work/ID line unchanged from yesterday.
- **New About section** — `candidates.about` was already a real column but had never been rendered anywhere on this page; now shown LinkedIn-About-style, hidden entirely if empty rather than showing a placeholder.
- **Badges folded into one section**: a compact row of icon-only circles (top 6 by grade priority: verified > evidenced > derived > declared) is always visible; a "Show all N badges" toggle expands the full family-grouped list. Every badge now renders with a hand-authored SVG icon matching its family (Identity, Safeguarding, Experience, Practical, Qualification, Registration, Availability, Eligibility, Training, Trust — 10 icons, no icon library/font dependency, same convention as `nav-shell.html`) instead of being a plain text-in-a-pill chip.
- **New Experience section**: real inline entries (job title, employer, setting, dates, description, a "Current" tag) instead of the old flat "Work history: 3 roles → Edit" summary row.
- **New Licenses & Certifications section**: qualifications + registrations + DBS combined into one LinkedIn-cert-style list (icon + title + issuing body + date) — DBS entry still never says "verified," per non-negotiable #3.
- **New Skills section**: professions + clinical skills (added a `GET /me/skills` fetch, that route already existed) rendered as tag pills.
- The old flat "Your profile at a glance" list is retained only for the two items with no LinkedIn-shaped home (References, Your own words/prompts), renamed "More about you."
- Activity (posts), Employer interest, Visibility, and Account sections kept functionally identical, restyled to match the new card system.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean, a full headless-Chromium render + screenshot (fed realistic mock data across every section) confirming the header, collapsed→expanded badge toggle, Experience/Certifications/Skills all render correctly with zero page errors — screenshot reviewed visually, not just DOM-asserted, given how visual this request was.

---

## 2026-09-14 — `/` rebuilt as the real landing page, from the market-research handover

The user supplied `icare-market-research-findings.md` and asked for
`icareltd.com`'s landing page to be rebuilt from it, with free stock
photography, then checked for mobile and desktop browser
compatibility, debugged, fixed and shipped.

**The positioning came from the doc, not from me.** Its central line —
*"iCare is your passport for your next job"* — became the hero, and
every claim on the page traces back to a figure in it: ~1.5m people in
NHS hospital and community health services in England plus 1.5m+ adult
social care posts; ~1,146 UK health-care staffing agencies (a
fragmented market, which is the reason nothing is portable today);
£5.1bn agency plus £5.8bn NHS bank spend; 100,000+ NHS vacancies. The
"proven, just never this wide" section is the doc's strongest
strategic point rendered as copy: NHS staff banks already prove
"verify once, work across 100+ Trusts" at national scale — the gap
iCare fills is that the model stops at NHS temporary and bank shifts,
so it doesn't reach permanent roles, private providers, dental or
pharmacy.

**One deliberate divergence from the brief, flagged rather than
silently followed.** The research doc's employer-side line is
"candidates arrive already screened," and lists DBS among what's
screened. Taken literally that collides head-on with non-negotiable #3
— iCare must never present a DBS as verified when it has only been
declared. The page therefore says credentials are *gathered, evidenced
and labelled by grade*, and the "what we will never do" section states
outright that a document we haven't verified is never shown as
verified. The commercial promise survives (an employer sees structure
and provenance instead of a PDF); the claim that would have been false
does not. **Keep this distinction in any future marketing copy** —
"already screened" is exactly the phrasing that erodes the badge-grade
system the product is built on.

**Design/implementation notes.** Single self-contained file, inline
CSS, three bundled JPEGs, and no client-side JavaScript except the
magic-link recovery script (which stays first in `<head>` — see the
2026-09-02 entry for why). Photos are Unsplash-License and **bundled
into the Worker as `Data` modules**, not hotlinked: a page whose whole
argument is about privacy and provenance shouldn't be firing requests
at a third-party CDN, and bundling means no silent breakage if URLs
change. `src/assets/CREDITS.md` records the license, source URL and
fetch params for each. Bundle went 272.80 KiB → 1543.93 KiB
(471.68 KiB gzip), well inside limits.

**Browser compatibility: the testing loop that finally worked.**
Earlier sessions recorded Playwright as blocked in this environment,
and it is — Chromium can't reach external hosts through the agent
proxy. But `no_proxy` covers `127.0.0.1`, so serving the page locally
and pointing Chromium at localhost sidesteps the proxy entirely. That
gave a real browser across eight viewports (320 → 1920px), checking
horizontal overflow, image decode, tap-target size, contrast, console
errors and full-page screenshots. **Worth remembering: "Playwright
doesn't work here" was true for external URLs and false for local
ones.**

**Three real bugs, all found by that loop, none visible from reading
the source:**

1. **Entire sections rendered blank** in the mobile full-page
   screenshot. An IntersectionObserver scroll-reveal started elements
   at `opacity:0` and only ever restored the ones that crossed the
   viewport during a real scroll — so a full-page capture (and, more
   importantly, any browser where the observer doesn't fire as
   expected) got a page with holes in it. Fixed by **deleting the
   reveal system entirely** rather than patching it: the entrance
   animation is now CSS-only and load-triggered, so content is visible
   by default and animation is pure enhancement. This is the failure
   mode worth internalising — a scroll-reveal makes content
   *conditionally* visible, and anything conditional about visibility
   is a bug waiting for a browser that disagrees with you.
2. **Hero chip text ran together** ("One profile, carried with
   youRegistrations · Training · …") — two `<span>`s that needed to be
   block-level and weren't.
3. **Footer links were 19px tall**, well under the 44px tap-target
   guidance, on every mobile viewport.

All three fixed and the suite re-run clean: no horizontal overflow at
any width, all three images decode on scroll, no stranded content, all
tap targets ≥44px.

**One contrast finding left deliberately unfixed:** the "Care" half of
the iCare logotype measures 2.77:1 against 3.0. WCAG exempts
logotypes, and it's the shared brand mark used across every page —
changing it on this one page alone would make the brand inconsistent
to fix something the standard doesn't require. Flagged rather than
silently diverged. If the founder wants it changed, it's a brand-wide
change, not a landing-page one.

**`/welcome` was deleted, not kept.** It had existed for four days as
the launched-state page while `/` stayed the waitlist. With `/` now
being that page, keeping both would have meant two near-identical
pages drifting apart; `/welcome` 302s to `/` so the live URL still
works.

---

## 2026-09-14 (later) — New-user signup email has been broken since the 09-10 relay change

Founder asked whether a new account existed for "Monique Murillo". One
did — `mariamoniquemurillo@gmail.com`, created 06:56:19 UTC, role
`candidate`, terms accepted, and fully provisioned (`accounts`,
`candidates` and `candidate_contact` rows all created by
`handle_new_user()`). But `email_confirmed_at` was null, there were zero
sessions, and the `confirmation_token` in `auth.one_time_tokens` was
still sitting there unused. The founder confirmed the email never
arrived.

**What made this diagnosable was comparing it against a send that
worked, an hour later, on the same morning.** Supabase Auth fires a
*different email template per action*:

| Time | Address | Action | Template | Outcome |
|---|---|---|---|---|
| 06:56:21 | mariamoniquemurillo@ | `user_confirmation_requested` | **Confirm signup** | never arrived |
| 07:58:09 | mjm.refugio@ | `user_recovery_requested` | **Magic Link** | login succeeded 07:58:22 — 13 seconds |

Same relay, same sending domain, same recipient domain (gmail.com), 62
minutes apart. One worked, one vanished. The only variable is the
template.

Ruled out, with evidence, so nobody re-diagnoses them: the send itself
(`POST /otp` → 200 in 1.82s, no error, `confirmation_sent_at` stamped);
the sending domain (Sender.net reports `icareltd.com` verified with SPF,
DKIM *and* DMARC passing, `ready_to_send: true` — the 09-10 DMARC
failure has not returned); and the relay (proven working 62 minutes
later).

**Root cause: the 09-10 fix only ever covered half the problem.** That
session fixed and verified the **Magic Link** template. "Confirm signup"
is a separate template and was never touched — grepping HANDOVER.md and
PROGRESS.md, every `{{ .Token }}` and template reference in the entire
project history is about Magic Link. Confirm signup appears nowhere
before today.

**It stayed invisible for four days because nobody signed up.** Every
confirmed account in `auth.users` (08-31, 09-02 ×2) predates the relay
change. Monique's is the *first* new-user signup attempted since — and
the first to fail. The front door was broken the whole time and
everything looked fine, because the only path anyone exercised was the
returning-user one.

**Two independent bugs, not one.** Fixing delivery alone would still
leave new users stuck: Supabase's default Confirm-signup template
contains `{{ .ConfirmationURL }}` and **no `{{ .Token }}`**, while
`/verify` presents an 8-digit code box. A delivered email would have no
code in it. The same default also leads with a raw `supabase.co` link,
which is a far stronger spam signal than a plain numeric code on a young
domain sending via a shared-IP free ESP tier — the likely delivery cause
too.

A replacement template fixing both is checked in at
`docs/email-templates/supabase-confirm-signup.html`, ready to paste into
Dashboard → Authentication → Emails → Confirm signup.

**Not yet resolved** — the decisive test needs dashboard access:
Sender.net's activity log for 06:56 UTC. No record ⇒ Supabase-side, and
the template is the fix. "Delivered" ⇒ Gmail silently discarded it, and
the durable answer is to stop using Supabase's email layer for auth at
all — mint the token via the admin `generateLink` API and send through
`src/email.ts` / `src/emails/` on the Sender.net **API** path that
already works for waitlist and profile mail.

**Lesson worth keeping.** Two templates, one tested. The tested one was
the one that happened to be easy to test (the founder already had an
account). Whenever an auth or email change ships, the check that matters
is the one nobody can do casually — a real signup from a clean address.
Nothing in the system currently reports failing signups, so a broken
front door is silent by default; that monitoring gap is the real find
here, not the template.

---

## 2026-09-14 (later still) — Confirmed by the founder: signup email arrives, but dead-ends on /sign-in with no code

Founder confirmed the confirmation email genuinely arrives — so the
09-14 diagnosis's "decisive test" (Sender.net's delivery log) is moot,
delivery was never the problem. What she actually reported: the email
contains only a link, no code; clicking it lands on `/sign-in`, which
just asks for her email again; requesting a fresh code from there sends
another email with the same symptom — link only, same dead end.

That confirmed one predicted bug and revealed a second, unpredicted one.

**Confirmed: no `{{ .Token }}` in the live template**, exactly as
suspected earlier today — the email has no code in it at all, so the
code-entry form was never going to be usable regardless of anything
else.

**New: the link doesn't even reach `/verify`.** Found by reading
`verify.html`'s own logic rather than guessing: GoTrue always appends
`#access_token=...&refresh_token=...` to wherever it resolves the
link's redirect target — and that target depends on the Supabase
Dashboard's Site URL / Redirect URLs allow-list, which this codebase
has no visibility into. `landing.html` already has a defensive fix for
exactly this (the Sprint 24 comment: "GoTrue's fallback always targets
Site URL's root... this works regardless of whether the Redirect URLs
list is ever exactly right") — but that fix only ever lived on
`landing.html`, because Sprint 24's own testing confirmed the fallback
landed at `/` at the time. Nobody had reason to think it would ever
resolve anywhere else. It now resolves to `/sign-in`, which had zero
hash-handling code, so the token silently sits unread in the URL bar
while the page just shows its default "enter your email" form —
exactly what the founder described, twice.

**Fixed**: copied the identical recovery script — verbatim from
`landing.html`, same comment convention, same placement (first thing in
`<head>`, right after the charset/viewport metas) — onto every other
public page a signed-out visitor could plausibly land on:
`sign-in.html`, `employer-sign-in.html`, `employers.html`. Deliberately
not scoped down to "just fix whichever page the Dashboard currently
falls back to" — that setting isn't controllable or even readable from
this codebase, so the only version of this fix that survives the
Dashboard drifting again (as it evidently already has once) is covering
every page a drift could land on.

**Verified in a real Chromium, not just read.** Extended the local
static-server harness from earlier today (`serve.js` → `serve2.js`) to
also route `/sign-in`, `/employer/sign-in`, `/employers` and `/verify`,
then navigated to each of the three patched pages with a synthetic
`#access_token=fake...&refresh_token=fake...` hash attached — exactly
the shape GoTrue produces. Captured the actual navigation trail via
Playwright's `framenavigated` event rather than trusting the final
`page.url()` (which is misleading here: `verify.html` deliberately
calls `history.replaceState()` to strip the hash once it's parsed the
tokens, so the hash is gone by the time the page settles — that had to
be understood, not just observed, before the test could tell success
from failure correctly). All three: `/sign-in#access_token=...` →
`/verify#access_token=...` → `/verify` (hash stripped after parsing).
The fake token then fails cleanly against a live network call
(`ERR_CONNECTION_RESET`, no backend in this harness) and `verify.html`'s
own existing error handling shows its normal "something went wrong,
try the code instead" message with the code-entry form beneath it — no
JS error, no blank page, no silent failure. That's the exact same
graceful path a real expired or already-consumed token would take.
`tsc --noEmit` clean; `wrangler deploy --dry-run` clean at 1614.76 KiB
gzip.

**What's still open, and now the only remaining piece**: the template
gap. `docs/email-templates/supabase-confirm-signup.html` (written
earlier today) is ready to paste into Dashboard → Authentication →
Emails → Confirm signup. Also worth checking whether "Magic Link" has
the identical gap — the one successful send today (`mjm.refugio@`,
07:58) only ever proved the *link* path works (hash → `/verify` →
session); nobody has actually seen a rendered code from either template
yet, so the code-entry path is still unverified for both.

**Lesson worth keeping, on top of the one from earlier today**: a
defensive fix scoped to "the page we observed the bug on" is only as
durable as the assumption that the bug will keep landing there. Sprint
24 fixed the right *mechanism* but the wrong *scope* — it protected the
one page tested against, not the one property that mattered (any
GoTrue redirect fallback, wherever it lands). The fix that actually
lasts is the one keyed to the invariant, not the observation.

---

## 2026-09-15 — Hybrid password sign-in + forgot/reset password + OAuth wiring (Google/LinkedIn)

Founder asked to change how login works: password sign-in for existing
accounts instead of a code every time, a forgot-password link, a reveal/
hide password icon, working error messages, plus "explore options" for
Google/Facebook/LinkedIn sign-in.

**Flagged before building, not silently overridden**: this reverses a
documented, deliberate decision (`HANDOVER.md` §6 — OTP-only was chosen
specifically because candidates return every few months and a forgotten
password loses one). Surfaced that rationale to the founder directly; they
confirmed they wanted to proceed anyway. Two design questions asked via
`AskUserQuestion` before writing code (both answered "Recommended"):
keep OTP as a fallback alongside the new password option (not a full
replacement — a real technical constraint too, since every existing
account was created OTP-only and has no password set yet), and apply the
change to both candidate and employer sign-in, not just one.

**Backend** (`src/auth.ts`): `POST /auth/sign-in-password`
(`signInWithPassword`, generic "Incorrect email or password." on any
failure — Supabase itself doesn't distinguish wrong-password from
no-password-set, by design, so the error can't either without leaking
account existence), `POST /auth/forgot-password` (`resetPasswordForEmail`,
always replies `{status:"ok"}` — no email enumeration), `POST
/auth/update-password` (`requireAuth`, bearer token is the recovery
link's own session — same implicit-flow shape already used for magic
links), `POST /auth/oauth/:provider` (allow-listed to `google`/
`linkedin_oidc`, returns the provider's authorize URL via
`signInWithOAuth({skipBrowserRedirect: true})` for the frontend to
redirect to).

**Frontend**: `sign-in.html` and `employer-sign-in.html` both gained a
third client-side mode alongside the existing signup/signin split —
signin now defaults to password (with a show/hide eye-icon toggle,
hand-authored SVG, no icon library) plus a "Forgot password?" link and a
"Sign in with a code instead" fallback link that switches to the old OTP
form in-page. **Sign-up mode deliberately left untouched** — see below.
New `src/reset-password.html` (mounted at `/reset-password`, shared by
both audiences like `verify.html`) is dual-purpose: no recovery token in
the URL → email-entry form; a `#access_token=&refresh_token=` token in
the URL (the same hash shape `verify.html` already parses for magic
links) → set-new-password form that completes sign-in on success. This
doubles as how a pre-existing OTP-only account sets its *first*
password — there's no separate flow for that.

**Two real scope boundaries drawn deliberately, not accidentally**:
1. **Sign-up stays OTP-only.** The request was specifically about
   logging in, not creating accounts. Adding password collection at
   signup means calling Supabase's `auth.signUp()` instead of
   `signInWithOtp()` — a different call with its own confirmation
   semantics, touching the same `handle_new_user()` DB trigger every
   non-negotiable-adjacent part of this system depends on. Left alone
   rather than risking it un-asked. Practical effect: brand-new accounts
   are still password-less until their first `/reset-password` visit,
   same as every existing account.
2. **OAuth buttons shown in sign-in mode only, not sign-up.** Real
   structural finding, not a styling call: `signInWithOAuth()` has no way
   to pass `signup_role`/`full_name`/`org_name` the way `signInWithOtp`'s
   `data` option does, so `handle_new_user()` can't create the
   `accounts`+`candidates`/`employers` row for a genuinely new OAuth
   signup — it would silently create an orphaned `auth.users` row.
   Sign-*in* for an email that already has an account works fine
   (Supabase links the identity, no trigger re-fire). Documented in
   `HANDOVER.md` §6 as a real follow-up if OAuth sign-up is wanted later,
   rather than building it half-working.

**"Explore options" (Facebook/LinkedIn/Google/other) — findings, not just
built silently**: implemented Google and LinkedIn (`linkedin_oidc`) since
Supabase supports both natively with no extra review process. Facebook
deliberately not wired — it requires a Meta Business app + app review for
public use, real added friction — but the backend route is generic
enough that turning it on later is just adding `"facebook"` to the
allow-list plus a third button, no other code change. **None of the
three buttons will actually work yet** — each needs a real app registered
in its own developer console (Google Cloud Console; LinkedIn Developer
Portal, "Sign In with LinkedIn using OpenID Connect" product) with its
Client ID/Secret pasted into Supabase Dashboard → Authentication →
Providers. No tool in this session's toolset reaches Supabase Auth
provider config — same category of manual step as the still-outstanding
OTP email template fix. Flagged plainly rather than claiming this
"works."

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean,
headless-Chromium smoke tests across both sign-in pages and
`reset-password.html` — default mode is password, show/hide toggle
flips the input type and icon correctly, mode switches (password ↔ OTP
↔ signup) show/hide the right fields and correct the submit-button
label and OAuth-block visibility each time, wrong-password and
empty-field errors render the right copy, the reset-password page's
request/token/mismatch/success paths all render correctly, and an OAuth
button's "not configured" error surfaces cleanly and re-enables the
button. Screenshot taken of the redesigned sign-in card for visual
review. Zero page errors across every test.

**Not done, explicitly out of scope this round**: Facebook OAuth wiring
(see above), OAuth sign-up support (needs the `handle_new_user()`
follow-up above), and the actual provider app registration/Supabase
Dashboard configuration for Google/LinkedIn (manual, founder-only step).

---

## 2026-09-14 (final) — New-user signup confirmed fully working end-to-end

Founder pasted `docs/email-templates/supabase-confirm-signup.html` into
Dashboard → Authentication → Emails → Confirm signup, then tested with
a genuinely fresh signup (a `+`-tagged Gmail alias — same inbox, but
unseen by Supabase before, so it exercises the real Confirm-signup path
rather than Magic Link). Result: the email arrived with a visible code,
and typing it into `/verify` completed sign-in successfully.

That closes the whole 09-14 signup investigation, three separate issues
found and fixed across one day:
1. Delivery was never actually broken (ruled out early, correctly).
2. The Confirm-signup template had no `{{ .Token }}` — fixed by the
   founder pasting in the replacement template (Dashboard change, no
   code).
3. The link, when clicked, dead-ended on `/sign-in` instead of
   completing sign-in — fixed in code (`018f497`, shipped as PR #42).

New signups now have two independent, both-verified paths: click the
link, or type the code. Only remaining loose end, not blocking anything:
whether the *returning-user* Magic Link template has the same missing-
token gap is still unconfirmed — every success on it so far has been via
the link, never by typing a code. Worth a similar fresh-alias check next
time auth is touched, not urgent today.

---

## 2026-09-15 — Real notification center: connection requests, messages, invites

Founder asked whether a notification system existed for connection
requests, new messages/replies, and shortlist/interview invites — and to
build one if not.

**The audit came first, and it mattered.** Grepping the whole app for
"notification" found nothing real. What actually existed: a teal dot on
the Invites tab, computed live on every page load from `/candidates/me/
shortlists` (business state — "still needs a decision" — not a
notification); a real per-conversation unread count inside `/messages`
itself, but the tab-bar's own Messages dot (`data-messages-dot`,
declared in markup on all eight signed-in pages) was never once wired
up anywhere — dead code since Sprint 23; and a live incoming-request
count on the Network page, visible only while actually on that page. No
notifications table, no emails for any of the three named events (every
`sendTransactionalEmail` call site in the app checked — three total,
none matching), no push infrastructure. Two more gaps surfaced during
the audit that the founder hadn't asked about but were the same shape:
connection *acceptance* had no signal at all, and this was all
candidate-side only — employers get nothing when a candidate responds.

Scope was resolved with the founder via three questions rather than
guessed: a real notification center (not just patching the dead dots),
email for invites specifically (the highest-stakes of the four —
a real job opportunity, and candidates return every few months per §6
so an in-app-only signal risks being missed), candidate-side only for
now (employer-side mirror is a same-shape follow-up).

**Schema (migrations 0043/0044).** One `notifications` table covering
all four events — connection_request, connection_accepted, message,
invite — with a check constraint enforcing exactly the right actor/
reference columns per type rather than trusting callers, matching this
schema's general preference for DB-level invariants (the six-stage/
job-gating checks on shortlists are the same instinct). Rows are
created *only* by four `SECURITY DEFINER` triggers on connections/
messages/shortlists — no client insert path exists at all, same
philosophy as `get_or_create_conversation`. `my_notifications` joins in
live actor name/photo/org/job title (and, since 0044, a message body
preview) so the API route needs no N+1 queries or per-type branching —
same motivation as `conversation_inbox`/`my_connections`.

0044 exists because the first pass shipped without a message preview,
then it became obvious that leaving "X sent you a message" with no
indication of what it says was a real usability gap — `conversation_inbox`
already shows a preview in the Messages list itself, so the bell not
doing the same would be inconsistent within the same product. Added a
`message_id` column (the specific message that triggered the
notification, not "the conversation's latest" — the latter would drift
to show a *later* message next to an *earlier* notification once more
arrive) rather than editing the already-applied 0043, matching this
project's established practice of a follow-up migration over rewriting
one that's live.

**Verified at the database level before any frontend was written.**
Every trigger was proven against real data, not just read for
correctness: a `DO $$ ... RAISE EXCEPTION` block that performs the real
insert/update, checks the resulting notification row, then deliberately
throws so Postgres rolls back everything — connections, conversations,
messages, and a synthetic throwaway employer account (inserted into
`auth.users` so `handle_new_user()` provisions it exactly like a real
signup) — with zero residue confirmed afterward by direct count queries.
All four triggers passed: connection_request notifies the addressee with
the requester as actor; connection_accepted notifies the original
requester with the addressee as actor; message notifies whichever party
in the conversation *isn't* the sender; invite notifies the candidate
with the employer and job title attached.

**Backend**: four routes under `/candidates/me/notifications` — list
(reads `my_notifications`), unread-count (a lightweight `head: true`
count query, same "avoid pulling the full feed just to know if the dot
should show" reasoning as the pre-existing, never-actually-used
`/messages/unread-count`, which this supersedes), mark-one-read,
mark-all-read. The invite email is sent from `employer-chat.ts`'s
`send_invite` tool handler, once per row the upsert's `ignoreDuplicates`
actually inserted (so a re-invite for a job someone already has never
double-sends — Postgres doesn't fire `AFTER INSERT` triggers for rows
skipped by `ON CONFLICT DO NOTHING` either, so the in-app notification
gets the same protection for free). Caught one real bug while writing
this, before it shipped: first draft pulled the employer's display name
from `accounts.full_name` for the email's "invited you" line — that's
the *person's* name, not the *organisation's*; fixed to read
`employers.org_name`, the column that actually exists for this.

**Frontend**: a header bell (`src/notifications-bell.html`, same
not-imported/copy-verbatim convention as `nav-shell.html`), added to all
eight signed-in candidate pages inside `<header class="nav">` next to
Sign out. While touching every one of those eight pages anyway, two
unrelated pre-existing bugs got fixed in the same pass rather than left
for someone to trip over later: the dead Messages tab-bar dot (removed
entirely, superseded by the bell), and `credentials.html`/`visibility.html`
having silently drifted to a stale five-item tab bar missing Messages
altogether — nobody had reason to notice, since neither page links
anywhere near Messages, which is exactly how this kind of drift survives
undetected. `nav-shell.html`'s own header comment was corrected to match
(it still said "five destinations" and listed the long-renamed
`home.html`).

**A real bug found only by checking a narrow-viewport render, not by
whether the panel opened.** The dropdown was built anchored `right: 0`
against its own immediate wrapper div. At wide viewports there's enough
slack either side that this looks fine. At 320px, checking the panel's
actual bounding box (not just "is it visible") showed its left edge at
-72px — a third of the panel rendering off-screen, invisible with no
scrollbar to reveal it, because the bell isn't the rightmost element in
the header (Sign out is, ~104px further right once its own width and the
header's padding are counted). Fixed by moving the positioning anchor to
`.nav-right` (the flex container spanning to the header's true right
edge) instead of the bell's own small wrapper. Re-verified at 320px
(fits with 8px margin both sides) and 1440px (no regression). Worth
keeping as a general lesson: "does the panel open" and "does the panel
render inside the viewport" are different assertions, and only a real
Chromium checking actual geometry catches the second one.

**Testing, given no Cloudflare API token was available in this session**
(neither `wrangler dev` — the `AI` binding needs remote mode, which
needs auth — nor a staging deploy). Split into what each layer could
prove independently: the DB layer via the rollback-transaction technique
above (proves the triggers/schema are correct against real data); the
frontend via a local static server serving the eight real page files
with Playwright intercepting the `/candidates/me/notifications*` fetches
with realistic mock payloads covering all four types plus an empty
state — proved the bell renders each type's copy correctly, the message
preview shows, unread/read visual state is right, click-through marks
read then navigates to the correct destination per type (`/network` for
both connection events, `/messages?with=<id>` for a message, `/invites`
for an invite), mark-all-read clears everything, and click-outside/
Escape both close the panel — with zero real console errors (the only
noise was the sandbox's proxy intercepting the external Google Fonts
request, unrelated to this code). `tsc --noEmit` and `wrangler deploy
--dry-run` both clean, 1706.35 KiB / 509.96 KiB gzip (up from 1614.76 KiB
before this).

---

## 2026-09-16 — Both password-login flags from yesterday's live testing, fixed

Founder asked for a status check, then asked to fix the two open flags
from testing the notification center against the just-landed password
sign-in feature: a live 500 on `NULL` token columns, and a speculative
interaction between the magic-link hash-recovery script and the new
password-reset flow. Neither had made it past a git commit message and
my own chat reply into HANDOVER.md/PROGRESS.md's actual body — a real
gap in yesterday's documentation, closed here along with the fixes.

**Fix 1 — `NULL` auth.users token columns 500ing password sign-in.**
Yesterday's live testing found `POST /auth/sign-in-password` 500ing for
the seeded `@icare-test.invalid` candidates, traced to GoTrue's Go
driver refusing to scan SQL `NULL` into its (non-nullable) string
fields for `confirmation_token` and similar columns — fixed live at the
time by hand-coalescing those seven rows. That was a patch, not a fix:
nothing stopped the next raw-SQL-seeded test account from reintroducing
the exact same gap.

Migration 0045 makes it durable: a one-time sweep coalescing all eight
of the affected columns (`confirmation_token`, `recovery_token`,
`email_change_token_new`, `email_change`, `phone_change`,
`phone_change_token`, `email_change_token_current`,
`reauthentication_token`) across every row in `auth.users` — a no-op
for real accounts, which were already confirmed clean — plus a `BEFORE
INSERT OR UPDATE` trigger (`normalize_auth_user_tokens`, mirroring
`handle_new_user`'s existing precedent for touching `auth.users`
directly) that coalesces the same columns going forward. GoTrue's own
writes already set these to `''`, so the trigger only ever changes
behaviour for a row that would otherwise have written a `NULL` — in
this project's history, that has meant exactly one thing: seeded by raw
SQL instead of a real signup.

Verified three ways, not just read: (1) a rollback-transaction insert
with `confirmation_token`/`recovery_token` explicitly `NULL` came back
as `''` before the row was ever readable — proves the trigger fires and
coalesces correctly; (2) a real, *committed* throwaway account
(`live-trigger-verify@icare-test.invalid`) seeded the same way, then a
real password sign-in against it through the live production API —
`200`, a real session, not a 500 — proves the fix holds against actual
GoTrue, not just my own reading of its error message; the account was
deleted afterward, cascade confirmed clean. (3) Sarah Osei's existing
account re-tested through the same live endpoint to confirm no
regression on the accounts already fixed by hand yesterday.

**Fix 2 — password-reset links could be silently swallowed by the
magic-link recovery script.** The hash-recovery script added 2026-09-14
(`landing.html`, `sign-in.html`, `employer-sign-in.html`,
`employers.html` — forwards any unhandled `#access_token=` hash to
`/verify`) predates yesterday's password-reset feature and had no way
to know a `#access_token=` hash could now also mean "here's a password-
reset token," not just "complete a sign-in." If Supabase's Redirect
URLs allow-list is ever missing `/reset-password` the same way it once
missed `/verify`, a reset link would fall back to one of these four
pages and get forwarded straight into a normal sign-in via `/verify` —
skipping the "set new password" form entirely. Not a hard failure
(GoTrue recovery tokens are valid session grants either way, so the
person ends up signed in) but exactly the wrong outcome for someone who
clicked "forgot password" because they couldn't sign in.

Fixed by making the existing recovery script type-aware rather than
adding a new one: GoTrue's implicit-flow hash already carries `type=`
alongside the tokens (`type=recovery` for a reset link, `magiclink`/
`signup` otherwise), so the script now checks for `type=recovery`
specifically and routes there to `/reset-password` — which already
knows how to read `#access_token=` from a landing hash, since that's
its own normal entry path — while every other type keeps going to
`/verify` exactly as before. Applied identically to all four pages that
carry the script.

Verified in a real Chromium against all four pages with three synthetic
hash shapes each (`type=recovery`, `type=magiclink`, `type=signup`):
recovery correctly lands on `/reset-password` with the hash intact,
both other types still land on `/verify` exactly as they did before
this change — seven checks, seven passes, no regression on the
2026-09-14 fix this builds on top of.

`tsc --noEmit` and `wrangler deploy --dry-run` both clean, 1749.23 KiB /
515.99 KiB gzip.

---

## 2026-09-16 — Sign-up now asks for a password too, OAuth buttons on sign-up too

Direct founder pushback on yesterday's two deliberate scope boundaries:
*"Sign ups should be asked for passwords! OAuth buttons should also
appear in Sign ups!"* Both were built out properly rather than just
removing a CSS rule, since both had a real reason behind them that
needed solving, not just deleting.

**Password at sign-up**: new `POST /auth/sign-up-password` uses
Supabase's `auth.signUp()` (not `signInWithOtp()`) — the one call that
both sets a password AND accepts the same `data` payload
`handle_new_user()` reads, so account creation still works exactly like
OTP signup, just with a password from the start. This meant
`/auth/verify-code` needed a real fix, not a copy-paste: a signup
confirmation code must be verified with Supabase's `type: "signup"`, not
`type: "email"` (the OTP flow's type) — verified this distinction is
real against Supabase's own type signature before writing it, added an
optional `type` field defaulting to `"email"` so every existing caller
is unaffected. Resending needed its own route too,
`POST /auth/resend-signup-code` (`resend({type:"signup"})`), since the
existing resend (`signInWithOtp`) would 400 against a signUp()'d account
correctly rather than silently working. `sign-in.html`/
`employer-sign-in.html` were restructured from a three-mode scheme
(signup / signin-password / signin-otp) to a cleaner two-independent-axis
one (`mode-signup` × `mode-otp` — four real combinations), since password
was no longer signin-only. Confirm-password field + its own show/hide
toggle added to signup mode.

**OAuth at sign-up — the real problem investigated before building
anything**: read `handle_new_user()`'s actual source first rather than
trust yesterday's own write-up. Correction to what was documented
yesterday: the trigger does **not** fail or skip account creation for a
roleless OAuth signup — its `CASE` clamp defaults an unrecognised/missing
`signup_role` straight to `'candidate'`. That means **candidate OAuth
signup already just worked**, no fix needed there at all — yesterday's
"would silently break every downstream page" note overstated the risk.
The real, narrower problem is only the **employer** side: an employer
clicking "Continue with Google" on `/employer/sign-up` would get
silently mis-rowed as a candidate, since `signInWithOAuth()` has no way
to say "this one's an employer" or supply an org name.

Fixed with a deliberately narrow, audited path, checked against
`pg_policies` and the trigger source before writing any of it (same
discipline as every other account-writing function here — non-negotiable
#2's badge-writing trap is the same class of mistake):
- `role`/`flow` now ride as JSON body fields into `POST /auth/oauth/
  :provider`, forwarded as plain query params on `redirectTo` (Supabase
  doesn't touch them, just redirects the browser to that literal URL with
  the session tokens appended to the hash) — so they arrive on `/verify`
  alongside the tokens, telling it which signup this actually was.
- New migration `0043_complete_oauth_employer_signup` — a
  `security definer` RPC that converts a just-auto-created candidate
  account to an employer one (deletes the auto-created
  `candidates`/`candidate_contact` rows, inserts `employers`/
  `employer_verification_requests`, flips `accounts.role` +
  `raw_app_meta_data.role`). **Guarded to only ever apply to an account
  created in the last 10 minutes** — deliberately not a general
  "change my role" function, so it can complete a signup in progress but
  can never re-role an established candidate with real profile data.
  Idempotent (a second call on an already-converted account no-ops
  rather than erroring).
- `/verify` now reads `flow=oauth-signup&role=employer`: if the resulting
  account role came back `candidate` (the safe default above), it shows
  a small inline "What's your organisation?" card instead of redirecting
  into candidate onboarding, which POSTs to the new
  `POST /auth/complete-oauth-employer-signup` and then continues to
  `/employer/home`.
- **Real bug found by testing, not by reading the code**: the org-name
  form's `submit` event listener was wired up *after* the magic-link
  hash-handling block's `return` — meaning on exactly the one code path
  that needed it (the OAuth/hash callback), the listener never attached
  at all. A Playwright test clicking the org-name submit button timed
  out waiting for a status element that should have updated instantly,
  which is what surfaced it. Fixed by moving the listener registration
  above the early return.
- Full-name backfill: OAuth providers populate `raw_user_meta_data`
  inconsistently (Google reliably sets `full_name`; some OIDC providers
  only set `name`), so a new small `PATCH /auth/me` (`{full_name}`) lets
  `/verify` backfill it from the session's `user_metadata` — but only
  ever when the account's own `full_name` is still empty, enforced
  server-side not just client-side.
- **Real gap found and fixed, not part of the original ask**: OAuth
  buttons on the signup page previously bypassed the Terms checkbox
  entirely — they're separate buttons, not part of form submission, so
  nothing ever validated it. Added an explicit guard on both sign-in
  pages: an OAuth click in signup mode is blocked with a clear error
  until Terms is checked.
- **Known minor gap, flagged not silently accepted**: a candidate OAuth
  signup still has no completion step, so `accounts.terms_version`/
  `terms_accepted_at` stay null for OAuth-created candidates — the
  click-time Terms checkbox gate is the real compliance action taken,
  there's just nowhere server-side yet to record which version they
  agreed to on this one path.
- Facebook still deliberately not wired (Meta business verification/app
  review, real added friction) — the route is generic enough that adding
  it is one allow-list entry plus a button, whenever wanted.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean.
Headless-Chromium tests: candidate + employer password signup (mismatch
and too-short password errors render correctly, valid submit posts the
right payload to `/auth/sign-up-password`), OAuth terms-gate on both
sign-in pages (blocked without Terms checked, proceeds with the right
`role`/`flow` body once checked), `/verify`'s employer OAuth org-name
step (card visibility, empty-org-name validation, correct payload to
`/auth/complete-oauth-employer-signup`), `/verify`'s candidate OAuth path
confirming the org card does NOT show and full_name backfill PATCHes
correctly, `/verify`'s signup-password code path confirming `type:
"signup"` is sent and resend hits the new `/auth/resend-signup-code`
route. Re-ran the full previous day's regression suite (updated for the
two-axis class/selector rename) — all still green, zero page errors
anywhere. Screenshot taken of the new signup-with-password card.

---

## 2026-09-16 (continued) — Blog ("Insights") built from an uploaded Next.js-targeted handover package

Founder uploaded `icare-blog-handover.zip` — a full blog build spec
(its own `HANDOVER.md`, 8 finished Markdown posts, a self-contained HTML
design prototype, `build_prototype.py`) and said "Let's build the
blogs." The package was written for a Next.js App Router codebase.

**Checked, not assumed, before writing anything**: called `list_repos` —
only `genesysc/icare` exists, and it's this Cloudflare Workers + Hono
repo, the one already serving `icareltd.com` live. There is no deployed
Next.js site for this to slot into. This exactly matches a decision
already on record in this repo (`HANDOVER.md` §3/§14): a separate
Next.js candidate-side codebase exists only as an uploaded design/logic
*reference*, explicitly never migrated to. So the blog was built by
porting the prototype's exact CSS and HTML structure (close to verbatim
— nothing about the approved design drifted) into this repo's own
conventions, replacing every Next.js-specific mechanism with a real
equivalent:

- **MDX/Zod → a committed generated file.** `content/posts/*.md` (all 8
  posts, git-tracked) are parsed by a new `scripts/build-blog-content.js`
  (Node, `marked`+`js-yaml` as devDependencies only — never bundled into
  the Worker) into `src/blog-content.ts`, a typed, committed data file —
  same "content in git" philosophy the handover itself asked for, just
  compiled once at authoring time (`npm run build:blog`) instead of on
  every Next.js build. Validates unique slugs matching filename, valid
  category, `seoTitle`/`metaDescription` length, ≥3 sources, ≥1 FAQ,
  every `relatedPosts` slug actually resolving — throws and refuses to
  write on any of those; warns (doesn't error) on a stale `reviewBy` or
  a >1min reading-time drift from the frontmatter's stated value, per
  the handover's own spec for that check.
- **React Server Components → real Hono routes.** `src/blog.ts` mounted
  at `/blog`: index, `/category/:slug` (6 hubs), `/feed.xml` (RSS 2.0),
  `/:slug/opengraph-image`, `/:slug` (8 articles). All server-rendered
  per request from the static data, nothing client-only.
- **`ImageResponse` → a real but simplified OG image.** No Satori/
  `ImageResponse` equivalent exists for Workers without a genuinely new
  dependency. `/blog/:slug/opengraph-image` 302s to the Unsplash hero
  cropped to 1200×630 instead of a composited branded card — a real,
  correct, working image either way, just not the text-overlay version.
  Flagged as scoped down, not silently dropped.
- **`next/image` → hotlinked `<img>` with explicit dimensions.**
  Unsplash's CDN (`images.unsplash.com/photo-{id}`) takes Imgix-style
  crop params directly, confirmed live via `curl` (200) before relying
  on it — no API key needed just to hotlink. `width`/`height` set on
  every image (CLS), `loading="lazy"` below the fold, `fetchpriority=
  "high"` on the hero (the `next/image priority` equivalent).
- **Unsplash API attribution → generic fallback, real pipeline wired but
  dormant.** No `UNSPLASH_ACCESS_KEY` was provided. `src/blog-images.ts`'s
  `resolveUnsplashCredit()` calls the real API and fires the required
  download-endpoint trigger when the key exists; until then, credit
  reads "Photo via Unsplash" linking only to `unsplash.com` itself —
  deliberately never a guessed per-photo permalink
  (`unsplash.com/photos/{id}` without the real title slug 404s, checked
  by hand with `WebFetch` before deciding this, not assumed).
- **Waitlist-capture band → real sign-up CTAs — a deliberate content
  correction, not just a stack adaptation.** The handover's own band
  assumed candidates were still pre-launch. They aren't: the 2026-09-14
  landing rebuild already replaced `landing.html`'s waitlist form with
  real `/sign-up`/`/sign-in` CTAs once the candidate product went live.
  Shipping a stale email-capture form next to an already-working signup
  flow would have been a regression dressed up as fidelity to the spec,
  so the blog's band and article-end CTA use the same real links
  `landing.html` already does. Employers still have a genuine waitlist
  (`employers.html`) — untouched, out of scope here.
- **`app/sitemap.ts`/`app/robots.ts` → new routes.** Neither existed
  anywhere in this repo before. Added `GET /sitemap.xml` (covers `/`,
  `/employers`, `/privacy`, `/terms`, `/blog`, all 6 category hubs, all
  8 posts with real `lastmod`) and `GET /robots.txt` (allow all,
  including AI crawlers — visibility in AI answers is a stated goal) in
  `src/index.ts`.
- **"Insights" added to nav + footer** on `landing.html` and
  `employers.html` — the two public marketing pages. Signed-in app pages
  (dashboard, rounds, etc.) deliberately left alone — different
  navigation purpose, out of scope.

**Real bugs found by testing, not by reading the code:**
- The prototype's own CSS declared `.mobile-share{display:none;...}`
  *after* the `@media(max-width:760px){.mobile-share{display:flex}}`
  block meant to override it. Equal specificity, later source position
  wins regardless of which rule sits inside a media query — so the fixed
  bottom mobile share bar never actually appeared at any viewport width,
  in the prototype or in the first port of it here. Copied faithfully
  (the CSS was ported close to verbatim) until a real Playwright check
  at 390px caught `isVisible()` returning `false` when the spec says it
  should be `true`. Fixed by moving the base `display:none` rule before
  the media query that overrides it.
- The handover's own frontmatter schema (§4) explicitly warned this
  exact thing could happen, and it did: post 5
  (`health-care-worker-visa-settlement-2026.md`) has both a `disclaimer`
  frontmatter field and its own inline Markdown blockquote making the
  same point. The first build rendered both as two separate visible
  notice callouts with the same warning text. Fixed in the build script:
  when `disclaimer` is set, the source's leading blockquote is stripped
  from the Markdown before conversion, so only the frontmatter version
  ever renders.
- Generic Unsplash fallback credit read as "Photo: Unsplash on
  Unsplash" — the per-photographer caption template applied unchanged
  even when falling back to the generic name. Fixed with distinct,
  honest phrasing ("Photo via Unsplash") for the fallback case.

**Testing note on images**: this sandbox's Chromium doesn't trust the
outbound proxy's CA certificate for arbitrary external domains
(`net::ERR_CERT_AUTHORITY_INVALID` on every `images.unsplash.com`
request), so hero/thumbnail images rendered as broken in the Playwright
screenshots even though the exact same URLs return a clean `curl` 200.
Verified the URLs and `<img>` markup are correct by other means (direct
`curl`, DOM attribute inspection) rather than trusting a screenshot that
can't actually succeed in this specific sandbox — this is a
test-environment artifact, not a shipped bug; production Workers and
real browsers have no such proxy in the path.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean
(1904 KiB / 559 KiB gzip, ~140KB growth from the 8 posts' embedded
pre-rendered HTML). Real local Cloudflare Worker (`wrangler dev`,
temporarily run against a copy of the config without the `ai` binding —
Workers AI needs a remote connection this sandbox has no
`CLOUDFLARE_API_TOKEN` for, and nothing blog-related touches it; the
real `wrangler.jsonc` was never modified) + Playwright: all 8 articles
and all 6 category hubs return 200, an unknown slug returns a real 404,
RSS and sitemap both validated as well-formed XML, every JSON-LD block
on a real article page parsed with 0 syntax errors
(`Organization`/`BreadcrumbList`/`BlogPosting`/`FAQPage`), TOC
click-to-scroll + IntersectionObserver active-highlight, copy-link
(clipboard + toast), correct per-platform share UTM params, mobile
viewport (390px — no horizontal overflow, share rail hidden, mobile bar
now correctly visible after the CSS fix, index excerpts hidden), dark
mode (`prefers-color-scheme` background genuinely switches), zero page
errors anywhere across every test.

**Open questions carried over from the handover's own §14, genuinely
unresolved, not decided unilaterally**: named author vs. "iCare
Editorial Team"; `UNSPLASH_ACCESS_KEY` (needed for real photographer
attribution — add via `wrangler secret put` to switch it on with zero
code changes); `Organization.sameAs` social profiles (none exist yet);
an analytics/consent tool (event hooks exist in the article script,
no-op without `gtag`/`plausible` present, no tool wired up); posting
cadence after the 8-post launch set; legal review of the immigration
post before it goes live.

---

## 2026-09-16 (continued) — Real Unsplash attribution wired for future posts

Founder provided a real Unsplash Access Key (via the Cloudflare dashboard,
as a Worker secret — not `wrangler.jsonc`, same pattern as `SENDER_API_KEY`).
Before declaring this "done," tested it directly against the live API
rather than assuming a valid key meant working attribution.

**Real problem found by testing**: `GET https://api.unsplash.com/photos/
1584515933487-779824d29309` (using one of the 8 launch posts' frontmatter
`unsplashId`) returned `404 "Couldn't find Asset"` — with the key
authenticating fine (no 401), ruling out a bad key. Investigated further:
fetched a real photo object from the API (`/photos/random?query=nurse`)
and found the actual shape — the API's own `id` field is a short string
like `d3fe9qJDqaI`, while the CDN hotlink URL it returns
(`urls.raw`) uses a completely different, longer identifier
(`https://images.unsplash.com/photo-1576765974257-b414b9ea0051?...`).
These are two genuinely separate identifiers for the same photo. The
content package's `heroImage.unsplashId` values are the CDN kind (that's
what was needed to build the offline prototype's base64-embedded
hotlinks) — never queryable via the API's `/photos/{id}` endpoint.

**Scope, matching what was actually asked**: "fix it for future posts,"
not re-pick images for the 8 already-published ones. Re-attributing
those by guesswork (reverse image search, fuzzy matching) risked
crediting the *wrong* photographer to a photo — worse than the honest
generic fallback already showing. Left alone.

**The fix**: new optional frontmatter field, `heroImage.unsplashPhotoId`
— the real API id, i.e. the last segment of a photo's
`unsplash.com/photos/...` permalink (naturally what someone gets if they
copy the URL from browsing Unsplash normally, rather than inspecting a
CDN image tag). `scripts/build-blog-content.js` now resolves it **once,
at build time**: calls `GET /photos/{unsplashPhotoId}`, extracts the
correct CDN id from the API's own `urls.raw` (never hand-reconstructed),
extracts the real photographer name + profile link, and fires the
required `download_location` trigger exactly once — all baked directly
into the committed `src/blog-content.ts`. `src/blog.ts`'s article route
now checks `post.heroImage.credit` first, only falling back to the old
per-request `resolveUnsplashCredit()` for posts that don't have it.

This is a better design than "call the API on every pageview," which is
what the original wiring did: zero runtime API dependency for posts
built this way (faster, keeps working even if the key is later rotated
or rate-limited), and the download-location trigger fires once at
publish time — the semantically correct moment per Unsplash's API terms
— rather than repeatedly on every reader's page load.

**Verified end-to-end before trusting it**, not just by reading the
code: resolved a real photo id (`d3fe9qJDqaI`) through the actual build
script (a temporary scratch post added to `content/posts/`, built, the
output inspected, then removed and the file rebuilt clean — never
committed) and confirmed all three pieces landed correctly in the
compiled output — the right CDN id (`1576765974257-b414b9ea0051`), the
real credit (`CDC` / `unsplash.com/@cdc`), and that the resulting hotlink
URL actually serves the image (`curl` 200). `tsc --noEmit` and
`wrangler deploy --dry-run` both clean afterward, bundle size unchanged
(the 8 real posts weren't touched).

---

## 2026-09-16 (continued) — OAuth sign-in bounced back to /sign-in after a real login

Founder registered both Google and LinkedIn OAuth apps (see HANDOVER.md
§6) and tried a real Google sign-in click-through. Reported: it accepted
the account picker, then dropped straight back to the sign-in page.

**Diagnosed from Supabase's own `auth_logs` first, not by guessing.**
Queried the exact time window and found a real `Login` action
(`login_method: oauth`, `provider: google`) for a pre-existing account
(`mjm.refugio@gmail.com`), immediately followed by `/callback` returning
`302`. That ruled out the obvious suspect — a Redirect-URL-allow-list
drift falling back to the Site URL, the exact bug this repo already hit
twice before (2026-09-14 signup link, 2026-09-16 password-reset link,
both in HANDOVER.md §6) — since that failure mode shows a *different*
log signature (no successful login logged at all). The handshake
genuinely completed server-side both times the founder tried it (two
full `authorize → login → callback` cycles six seconds apart in the
logs — the founder retrying after the first bounce, in hindsight).

**Root cause, found by reading `verify.html`'s hash handler next** since
the server-side leg was clean: it builds the session object it hands to
`icareSetSession()` from only `access_token` and `refresh_token` pulled
off the URL fragment — never `expires_in`. Every protected candidate
page (`dashboard.html`, `onboarding.html`, `invites.html`, `pipelines.
html`, `rounds.html`, `network.html`, `messages.html`, `credentials.
html`, `visibility.html`) carries its own copy of `icareIsSessionExpired
()` (`src/auth-client.js`), which reads `session.expires_at` and treats
a *missing* value as **already expired** — clears the session and
redirects straight to `/sign-in`. So the freshly-completed OAuth session
survived exactly long enough to pass `/verify`'s own `/auth/me` check
(bearer-token validation doesn't care about the session object's shape),
then got wiped the instant the browser landed on the next page. The
password/OTP-code sign-in paths never hit this, because `POST /auth/
verify-code` forwards Supabase's own full `Session` object (which
already has `expires_at`) straight through — only the hash-based path
(shared by OAuth callbacks and magic links) built its own, incomplete
one.

**Fix** (`src/verify.html`): compute `expires_at` from the hash's
`expires_in` the same way `supabase-js` itself does (`Math.floor(Date.
now() / 1000) + expires_in`), falling back to a literal `expires_at` if
GoTrue ever sends one directly, and carry `token_type` through too.
Verified the parsing logic in isolation (Node, `URLSearchParams` against
a synthetic hash) before shipping — confirmed `expires_at` comes out
correctly and `icareIsSessionExpired()` now evaluates `false` against
it.

**Shipped via PR #45**, not a direct `wrangler deploy` — this session
had no `CLOUDFLARE_API_TOKEN` in its environment, and this repo's
GitHub Actions workflow only deploys to production on a push to `main`
(same path the earlier password-login fix took as PR #44). Confirmed
live afterward by `curl`ing the deployed `/verify` page and checking the
fix's exact source is present. Founder confirmed both Google and
LinkedIn sign-in work end-to-end after this.

**LinkedIn's own error along the way**: after Google worked, LinkedIn's
click-through returned "The redirect_uri does not match the registered
value" — from LinkedIn itself, not Supabase or this codebase (confirmed
via `auth_logs`: Supabase's `/authorize` successfully 302'd to LinkedIn;
LinkedIn's own authorization page rejected it). Purely a LinkedIn
Developer Portal config gap — the app's "Authorized redirect URLs" list
was missing `https://blflbiwqflidltqflwew.supabase.co/auth/v1/callback`.
Founder added it; confirmed working on the next real click-through.

---

## 2026-09-16 (continued) — Missing notification dot + landing page nav/footer

Founder tested the notification center and landing page live and
reported three things:

**1. A real pending connection request had no unread dot.** Checked
directly (candidate's `connections`/`notifications` rows, not assumed):
the request was created 2026-09-14, a day before migration 0043 added
`notify_connection_request` — an `AFTER INSERT` trigger, which by
definition can't retroactively fire for a row that already existed.
Swept the whole table: exactly 3 pending connections repo-wide were
missing a notification, all pre-0043; every accepted connection,
message, and invite already had full coverage (0 gaps). Migration 0046
backfills the 3 missing rows, idempotently (`not exists` guard, safe to
re-run, not a trigger since 0043's own trigger already covers everything
from 2026-09-15 onward).

**2. "The Insights link is right at the very bottom"** — traced to
`src/landing.html`'s nav: `@media (max-width:430px){.navlink.plain{
display:none}}` simply deleted "For employers" and "Insights" from the
nav below 430px, with nothing to replace them — the footer was the only
way back to them on a phone. Replaced with a real mobile menu: "Sign up"
(the one conversion action) stays inline always; a hamburger-to-X toggle
button reveals a dropdown with the other three links. Desktop (>680px)
is visually unchanged — the toggle only appears below that breakpoint.

**3. "We don't have a footer, need to create one."** The existing
footer was one centered line of tiny mono text plus 5 inline links —
technically present but easy to miss as a footer at all. Rebuilt as a
real one: brand blurb, then Candidates/Employers/Legal columns, closing
with a copyright bar. Only linked to pages that actually exist (checked
`src/index.ts`'s registered routes rather than guessing — no `/about` or
`/contact` page exists, so none was invented).

**Verified before shipping**, not just by reading the diff: stood up
the actual `landing.html` on a local static server and drove it with a
real headless Chromium (Playwright, since this repo has no browser test
harness of its own) at both 375px and 1280px — screenshots confirmed
the hamburger opens/closes with the right links, the desktop nav is
byte-for-byte the same layout as before, and the footer reads correctly
at both widths before any of it reached production.

Shipped via PR #46, same path as #45 (no local deploy credentials this
session). GitHub Actions ran the deploy, confirmed `success`, and the
live page was `curl`ed afterward to confirm the shipped HTML actually
contains the new markup.

---

## 2026-09-16 (continued) — OAuth silently reused the wrong Google account

Founder tried to sign up a second candidate account with a different
Gmail address while already signed into Google elsewhere in the same
browser. Clicking "Continue with Google" never showed the account
chooser at all — it silently logged straight into the original account.

**Root cause**: `POST /auth/oauth/:provider` (`src/auth.ts`) called
`supabase.auth.signInWithOAuth()` with no `prompt` param. Google (and
any OIDC provider, including `linkedin_oidc`) treats an OAuth request
with no explicit `prompt` as permission to silently reuse an existing
signed-in session rather than showing the chooser — by design, not a
bug in Google's own flow, just the wrong default for a product where
someone might legitimately want to pick a *different* account than the
one already active in their browser.

**Fix**: added `queryParams: { prompt: "select_account" }` to the
`signInWithOAuth` call. `select_account` is a standard OIDC `prompt`
value (RFC-defined, not a Google-only flag), so it applies identically
to LinkedIn's OIDC provider too — no per-provider branching needed.
Confirmed on the deployed worker, not just by reading the diff: `curl`ed
`POST /auth/oauth/google` directly against production afterward and
checked the returned `data.url` for `&prompt=select_account` — present.

Shipped via PR #47, same PR-to-main path as #45/#46.

---

## 2026-09-16 (continued) — CV import "too long" error, a second time, with a garbled message on top

Founder reported CV import still failing: "This CV was too long for us
to process..." — plus the raw message actually showed a doubled,
garbled version, `"We couldn't read that CV (This CV was too long for
us to process. Try a shorter file, or fill it in yourself.). Try a
different file, or fill it in yourself."`

**This exact class of bug already had one fix attempt** (PR #31,
2026-09-11): a hardcoded `MAX_CV_TEXT_CHARS = 55000` truncation budget
against `@cf/meta/llama-3.3-70b-instruct-fp8-fast`'s 24000-token
context window. That PR's own note admitted it was never re-tested
live ("no PDF file available to upload through the sandbox"). **Root
cause of the regression**, found by walking `git log -S
MAX_CV_TEXT_CHARS`: a *later* commit (#33, same day) bumped the
constant from 55000 to 62000 in the *same* change that expanded the
professions/skills catalogues baked into the model's system prompt —
growing both sides of the same budget at once, with nobody re-deriving
the char limit against the real token ceiling. Computed the actual
math by hand against this session's own values (39 professions/43
skills/14 qualification types pulled live from `care-register`): the
old constant implied ~22,300+ estimated tokens against a 21,000-token
input budget — already over, using the code's own stated "conservative"
3-chars/token ratio, before any real-world tokenizer variance.

**Fix, two parts** (`src/candidates.ts`):
1. `MAX_CV_TEXT_CHARS` is now computed at runtime from
   `systemPrompt.length` (the real, current catalogue size) rather
   than a constant someone has to remember to revisit — verified this
   lands at ~58,500 chars / ~21,000 estimated tokens against the live
   catalogues, i.e. it now actually respects the budget it claims to.
   This can only shrink as the catalogues grow further, never silently
   drift back over budget the way the hardcoded version did twice.
2. If the model still throws a "maximum context length" error (the
   chars-per-token ratio is an estimate, and some CVs — dense tables,
   many short lines, non-English names — tokenize worse than English
   prose), retry once with the budget halved before giving up, instead
   of failing outright on the first miss. Genuine resilience against
   the estimate being wrong, not just a better guess at a fixed number.

**The garbled message itself**: `onboarding.html` was wrapping the
backend's `error_detail` — already a complete, friendly, candidate-
facing sentence with its own instruction — inside a second "We
couldn't read that CV (...)" template. Now shows `error_detail`
directly. Two other `error_detail` paths (`Model did not return
structured data`, `Model response wasn't valid JSON: ...`) were also
leaking raw model/provider text rather than a friendly sentence —
brought in line with the same discipline PR #31 already applied to the
main AI-call failure path.

**Verified, with a real limitation flagged rather than assumed clean**:
- The new budget math checked against the live DB's actual catalogue
  sizes (not estimated) — lands almost exactly on the 21,000-token
  target by construction.
- Built a real, large multi-page synthetic CV (Playwright rendering an
  HTML CV to PDF, ~34 employment entries with verbose descriptions,
  well over the truncation threshold) to drive an actual upload test.
- Deployed the fix to the `icare-staging` Cloudflare Worker first
  (triggered via `workflow_dispatch`, not the production path) —
  confirmed it builds and deploys clean.
- **Could not complete the actual upload round trip**: this session's
  permission classifier blocked the `POST` needed to sign in a test
  account and drive the request through Workers AI. Reverted the
  temporary test-account changes (password, email confirmation) made
  while attempting this, restoring it to its prior state. This needs a
  real re-test on the next CV upload attempt — said so explicitly to
  the founder rather than claiming full verification.

Shipped via PR #48, same PR-to-main path as #45–#47.

---

## 2026-09-17 — Google Analytics 4 wired site-wide, behind a cookie-consent banner

Founder asked to explore analytics for the blog's already-dangling
`share_click`/`outbound_click`/etc. event hooks. Built and fully
verified a Plausible implementation first (cookieless, usually no
consent banner needed) — then the founder said cost ruled it out and
asked for GA4 instead. The Plausible work was reverted cleanly before
shipping (confirmed via `git status`/`git diff --stat` matching exactly
the files touched, then `git checkout --`) — nothing from it reached
`main`.

Founder created a real GA4 property and provided the Measurement ID
(`G-00D0TMNYLD`). Wired it into every page — the 18 static HTML pages
and all three blog page types — but not as a bare `gtag.js` tag: GA4
sets cookies, which needs visitor consent first under UK GDPR/PECR
(unlike Plausible, unlike the site's own essential session storage).
Built a bottom-of-page Accept/Reject banner that gates whether `gtag.js`
is ever requested from Google at all ("basic" consent mode — no request
leaves the browser until the visitor explicitly accepts, not even a
cookieless ping). The choice persists in `localStorage`, so returning
visitors don't see the banner again.

Canonical source is the new `src/ga-consent.js` (not imported by any
route — same "copy verbatim into every page" convention as
`auth-client.js`, documented there). `blog-templates.ts` keeps its own
copy as a string constant for the same reason.

Verified with a real Playwright run against local `wrangler dev`
(temporary config, deleted before shipping) covering all 6 real
scenarios: fresh visit shows the banner and fires zero GA requests;
Accept loads `gtag.js` and persists `"granted"`; Reject persists
`"denied"` and never requests GA; a return visit with either value
already stored skips the banner and either loads GA immediately or
stays silent, matching the stored choice; the blog also shows the
banner. All 6 passed. `tsc --noEmit` and `wrangler deploy --dry-run`
both clean. `privacy.html`'s cookie section rewritten to name Google
Analytics and describe the consent banner, replacing the now-inaccurate
"we don't currently use third-party analytics" line.

---

## 2026-09-17 — "View another member's profile" (closes a gap both handover_3.md and the Rounds/Network/Messages/Profile spec flagged as undesigned)

Session started by reviewing five uploaded handover/strategy documents
against what's actually built. Two (Group Strategy, B2B Recruitment
Workflow) were already sitting in `docs/`, already reconciled in §14.
Three were new: `handover_3.md` (an older/parallel Next.js-track
handover, mostly superseded by the live Cloudflare Workers build —
its "no employer code yet," "Network is phase-2," "no Supabase wiring"
claims are all stale now), the Rounds/Network/Messages/Profile build
spec (almost entirely already shipped — Rounds naming, the progressive-
disclosure composer with its exact safeguarding line, venue-scoped
check-in, platform-wide @mentions, Helpful+Comment with no share
button, DBS hidden from peer surfaces, the two-tier identity badge,
gated messaging, the LinkedIn-style self-profile), and an iCare
Partner & Perks Strategy list (pure business-development content, no
corresponding build item, nothing in the repo to reconcile against).

The one real gap the audit surfaced: **viewing another member's
profile.** Network and Discover only ever rendered a name/headline/
town card with no click-through — the spec's own §6 explicitly says
"viewing another member's profile is a different screen, not yet
designed," and `handover_3.md` doesn't touch it either. Founder asked
to address this specifically.

**Design, following precedent already set elsewhere in this schema
rather than inventing new rules:**
- Identity (name, photo, headline, current employer) shown
  unconditionally to any candidate — matches the Sprint 24 "identity is
  free-for-all between candidates" correction already governing
  `network.html`/`rounds.html`. No connection gate on any of this.
- DBS never appears, full stop — non-negotiable #3, unchanged.
- Two fields this session chose to also withhold, without an explicit
  doc mandating it (flagged in HANDOVER.md §12 for the founder to
  confirm or override): right-to-work status, and registration numbers
  (only the register/regulator name shows, e.g. "NMC Registered," never
  the number). Both stayed off out of the same conservative instinct as
  DBS, and both roughly match the spec's own "member view" credentials
  treatment (locked/summary, no RTW/DBS detail) even though that
  section was written for the self-profile screen, not this one.
- Connect/Message actions reuse `network.html`'s exact states
  (pending/accepted, requester-side vs. addressee-side) rather than
  inventing a parallel interaction model.

**Backend — migration `0047_candidate_peer_profile.sql`:**
`candidates` itself has no candidate-peer read policy (only self /
verified-employer, from `0002`) — same reason `candidate_discover` and
`candidate_peer_feed` exist as views rather than direct table reads, so
this follows suit:
- New view `candidate_peer_profile` — one row per published candidate:
  identity fields, `about`, current role, and the same
  connection_status/connection_id/connection_requester_id computation
  `candidate_discover` already does, reused verbatim rather than
  re-derived.
- New view `candidate_peer_registrations` — register_name/regulator/
  expires_on only, never `reg_number`. Chose a view here (not a table
  policy) specifically because RLS is row-level, not column-level —
  a direct policy on `registrations` would have exposed reg_number to
  any peer through any query path, not just this endpoint, since
  `middleware.ts` runs every Supabase call under the caller's own JWT
  (confirmed by reading it) — RLS is the real boundary here, not
  application code discipline.
- Four new peer-read RLS policies (`employment_history`,
  `qualifications`, `candidate_professions`, `candidate_skills`) — all
  columns on these tables are already safe to show a peer, so a direct
  policy is enough, mirroring the existing verified-employer read
  policies from `0005` but for `current_role_is('candidate')` instead.
- Applied directly to the live `care-register` Supabase project via
  `apply_migration` (this project's existing convention, see §14).
  Ran `get_advisors` (security) after: the two new views flag as
  "security definer" same as the 11 other views already in this schema
  that use the identical pattern (not a new issue) — no other security
  regressions. Performance advisor shows the four new peer policies
  each triggering the same pre-existing "multiple permissive policies"
  WARN `candidate_professions`/`candidate_skills` already carried
  before this session (harmless, same trade-off already accepted
  there).

**API — `GET /candidates/:id/profile` (`candidates.ts`):** one
aggregate call (`Promise.all` across the peer profile view,
professions, skills, employment history, qualifications, peer
registrations, badges, and `candidate_peer_feed` filtered to that
candidate) — matches the shape `dashboard.html`'s own self-view
Promise.all already uses, just server-side into one response instead
of client-side into several.

**Frontend — new `src/member.html`, `/member?id=<candidate_id>`:**
read-only variant of `dashboard.html`'s LinkedIn-shaped layout — About,
Badges, Experience, "Qualifications & Registrations" (renamed from
dashboard's "Licenses & Certifications" specifically because DBS never
appears here), Skills, Activity — with no Edit links and none of
dashboard's self-only cards (Employer interest, Visibility, Account).
Identity badge computed the same way dashboard.html does, from
`candidate_badges` rows (`id_verified`/`dbs_certificate_verified`), not
from any RTW field — this page never fetches right_to_work at all, so
its "fully verified" bar is id+DBS-check only, a narrower definition
than dashboard.html's own three-condition version; flagged in the
page's own code comment rather than silently approximated as identical.

Wired in from both directions so the new page is actually reachable,
not a dead-end route: every person-item name in `network.html`
(Connections, Requests, Discover) now links to `/member?id=`, and
`rounds.html`'s feed post author name + avatar do too.

**Verified:** `tsc --noEmit` clean, `wrangler deploy --dry-run` builds
clean, migration applied successfully against the live project,
security/performance advisors checked post-migration (no new class of
issue, see above). **Not yet done**: no live click-through test in a
browser against real seeded data — flagging rather than claiming full
verification, same discipline as the CV-import entry above.

Not yet committed/pushed — working tree has these changes staged for
review before the usual PR-to-main path.

**Post-merge note (2026-09-17):** merged `main` into this branch before
opening the PR to pick up the GA4 work above, which had landed on
`main` in parallel. Only conflict was this file's own append point
(resolved by keeping both entries in landing order); `network.html`
and `rounds.html` auto-merged cleanly — both now carry GA4's inline
consent-banner script in `<head>` alongside this session's Network/
Rounds link-through changes. `member.html` didn't exist when the GA4
list above was written, so it was missing the same snippet — added it
here (verbatim copy of `src/ga-consent.js`, same as every other page)
rather than leaving a known-stale gap from day one.

---

## 2026-09-18 — Blog byline: new pen name for future posts only

Founder decided on the blog's open author question (HANDOVER.md §15):
switch from "iCare Editorial Team" to a pen name, "Charlie Xavier" — but
only going forward, not retroactively. The 8 launch posts' frontmatter
is untouched.

`scripts/build-blog-content.js`'s `parsePost()` now defaults `author` to
"Charlie Xavier" only when a post's frontmatter omits the field —
existing posts, which all set `author` explicitly, are unaffected.
Verified by rebuilding `src/blog-content.ts` and confirming zero diff
(`git status` showed only the script changed, not the generated file).
`tsc --noEmit` and `wrangler deploy --dry-run` both clean.

## 2026-09-18 — Daily health & social care news drafting automation

Founder asked for an automation that finds health/care/social-care news
worldwide daily and posts it. Walked through three decisions first
rather than assuming: news source (free RSS/Google News, not a paid API
— cost's been a constraint all session), review step (drafts for
review + founder approval, not auto-publish — unreviewed AI content
going live carries real factual/legal/copyright risk), and volume (one
roundup post/day by default, standalone posts only for stories backed
by 2+ independent sources).

Built as a **GitHub Actions scheduled workflow**
(`.github/workflows/daily-news-draft.yml`), not a Cloudflare Worker in
the literal sense — a Worker can't browse the web for free or open a
PR, so this runs where it actually can: `scripts/daily-news-draft.js`
fetches WHO/gov.uk/NHS England feeds plus 5 Google News RSS search
queries (verified every feed URL by hand first — several candidates
tried and dropped: CDC's RSS endpoints, ECDC, Community Care, CQC,
ModernHealthcare, McKnight's, HSJ, Skills for Care all 404'd/403'd/
redirected to nothing), clusters same-day items into stories by title-
keyword overlap, drafts via Cloudflare Workers AI's REST endpoint
(same `glm-4.7-flash` + structured-output pattern `candidates.ts`
already uses for CV extraction, called over plain HTTPS since GitHub
Actions can't use the `env.AI` binding), picks a hero image via
Unsplash's *search* API (slots straight into the existing build-time
attribution pipeline — zero new resolution code), and writes real
`content/posts/*.md` files. The workflow then runs the real
`build:blog` + `typecheck` and opens a PR — never pushes to main.
Branch name includes the run id specifically so a second day's run
can't silently overwrite a first day's still-unreviewed draft.

**Two real bugs found and fixed by testing against live feeds, not by
reading the code**: the initial clustering ratio (50%) false-positived
on a syndicated "Ask the Pharmacist" column running verbatim across a
dozen local outlets (only 2 distinctive words in the title, so any two
instances matched at ratio 1.0) — fixed with an absolute shared-word
floor alongside the ratio. The same ratio then missed real multi-outlet
coverage of a WHO story whose headlines used different wording across
outlets — loosened to 40%. Documented as a known, tested limitation
(no stemming — "nearing" vs "near" vs "approaching" never match) rather
than over-engineered away; the actual safety net is the human PR
review, not a perfect clustering heuristic.

**Verified end-to-end before shipping**: ran the real fetch+cluster
logic against live feeds (86 items, 5-8 clusters depending on
threshold), ran a full synthetic draft through `writePost()` and then
through the real, unmodified `build-blog-content.js` — compiled
successfully (9 posts with the test post added, clean 8 again after
removing it), confirming the generated frontmatter is genuinely
compiler-valid, not just visually plausible. `tsc --noEmit` and
`wrangler deploy --dry-run` both clean — this touches nothing the
Worker bundle includes.

**Not yet live** — needs one manual step only the founder can do:
`UNSPLASH_ACCESS_KEY` added as a GitHub Actions secret (it currently
only exists as a Cloudflare Worker secret, a different store).
`CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` already exist as Actions
secrets (reused from `deploy.yml`) — only needs widening if the token's
scope doesn't already cover Workers AI.

---

## 2026-09-18 — Confirmed peer-profile scoping; found and fixed a real gap in the employer-side dossier

Founder confirmed, in plain terms, exactly the design this session had
already guessed at for `member.html` (0047): other candidates/platform
users should only ever see a plain registration badge (e.g. "NMC
Registered"), never the underlying registration/PIN number, for
NMC/HCPC/any accreditation body — and never right-to-work status
either. Both become visible to an **employer** only once the candidate
has accepted that employer's invite for a specific job. `HANDOVER.md`
§12's open item is now marked resolved rather than open.

While verifying that the "employer, post-consent" half of that rule
was actually wired up (not just assumed), found it wasn't: RLS on
`registrations` (`registrations_shortlisted`, migration `0005`) has
correctly permitted an employer to read `reg_number` once
`candidate_consented_at` is set since that policy shipped, but
`get_candidate_dossier()` (`0019`) — the one function actually gated
on that exact condition, and the only place candidate detail reaches
the employer side at all (feeds `who_is_summary` in
`employer-chat.ts`) — never queried `registrations` or `right_to_work`
in the first place. So the number was correctly locked down the whole
time, just never actually shown to anyone post-consent either — a
real, previously-unnoticed gap, not the thing the founder was asking
about.

**Fix — migration `0048_dossier_includes_registrations_and_rtw.sql`:**
extended `get_candidate_dossier()`'s returned JSON with `registrations`
(regulator, register_name, reg_number, status, expires_on) and
`right_to_work`, inside the function's existing
`is_verified_employer() + shortlist.candidate_consented_at` gate —
no new gate, no RLS change, just filling in what the existing one was
supposed to already be returning. Applied directly to the live
`care-register` Supabase project via `apply_migration`.

**Not yet done:** no UI currently renders these two new dossier fields
anywhere on the employer side (they're only consumed by the AI
`who_is_summary` prompt/fallback right now, and the deterministic
`buildFallbackSummary()` in `employer-chat.ts` doesn't reference them
either) — the data is now correctly available post-consent, but
nothing employer-facing displays it as its own field yet. Flagged as a
follow-up, not blocking, since the founder's actual ask (correct
access control) is satisfied.

**Post-merge note (2026-09-18):** merged `main` into this branch before
opening the PR to pick up the blog byline/news-automation work above,
which had landed on `main` in parallel. Only conflict was this file's
own append point (resolved by keeping both sets of entries in landing
order) — no other files touched by both branches.

## 2026-09-18 — Real bug: peer profile view showed only About + Badges, nothing else

Founder tested `/member?id=...` live and reported seeing only the
header, About, and Badges cards on another candidate's profile —
Experience, Qualifications & Registrations, Skills, and Activity were
all missing, even for a candidate confirmed (by direct DB query) to
have 1 employment entry, 1 profession, 15 skills, and 2 badges on file.

**Root-caused with a real RLS simulation, not by re-reading the
migration and assuming it was right**: ran the actual failing queries
under `set local role authenticated` with `request.jwt.claims` set to a
real candidate's `sub`, via `execute_sql`. Confirmed `current_role_is
('candidate')` correctly returned `true` for the viewer, but the
*inline* `exists (select 1 from candidates c where c.id = ... and
c.is_published)` clause each of migration `0047`'s four peer-read
policies used evaluated to `false` even though the target candidate's
row genuinely has `is_published = true`. Reason: that `exists()`
subquery runs under
the *viewing* candidate's own RLS on `candidates`, and `candidates`
itself has never had a policy letting one candidate read another's row
directly (only self, or a verified employer, per migration `0002`) --
so the subquery always saw zero rows for any peer, silently failing the
whole `AND` condition. `candidates.ts`'s `Promise.all` then folds a
per-query RLS-empty result into `[]` rather than surfacing an error
(`professionsResult.data || []`), so the bug produced no visible error
anywhere -- just quietly-empty sections. About/Badges were unaffected
because they go through different paths entirely (a view that reads
the raw table under its owner's privilege, and a table with a
genuinely-public `using (true)` policy).

**This is the identical bug class migration `0029` already found and
fixed once**, in `connections_requester_insert`'s own `exists()` check
-- same root cause, same fix pattern: a `SECURITY DEFINER` helper
function (`candidate_is_published(uuid)`, already existing since
`0029`) that checks the one fact needed without granting broader row
access. `0047` should have reused that helper and didn't -- repeated
the exact mistake `0029`'s own migration comment describes.

**Fix — migration `0049`**: dropped and recreated all four peer-read
policies (`employment_history`, `qualifications`,
`candidate_professions`, `candidate_skills`) to call
`candidate_is_published(candidate_id)` instead of the inline subquery.
Applied directly to the live `care-register` project.

**Verified the fix actually works, not just that it applied cleanly**:
re-ran the same RLS simulation after the fix — all four counts flipped
from `0/0/0/2` to the correct `1/1/15/2`, matching the real data
exactly. Ran `get_advisors` (security) again afterward: no new issue
class, same pre-existing findings as before this fix.

**Lesson for future RLS work in this schema, written down so it isn't
repeated a third time**: never write `exists (select 1 from candidates
c where c.id = ... and c.is_published)` inline in a new policy on
another table — `candidates` itself is not peer-readable, so that
subquery is silently neutered by RLS regardless of intent. Always go
through `candidate_is_published(uuid)` (or a view, which reads under
its owner's privilege and isn't subject to this) when a policy needs to
know whether some *other* candidate's row is published.

## 2026-09-18 — member.html: show "No posts yet." instead of hiding Activity entirely

Founder tested the profile fix above and flagged a smaller, real UX
gap while looking at it: when a candidate genuinely has no posts, the
Activity card on `member.html` was hidden entirely (`card.hidden =
true`), rather than shown with a "no posts" message — a viewer had no
way to tell "this person hasn't posted" apart from "this section
didn't load."

`dashboard.html`'s own self-view already solved this correctly (a
permanent `data-posts-empty` note, toggled instead of hiding the whole
card) — `member.html`'s `renderPosts()` just hadn't matched that
pattern when it was first written. Fixed to match exactly: the
Activity card is no longer conditionally hidden, and a "No posts yet."
`<p class="empty-note" data-posts-empty>` shows/hides based on whether
`body.posts` is empty. `tsc --noEmit` and `wrangler deploy --dry-run`
both clean.

---

## 2026-09-18/19 — Candidate Home ("Rounds") news feed module

Built the news feed module from an uploaded handover doc + static HTML
mockup, same adaptation pattern as the blog handover earlier this
session (the doc assumed a Next.js codebase; rebuilt inside this repo's
real Cloudflare Workers + Hono + self-contained-HTML stack instead).

Founder offered three free-tier news APIs mid-build. Tested all three
directly: NewsAPI.org's free plan explicitly bans production use in its
own terms (checked directly, not assumed); webz.io's health category
surfaced a paid product placement as a top result even after query
filtering; newsdata.io returned real outlets, relevant stories, and
genuine per-article images with no production restriction found across
9 countries and 5 categories tested. Wired in newsdata.io, dropped an
earlier Google News RSS source entirely (its redirect links meant
og:image never resolved in practice — 0/100 in a verified test run;
newsdata.io items skip that unreliable path now, hitting 100% image
coverage in a re-test).

Two scope calls made explicitly rather than silently: kept the new
modules in `rounds.html`'s existing flat plum/teal visual language
instead of the mockup's glassmorphism (a real system-wide visual
migration is separate work, not a side effect of one content module),
and kept the app's existing shared bottom tab bar instead of replacing
it with the mockup's icon-only top nav (that nav is deliberately shared
across all 8 signed-in pages per nav-shell.html's own comment) — applied
just the auto-hide-on-scroll *interaction* to the existing top header
instead, verified against all 5 of the mockup's own stated scroll
states via Playwright.

Backend: migration 0048/0049 (news_items/news_item_likes/
news_item_comments + RLS, an app_secrets table + secret-gated RPCs for
the cron job — no service_role key, matching this repo's existing
boundary). src/news-ingest.ts runs as a 2-hourly Cloudflare Cron
Trigger (not GitHub Actions like the blog automation — this writes into
the live app database directly, and is aggregated headlines with real
attribution rather than AI-generated prose under the iCare byline, a
materially different risk profile that didn't need a PR-review gate).
Found and fixed a real volume bug (429 items/run on an early config,
capped to 9 sources + a 60-item image-resolution ceiling per run) by
testing against the live database via `wrangler dev --test-scheduled`,
not by reading the code.

Frontend: greeting header, the news module (lead + list, category
chips, like/comment/share), and a "Waiting on you" card (replacing the
old invite-strip) combining pending invites and pending connection
requests with inline actions — named per the handover's explicit
instruction, not "Tasks." Followed this app's own already-decided
privacy rule over the mockup's own example: a pending connection
request shows no name (identity only reveals on accept, migration
0027), even though the mockup's sample row showed one.

Verified: real RLS check via `execute_sql` simulating an authenticated
PostgREST session (not just the SECURITY DEFINER bypass) — confirmed
`news_feed` and a real like/comment insert both work correctly under
actual row-level security. Full Playwright pass against the real
`rounds.html` (mocked API responses, same `page.route()` + `file://`
pattern this repo's other dashboard tests use) covering every
interaction plus the dedicated nav-scroll test. `tsc --noEmit` and
`wrangler deploy --dry-run` both clean. No live click-through against a
real deployed session yet — flagged rather than overclaimed, same
discipline as the CV-import entries elsewhere in this file.

Two Cloudflare Worker secrets still needed before this actually
populates data (safe to deploy without them — the cron handler logs and
no-ops if `NEWS_INGEST_SECRET` is missing): `NEWS_INGEST_SECRET` (value
generated this session, already stored in Supabase, given directly to
the founder to match) and `NEWSDATA_API_KEY` (the founder's own key).

---

## 2026-09-18 — Removed employer nav/promotion from the landing page

Founder asked to remove the "Employers" tab and sub-tabs from
`icareltd.com`'s landing page — "we don't want recruiters/employers
signing in" — and explicitly invited pushback before touching anything.

**Pushed back rather than just implementing**: employer-pays is the
*only* revenue mechanism this whole build has (candidate-never-pays is
a hard non-negotiable), and `/employers`/`/employer/sign-in` are
currently the only employer acquisition/login path that exists at all
— removing the promotion without a plan risks pausing the entire
revenue side, not just tidying a nav bar. Also flagged a real
distinction the founder's phrasing blurred: removing nav *links* is
purely cosmetic — `/employer/sign-in` etc. stay fully live and
reachable by direct URL/bookmark/search index regardless, so "we don't
want employers signing in" needed clarifying as either an actual
access change or a promotion-only one.

Also surfaced something useful while investigating: `/employers`
(`src/employers.html`) already **is** a waitlist-only marketing page
with its own real waitlist form/counter (`POST /waitlist`,
`role=employer`) and a working confirmation email
(`employer-waitlist.ts`) — built once, apparently never linked to from
anywhere in the main nav/footer flow the founder actually uses. The
*real*, functional employer product (jobs, AI search chat, pipelines)
lives entirely separately at `/employer/sign-in` → `/employer/home`.

Asked two clarifying questions rather than guessing: (1) is this
temporary (pause self-serve, keep a door open via the waitlist) or
permanent (remove entirely, matches the standing multi-vertical
strategy of iRecruit eventually living on its own domain) — founder
chose **temporary, route to waitlist**; (2) should the actual sign-in
routes still work for someone who navigates there directly — founder
chose **yes, keep them working** (only the public promotion changes,
not access for an already-verified employer or a hand-sent link).

**Changes, `src/landing.html` only** (founder scoped this to the
landing page specifically):
- Removed the top-nav and mobile-nav "For employers" link entirely.
- Removed the mid-page "Hiring for a health or care team? → See iCare
  for employers" strip section, and its now-dead `.employers` CSS
  block.
- Footer "Employers" column relabeled "Hiring?", with its old
  "Employer log in" link (straight to the real, working sign-in)
  removed and its "For employers" link kept pointing at `/employers` —
  already the waitlist-only page described above, so this needed no
  new page or route, just removing the one link that bypassed the
  waitlist.
- `/employer/sign-in`, `/employer/sign-up`, `/employer/home` in
  `src/index.ts` are completely untouched — verified still returning
  200 via a local `wrangler dev` + `curl` check before and after.

**Deliberately left alone, flagged rather than silently expanded**:
`privacy.html`/`terms.html` still carry a footer "For employers" link
— out of scope, since the founder's ask was specifically about the
landing page.

**Verified**: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean,
and a real local `wrangler dev` run + `curl`/grep against the rendered
HTML confirming the nav/section/footer changes actually landed and
`/employer/sign-in`/`/employers` both still return `200`.

---

## 2026-09-19 — Rounds fully rebuilt to match the mockup: glass visual system + icon-only nav

Founder saw the initial news-feed ship (existing flat visual language,
existing bottom tab bar, both flagged as deliberate scope cuts against
the mockup) and asked for both to be built and shipped in full anyway.

Visual system: retargeted `rounds.html`'s existing CSS custom property
*values* to the mockup's actual palette (`#330072`/`#00A499`/`#F4F1F8`)
rather than rewriting every individual rule — every surface (composer,
existing feed, the news module, waiting-on-you) inherited the new look
from a handful of `:root` changes. `.card`/`.nav` gained real
`backdrop-filter: blur() saturate()` + translucent fills + the
mockup's own radial-gradient body background; font swapped Inter →
Public Sans. Scoped to this one page, not sitewide — the other 7
signed-in pages are untouched.

Nav: removed the bottom tab bar (`nav-shell.html`'s shared markup) from
`rounds.html` specifically, replaced with a second header row of the
same 6 destinations as icon-only links (same SVG paths as
`nav-shell.html`, for visual consistency even though this page no
longer shares its markup), reusing the auto-hide-on-scroll behaviour
already built in the first pass. `nav-shell.html` itself and the other
7 pages are untouched — deliberate, flagged navigational inconsistency
between Home and the rest of the app until a real sitewide nav
migration happens as its own piece of work.

**Verified, not just assumed unchanged**: re-ran the full Playwright
interaction suite from the first pass (greeting, both Waiting-on-you
row types including the connection-request privacy check, news
lede+list render, like, comment thread, share menu, category filter,
invite accept) against the redesigned page — identical results, zero
regressions. A new dedicated icon-nav test confirmed all 6 icons/hrefs,
the active-state highlight, and the Invites unread dot render and
behave correctly in the new 2-row header markup. Re-ran the 5-state
scroll test against the restructured header — identical results.
`tsc --noEmit` and `wrangler deploy --dry-run` both clean. Shipped
straight to production per the founder's explicit "do not stop until
deployed" — merged, deploy confirmed via GitHub Actions, confirmed live
via a direct request to icareltd.com/rounds.

---

## 2026-09-19 — News module: trimmed scroll length, list rows stacked (photo-on-top)

Founder feedback on the just-shipped redesign: fine leaving Home
visually different from the rest of the app, but the news section was
too much of a scroll on mobile, and the list rows (thumbnail-left,
text-right) needed to switch to photo-on-top/text-below.

`.news-item` in `src/rounds.html` changed from `display: flex` (84×84
side thumbnail) to a stacked block: `.news-thumb` is now a full-width
16:9 image sitting above the title/summary/source-row/actions, using
the same visual pattern the lede card (`.news-lede`) already had.
Summary text got a 2-line `-webkit-line-clamp` so a long paragraph
can't blow out a row's height.

Scroll length itself was cut by reducing how much loads up front, not
just by re-laying-out the same 20 items: `loadNews()` now requests
`limit=6` (1 lede + 5 list rows) instead of relying on `GET /news`'s
own default of up to 20. A "Show more" button under the list uses the
cursor pagination already built into `GET /news` (`?cursor=<published_at
of the last loaded item>`) to fetch further pages of 6 on demand,
appending via a new `appendNewsItems()` helper shared with the initial
render; the button hides itself once a page comes back short (fewer
than 6 items = no more to load).

**Verified**: a new Playwright test
(`test-rounds-news-stacked.js`) at a 390px mobile viewport confirms the
thumbnail now renders above the body (not beside it) at full row
width, confirms the line-clamp CSS value, confirms only 1 network call
and 5 rendered rows on initial load, and confirms clicking "Show more"
fires a second `/news` request with the right cursor, appends 3 more
rows, then hides the button once the (intentionally short, in the
test) second page is exhausted. Re-ran the original
`test-rounds-news.js` suite (greeting, waiting-on-you, lede, like,
comment, share, category filter, invite accept) unchanged — identical
results, no regressions. `tsc --noEmit` and `wrangler deploy --dry-run`
both clean.

---

## 2026-09-19 — News module: fixed the same story appearing 2-4 times from different outlets

Founder noticed the same headline populating multiple times. Confirmed
directly against the live `news_items` table rather than assumed:
found genuine wire-syndicated duplicates — e.g. "WA nurses threaten
strike action..." ingested 4 times (The Age / SMH / Brisbane Times /
WAtoday, all Nine-network reprints of the same AAP copy), "Sweden
consistently outperforms Canada..." 3 times (Postmedia's regional
papers), and the WHO workforce-gap story 3 times across WHO's own
release and two wire aggregators. Root cause: dedup only ever checked
`external_id`/URL, and every republishing outlet has its own URL for
byte-identical copy — this was a real content-quality bug, not
cosmetic.

Migration `0050_news_dedupe_syndicated_titles`: adds a
`normalized_title` column (lowercased, punctuation-stripped) to
`news_items`, and `ingest_news_item()` now checks for an existing
*different* item with the same normalized title within the retention
window before inserting — if found, returns that item's id instead of
creating a second row. A same-item refresh (matching `external_id`)
is unaffected and still goes through the normal upsert. One-time
cleanup as part of the same migration removed the pre-existing
duplicates (33 rows → 27), keeping the earliest-published copy of
each; verified safe first (zero rows in `news_item_likes`/
`news_item_comments` at the time, so nothing could be orphaned).

**Verified against the live database, not just reasoned about**:
re-ran the dedupe query post-migration (zero duplicate normalized
titles remain), then called `ingest_news_item()` directly with a
duplicate title/different external_id/different URL simulating a new
outlet's copy of an already-ingested story — confirmed it returned the
existing item's id and inserted no new row (`news_items` count
unchanged at 27, zero rows for the test `external_id`). No
frontend/route changes needed — this was entirely inside the ingest
RPC. `tsc --noEmit` clean (unaffected by the DB-only change, checked
anyway).

---

## 2026-09-21 — Diagnosed and fixed a fully stalled news cron, added a status endpoint

Founder noticed the news section hadn't changed since it was first
shipped. Checked `news_items` directly rather than assumed working:
confirmed the last successful ingest was 2026-09-18 23:05 UTC — the
exact moment of that session's own local dev testing, not a real
production run. The 2-hourly Cloudflare Cron Trigger has been firing
the whole time, but `wrangler deploy` (what CI runs) only ships code
and plain `vars`, never Worker secrets — `NEWS_INGEST_SECRET` and
`NEWSDATA_API_KEY` were flagged back at initial ship as needing manual
setup via the Cloudflare dashboard, and evidently never were. The
ingest function is written defensively for exactly this (logs and
returns early rather than crashing on a missing secret), so every real
cron run since deploy has been silently no-op-ing. Gave the founder the
exact values and the dashboard path to set both as Worker secrets —
that part isn't something I can do myself from here.

**Added `GET /news/ingest-status`** so this kind of silent stall is
visible going forward without needing a direct database query.
Migration `0051_news_ingest_status` adds `news_ingest_status(p_secret)`,
gated by the same shared secret the cron already uses (no new auth
mechanism, no service_role key). The route itself
(`src/news.ts`) is deliberately registered *before* the sub-app's
blanket `requireAuth` middleware, since checking on a stalled cron has
no reason to require a signed-in candidate session — it's
authenticated by the secret alone, passed as `?secret=`. Returns
`total_items`, `most_recent_fetched_at`/`published_at`,
`items_fetched_last_2h`/`24h`, and an `is_stale` flag (true once the
last fetch is >3 hours old — a one-cycle buffer over the 2-hourly
schedule).

**Verified without needing a live Cloudflare deploy or API token**:
esbuild-bundled `src/news.ts` standalone and called `.fetch()` on it
directly in Node against the real production Supabase project — no
secret → 401, wrong secret → 401, correct secret with *no* candidate
auth header → 200 with real live stats (proving the route is correctly
exempt from `requireAuth`), and a plain `GET /` with no auth header
still correctly 401s (proving the rest of the sub-app is unaffected).
`tsc --noEmit` and `wrangler deploy --dry-run` both clean.

## 2026-09-23 — Blog expanded to 13 posts, `llms.txt` added

Founder uploaded an updated `icare-blog-handover.zip` — same shape as
the one this blog was originally built from (2026-09-16), now with 5
more posts and an updated SEO spec. Checked it against the live build
before touching anything, same as every prior handover this session:
it's again written for a Next.js App Router codebase that isn't what's
deployed here — confirmed the live site is still this Cloudflare
Workers repo, so extended the existing blog (`src/blog.ts`/
`blog-templates.ts`/`blog-content.ts`) in place rather than starting a
second stack.

**Diffed the zip's 8 already-known posts against what's in the repo
first**, rather than assuming only the 5 new files mattered — found 4
had actually changed: `nhs-10-year-workforce-plan-delay.md`,
`social-care-fair-pay-agreement-care-workforce-pathway.md`,
`social-care-vacancy-rate-2026.md`, and
`uk-pharmaceutical-industry-jobs-skills-2026.md` each got a single
inline link added, cross-linking to one of the 5 new posts — exactly
the spec's own §7.5 rule ("every new post must also add a link from at
least one older post"). Copied all 5 new posts in and applied the 4
edits to the existing ones.

**Real build failure, not just a warning**: `npm run build:blog` hard-
failed on `health-bill-nhs-england-abolition-2026.md` — its `seoTitle`
was 61 characters against the documented ≤60 limit. Trimmed "NHS
England's Abolition" → "NHS England Abolition" (59 chars), same
keyword, same meaning. This is the build script's own Zod-equivalent
validation working exactly as designed (§15) — a genuine content error
caught before it could ship a truncated `<title>` tag.

**New `GET /llms.txt`** (`src/index.ts`) for the spec's §7.6 AI-crawler
convention: site description, links to `/blog` and the sitemap, and a
"handful" of posts (the spec's own wording, deliberately not all 13) —
picks the featured post plus the 4 most recently published, deduped.
Reused the exact `new URL(c.req.url).origin` pattern `sitemap.xml`/
`robots.txt` already use rather than inventing a new one.

**Confirmed already-satisfied rather than re-built**: the new spec's
§7.0 (canonical URLs must never be affected by tracking-param query
strings — the exact cause of Google's "Duplicate without user-selected
canonical" error) was already true here, since `blog-templates.ts`
builds every canonical from a fixed `SITE` constant + the post's own
slug, never from the request. Verified directly rather than trusting
the existing code's own comments: curled
`/blog/unpaid-carers-leaving-work-2026?utm_source=share&utm_medium=social`
and confirmed the rendered `<link rel="canonical">` still had no query
string.

**Noted, not fixed**: the build now warns that frontmatter
`readingTime` differs from the computed value by >1 minute on **all
13** posts, including the 4 untouched originals. Confirmed this isn't
something this session's changes caused by stashing them and
re-running the build against the unmodified state first — same
result. Left alone: it's a warning by design (§15), not an error, and
the founder's own frontmatter values aren't wrong, just computed
differently than the build script's word-count formula.

**Verified thoroughly, not just "it built"**: `tsc --noEmit` and
`wrangler deploy --dry-run` both clean. Ran a real local `wrangler dev`
and checked with `curl`: all 5 new article pages (200), all 6 category
hubs (200), `/sitemap.xml` (200, exactly 24 `<url>` entries — 5 static
+ 6 category + 13 posts), `/robots.txt` (200), `/llms.txt` (200),
`/blog/feed.xml` (200), and a real 404 for an unknown slug. Parsed
every JSON-LD block on a new post with `json.loads` (0 errors) and
both `sitemap.xml`/`feed.xml` with `xml.dom.minidom` (well-formed).
Verified all 4 new inline cross-links render as real `<a href>` tags.
Verified all 5 new posts' Unsplash hero image URLs return 200 via
direct `curl` — a real external dependency, not just internal logic.
Cross-checked every post's `relatedPosts` slugs resolve across all 13
files independently with a small Python/PyYAML script, rather than
only trusting the build script's own validation.

## 2026-09-24 — Rounds page: news moved from above the feed to a right-hand sidebar

Founder request: the news module sat on top of the Rounds feed; wanted it
separated to the right side of the screen with the network feed staying
in the middle. Pure layout change in `src/rounds.html`, no backend or JS
logic touched (all wiring is by `data-*` selector, so moving the news
card in the DOM didn't require a single JS change):

- `.wrap` widened 640 → 1060px and switched from a single centred column
  to a `flex-wrap` row (`justify-content: center; align-items:
  flex-start`).
- New `.main-col` (600px) holds the feed surface — "Waiting on you",
  composer, `Rounds` heading, feed list — so it stays centred as the
  primary column.
- New `.news-col` (330px, sticky `top: 116px` so it clears the auto-hide
  glass nav) holds the news card on the right.
- `data-home-content` now uses a `.home-grid` wrapper; the news card was
  moved into an `<aside class="news-col">` placed *after* the main
  column in the DOM.
- Responsive: below 960px viewport the `flex-wrap` drops the sidebar's
  sticky positioning and stacks feed-first, news-below, so the feed
  stays the primary surface at every width.
- `.greeting` max-width 720 → 950px so the page title stays visually
  aligned with the feed column's left edge on wide screens.

Verified with `npm run typecheck` (clean). Branch:
`feat/rounds-news-sidebar`.

---

## 2026-09-24 — Rounds news module paused (hidden from live site), daily-news-draft.js debugged but not yet proven reliable

Two separate news-related systems both proved unreliable enough this
session that the founder asked to pull the Rounds news module from the
live site "for now" rather than ship in a half-working state, and to
keep debugging the AI-drafted blog automation somewhere lower-stakes.

**Rounds news module — hidden, not deleted.** `<aside class="news-col">`
in `src/rounds.html` now carries a plain `hidden` attribute (this repo
already has a global `[hidden] { display: none !important; }` rule, so
this genuinely hides it rather than being overridden by `.news-col`'s
own `display: flex`), and the page's init flow no longer calls
`loadNews("")` — so a signed-in candidate no longer sees the "Today in
care & health" card at all, and the page makes zero `/news` requests on
load. Nothing else touched: `news_items`/migration 0048, `src/news.ts`,
`src/news-ingest.ts`, and the Cloudflare Cron Trigger itself are all
still in place and still running in the background — re-enabling is a
one-line revert (drop `hidden`, restore the `loadNews("")` call) once
the ingestion pipeline's reliability is actually resolved, not a
rebuild. Verified with a Playwright check: news column invisible, still
present in the DOM (1 element, just hidden), zero `/news` requests
fired, the feed column re-centers cleanly with no broken empty space.
`tsc --noEmit` and `wrangler deploy --dry-run` both clean.

**`scripts/daily-news-draft.js` — real bugs found and fixed, but still
not confirmed reliable.** This is the separate GitHub Actions blog-
draft automation (§17/§24 elsewhere in this doc), unrelated to the
Rounds cron above — it had never once succeeded since it shipped. Root
causes found and fixed this session, in order:
1. `CLOUDFLARE_API_TOKEN` (the GitHub secret this script and
   `wrangler deploy` share) was missing the Workers AI permission scope
   — deploy only needs `Workers Scripts:Edit`. Fixed by the founder
   regenerating the token with both scopes.
2. `callWorkersAI()` had no request timeout at all — a slow/hung call
   could block the whole CI job indefinitely.
3. The single "generate metadata + a 700-1000 word body + a faq array,
   all as one schema-constrained JSON blob" call reliably failed —
   raising `max_tokens` 4000→8000 just changed the failure from "empty
   response" to "every attempt times out at exactly 90s," pointing at
   slow schema-constrained decoding of a large embedded free-text field
   as the real bottleneck, not the token ceiling.
4. Restructured into two calls: the article body is now generated as
   plain unconstrained text (no `response_format` at all), then fed
   into a second, much smaller schema-constrained call that derives
   title/metadata/FAQ from the actual drafted text.
5. A timeout-tuning mistake on the *first* version of that split — gave
   both calls the same 60s budget, when the body call still needed the
   same generous timeout as before since only the schema was removed,
   not the output size. Split into `BODY_TIMEOUT_MS` (150s) and
   `METADATA_TIMEOUT_MS` (60s).
6. Added a `MIN_ROUNDUP_ITEMS = 3` floor after a live run showed all 5
   Google News RSS queries 503'ing (rate-limited from this session's
   own repeated test triggers), leaving 1 real item — asking for a
   600-900 word "roundup" of one headline is a degenerate request no
   amount of tuning fixes.

Every one of the ~7 real end-to-end test runs today still failed to
produce a mergeable draft, most recently confounded by that Google News
rate-limit rather than by the code itself — so **this is not yet a
confirmed fix**, just a documented trail of real, verified root causes
with real fixes applied for each. Founder's call: stop iterating against
the live production workflow (which was also burning real Cloudflare
API calls and hitting Google's rate limit on every test), and continue
debugging in a lower-stakes environment before re-enabling either
system. All commits from this session are already on `main`;
`scripts/daily-news-draft.js`'s `.github/workflows/daily-news-draft.yml`
schedule was left running (not disabled) since a failed scheduled run
has always failed safely — it just opens no PR — but nothing has
merged from it, so nothing reaches production either way.

## 2026-10-14 — Sponsored jobs / news handover reconciled; Phase 1 (Sponsor check) built

Full write-up, decisions and founder actions: HANDOVER.md §25. Summary:
- Founder overrode "no job postings ever" — sponsored-jobs board is in.
  No-cost news drafting only. Sponsor check + news usable before
  onboarding is finished. Sponsors tab added, Pipelines tab hidden.
- Applied to live DB: migration 0052 (as 0052a–e) — `sponsors`,
  `register_runs`, `sponsors_staging`, `sponsor_key()`,
  `search_sponsors()`, `match_sponsor()`, `sponsor_refresh_load`.
  `sponsors` is still EMPTY.
- NOT applied: 0053 (refresh begin/check/apply/complete + secret row) —
  the Supabase MCP tool holds DELETE/DROP statements for human
  confirmation and timed out unattended. Founder to paste it into the
  SQL editor, set `SPONSOR_REFRESH_SECRET` in GitHub Actions, run the
  workflow once.
- Measured: a 122k-row insert takes ~7.2s; anon's statement_timeout is
  3s — hence the chunked apply step.
- New: `src/sponsors.ts`, `src/sponsor-check.html` (/sponsor-check),
  `scripts/refresh-sponsor-register.js`,
  `.github/workflows/sponsor-register-refresh.yml`; `?next=` now honoured
  by sign-in/verify for candidates.
- Verified: `tsc --noEmit` clean, `wrangler deploy --dry-run` clean,
  sponsor_key parity with the Python matcher, CSV parser parity with
  Python on the real 14 Oct file. Not yet browser-tested against a loaded
  register (empty until 0053 is applied).
- Later same day: founder applied 0053 in the SQL editor + set the GitHub
  secret. First run failed on `delete from sponsors_staging` (pg_safeupdate
  requires a WHERE under PostgREST) — fixed to `where true`, founder
  re-applied. First load then succeeded: 122,031 sponsors, register
  2026-10-14; all handover acceptance checks pass (see HANDOVER §25).
  Branch not yet merged, so /sponsor-check and the daily Action aren't live.
- Shipped: PR genesysc/icare#59 squash-merged; /sponsor-check live on
  icareltd.com (checked: page 200, /sponsors/search 401 signed-out, Rounds
  links it, Pipelines tab gone; Playwright at 390px — no overflow, no JS
  errors, signed-out visit redirects to /sign-in and remembers
  next=/sponsor-check). Follow-up: an expired session on the page now
  redirects to sign-in instead of showing "register is being loaded".
- ⚠️ Deploy workflow shows FAILED (since 2026-09-24, runs 90 and 91) even
  though the code does go live: `wrangler deploy` uploads the Worker, then
  fails updating routes — "No access to the specified resource" on
  /zones/.../workers/routes. The CLOUDFLARE_API_TOKEN regenerated on
  2026-09-24 (to add Workers AI) lacks Zone → Workers Routes: Edit for
  icareltd.com. Founder to add that permission; until then every deploy
  is "red but live".

---

## 2026-10-15 — Daily news feature built (HANDOVER_daily-news, all of §5 except the digest)

Scope was the daily news feature only — sponsor-register/jobs work left
parked per the handover's §10 (no sponsor file touched except adding the
News tab to sponsor-check.html's copied tab bar, which the tab-bar
convention requires on every page).

**§3 open questions, asked before building anything:**
1. Pipeline shape — UNANSWERED. Went with the recommended default (a):
   extend the blog flow (Markdown in `content/posts/`, approval = merge
   a GitHub PR, published at `/blog/...`). No Supabase drafts table, no
   admin UI. Revisit if the founder picks (b).
2. Approver: Monique, daily.
3. Draft notifications: email to info@icareltd.com — as the RECIPIENT.
   Sender stays `hello@` per HANDOVER.md §2's firm rule (info@ is the
   Zoho human inbox; automated mail must never claim to be it).
4. Weekly digest: SKIPPED for now (no Sender.net group needed).
5. Advice wording: ship with the §6 footer until solicitor sign-off.
6. Design canvas: never received — built from rounds.html/blog styling.
7. Rounds layout: connections feed in the middle, news in the right-hand
   column (third-party sidebar stays hidden; the column now shows iCare's
   own news instead).

**Step 1 — drafter made reliable (`scripts/daily-news-draft.js`):**
- Official feeds first: added GOV.UK UKVI + Home Office Atom feeds
  (verified by hand with curl.exe 2026-10-15: both 200, 20 entries
  each). CQC/NMC/Skills for Care checked the same day — no usable
  RSS/Atom (404s, one HTML page) — documented in-code, not included.
- Google News throttled 5 queries → 3, 2s stagger between fetches,
  `GOOGLE_NEWS_ENABLED=0` kill-switch. Official feeds are now primary.
- Shorter outputs: body budget 2500 → 1500 tokens (roundup 400–600
  words, major 500–700) to stay inside Workers AI timeouts.
- Compliance baked into the prompt (§6): What changed / Who it affects
  / What to do next structure, Tier 1-link requirement for rule posts,
  ≤1 short quote per source, DBS-language ban, care-worker sponsorship
  dates, date-stamping facts.
- `writePost()` now stamps `newsType` (roundup/sector-news), `reviewBy`
  (+14 days — WARN-only nudge, not a blocker) and appends the §6 footer
  as a trailing blockquote (safe: the duplicate-disclaimer strip only
  touches LEADING blockquotes).
- New `--dry-run`: fetch + cluster only, no AI calls, no file writes.
- Workflow: fail-safe "draft ready" email step (to info@, from hello@,
  `continue-on-error`, skipped when secrets absent). Needs
  `SENDER_API_KEY` (+ optional `SENDER_FROM_EMAIL`) as GitHub secrets.

**Step 2 — post types:** `newsType` (rule-alert/explainer/sector-news/
roundup) validated-if-present by `scripts/build-blog-content.js`
(optional, so the 13 existing posts keep building) + added to the
`BlogPost` interface. Runtime already passed it through via `...fm`.

**Step 3 — zero-AI rule alerts (the reliable daily heartbeat):**
- Migration `20261015120000_0055_rule_alerts.sql` (FILE ONLY — not
  applied: no Supabase access in this session. Founder: paste into the
  SQL editor. CREATE-only, no DELETE/DROP, so it applies unattended):
  `rule_alerts` (title/url-unique/source/published_at/pinned_until =
  published+7d), candidate-only read policy, `ingest_rule_alert()`
  SECURITY DEFINER gated by the existing `news_ingest_secret` row.
- `src/news-ingest.ts`: same 2-hourly cron now also upserts UKVI/Home
  Office/DHSC headlines via that RPC — fail-soft, never fails the run.

**Step 4 — News tab + Rounds (`/news-feed` — `/news` was already the
third-party API, so the page took the handover's suggested free path):**
- New `src/news-feed.html` (sponsor-check's no-onboarding-gate pattern:
  content for every signed-in account, tab bar only past onboarding,
  employers pointed home). Pinned rule alerts ("Official source" pill
  for Tier 1 only — never "Verified"), then iCare explainers from
  `GET /news/icare-posts`, then the §6 footer. New routes in
  `src/news.ts`: `GET /news/rule-alerts` (pinned + recent),
  `GET /news/icare-posts` (BLOG_POSTS metadata, newest first).
- News tab added to all 10 tab bars + nav-shell reference + Rounds
  icon-nav (order: Rounds, Sponsors, News, Invites, Network, Messages,
  Profile). 7 tabs fit at 320px (verified, zero overflow).
- `src/rounds.html`: sidebar's third-party card stays `hidden`; a new
  visible "Care & health news" card shows pinned alerts + latest posts
  via `loadIcareNews()` (textContent-only rendering). Connections feed
  stays the middle column, per the founder's layout call.

**Step 5 — digest:** skipped per §3 Q4. No code.

**Real bug found and fixed along the way:** `npm run build:blog`
failed on EVERY post on this Windows machine (`missing frontmatter
block`) — all 13 files check out with CRLF (core.autocrlf, no
.gitattributes) while the parser's regex was LF-only. CI (LF) never saw
it. Fixed with `\r?\n` in `parsePost()`; rebuild diff is exactly 1 line
(the `newsType` interface addition), zero content churn.

**Verified:** `tsc --noEmit` clean; `wrangler deploy --dry-run` clean
(2190.59 KiB / 637.76 KiB gzip); drafter `--dry-run` live: 69 items, 8
major candidates, 48 roundup (Google reachable today, no 503);
`build:blog` 13 posts; Playwright (system Chrome) at 390px + 1440px:
news-feed renders 2 alerts + 1 post with active News tab, Rounds shows
the iCare card (3 rows) with third-party still hidden, all 9 other
pages carry the News tab, zero horizontal overflow anywhere, zero
pageerrors from the new code (remaining console noise is the file://
CORS artifact on pre-existing pages' own data fetches, same limitation
this repo's other file:// tests note).

**Still open (founder actions):** ~~apply migration 0055~~ — APPLIED
2026-10-15 by the founder via the SQL editor (confirmed successful).
Rule alerts populate on the next 2-hourly cron run — nothing to
backfill. Quick check anytime: `select count(*) from rule_alerts;`
(0 until the first cron run after applying, then growing);
`SENDER_API_KEY`/`SENDER_FROM_EMAIL` GitHub secrets for the notify
step; first real AI draft PR still unproven end-to-end (no Workers AI
call was made this session — deliberately, quota discipline);
third-party Rounds sidebar stays hidden; deploy workflow still red
(the Zone permission issue above — unchanged).

**Shipped 2026-10-15:** committed (`a8d3725`, 22 files, +1236/−29) and
pushed straight to `main` — deploy.yml deploys to production from there
(same path the §24 commits took). Confirm live on https://icareltd.com
(`/news-feed`, News tab, Rounds card) rather than the Action's colour,
per the red-but-live caveat above.

---

## 2026-10-19 — UK sponsored jobs board built (HANDOVER.md §27)

Founder: "start building the job board now… only accessible once someone
has created a profile… the job board tab needs to be visible in their
profile… I will give you a list of jobs later to upload."

- Migration `0056_sponsored_jobs` written and **applied** via MCP
  (create-only). Tables `sponsored_jobs`, `sponsored_job_applications`;
  RLS = onboarded candidates only; loader `upsert_sponsored_job(jsonb)`
  (exact register match → open, else review/hidden); daily
  `sponsored_jobs_recheck` wired into the register refresh script;
  `apply_to_sponsored_job`.
- `src/sponsored-jobs.ts` (`/sponsored-jobs/*`), `src/jobs-board.html`
  (`/jobs`), Jobs tab on every tab bar + Rounds icon-nav, Jobs board card
  on the Profile page. Narrow-screen tab-bar rule added (8 tabs overflowed
  320px by 51px before it).
- Verified: tsc, wrangler dry-run, SQL loader + RLS role simulation
  (rolled back), Playwright with a mocked API. Not yet exercised on the
  live Worker with a real session.
- Pending: founder's job list to load (see §27 for the exact call);
  where application notifications go; Reed/Adzuna.


## 2026-10-19 — First job source scraped: Renaissance Care

- Founder gave https://www.renaissance-care.co.uk/careers/ as the test site; health & care
  only, apply links out. Found the vacancy JSON endpoint, kept 43/62, loaded via
  `upsert_sponsored_job` (MCP). Scraper: `scripts/job-scrapers/renaissance-care.py`.
- All 43 landed as `review`/`name_only`: register town is Musselburgh, jobs are in other
  towns. Not worked around; founder chose "load hidden, decide later" (see HANDOVER §27a).
- Next: founder decision on multi-site employer matching; then more sites; re-run the
  scraper to refresh/close stale postings (closed postings aren't auto-closed yet).
- Not done: nothing pushed to main; no PR (not requested).

## 2026-10-19 — Second job source: Hamill Homecare

- 3 listings loaded hidden (`review`/`name_only`), same register-town mismatch as Renaissance
  (register: Glasgow; jobs: Stirling). See HANDOVER §27b. No dates on the site, so no expiry.

## 2026-10-19 — Multi-site matching (0057), location names, HCT via NHS Jobs

- Founder: list same-company vacancies at different locations and show location names → migration
  0057 (applied live), `location_name`/`register_town`, API + page changes. All 46 jobs went `open`.
- Third source: 10 sponsored HCT roles from NHS Jobs (hct.nhs.uk itself blocks this sandbox). See HANDOVER §27c/§27d.
- Verified: tsc clean; DB counts (Renaissance 43, HCT 10, Hamill 3, all open).
- Next: merge to `main` to ship the page/API change (asked for by founder); more sites.

## 2026-10-15 — Daily sponsor refresh found broken; fix prepared; remaining build handed over

- 06:20 UTC scheduled run never fired; a manual dispatch failed with
  `unauthorized` (GitHub secret ≠ `app_secrets.sponsor_refresh_secret`).
- Running the script from the session got further but
  `sponsor_refresh_check` timed out (anon 3s): DISTINCT sort over staging
  1.3s + anti-join 2.4s. Verified a function-level `set statement_timeout`
  does NOT help. Wrote migration 0054 (de-dup on load, row_hash +
  partial index for index-only checks, TRUNCATE staging at begin) and the
  matching script change. 0054 NOT applied (contains TRUNCATE/DROP —
  founder must paste). One failed `loading` run row exists from the
  attempt; 0054 marks it failed and clears staging. Live data = 14 Oct.
- Wrote `docs/HANDOVER_sponsored-jobs-news_remaining-build.md` for the
  next agent (Phases 2–5, open questions, gotchas, the refresh fix).

## 2026-10-15 — Sponsor work parked; news-only handover written

Founder: stop the sponsor-register work for now and move on to daily
news. genesysc/icare#61 left open and unmerged (not watched). Wrote
`docs/HANDOVER_daily-news.md` — the news-only handover for the next agent.

## 2026-10-19 — Blog post: Immigration Salary List closure (shipped)

- New post `content/posts/immigration-salary-list-closing-what-it-means.md`
  from the founder's handoff file → `/blog/immigration-salary-list-closing-what-it-means`.
  Blog is now 14 posts. Facts checked against the NHS Employers source
  (dates, £25,000, RQF 3-5, SOC 6131/3212/3111, "no further guidance").
- New reusable blog styles in `src/blog-templates.ts`: `.two-paths` /
  `.path` / `.path-after` (two-card comparison, teal vs purple border),
  `.notice-check` (purple-bordered callout), `.cta-row` / `.cta-btn`
  (purple button). Written as raw HTML blocks inside the Markdown.
- Choices made for the founder's "points to confirm": URL kept as
  `/blog/[slug]`; the "immigration round-up" sentence links to
  `health-care-worker-visa-settlement-2026`; byline "iCare Editorial";
  hero = Unsplash `1516841273335-e39b37888115` (staff in a hospital
  corridor — not "warm light"; swap if a better photo is chosen). CTA copy
  softened: jobs board and news feed described as "on the way" (they
  don't exist yet). CTAs → `/sign-up?next=/sponsor-check`.
- Parked migration 0054 moved to `docs/parked/` so `supabase/migrations/`
  only mirrors what's applied.

## 2026-10-19 — New-sign-up email alerts to info@icareltd.com

- Founder request: an email to info@ every time someone signs up.
- Migration 0058 (applied as 0058a/0058b): pg_net + pg_cron enabled;
  `signup_alerts` table (existing accounts back-filled as sent);
  `signup_alerts_claim()` / `signup_alert_done()` (shared secret
  `app_secrets.signup_alert_secret`, granted to anon like the news
  ingest); AFTER INSERT trigger on `accounts` → `signup_alert_ping()`
  (pg_net POST, errors swallowed so sign-up can never fail); pg_cron job
  `signup-alert-catchup` every 15 min, only pings when something's pending.
- Worker: `POST /internal/signup-alert` (src/index.ts) →
  `src/signup-alerts.ts` → `src/emails/new-signup-alert.ts`. Sent FROM
  hello@ (Sender.net) TO info@ — never from info@ (HANDOVER §2).
- Verified in a rolled-back transaction: a fake auth.users insert still
  succeeds, queues one ping, claim returns the right row, a second claim
  returns 0 (no duplicates); wrong secret → "unauthorized"; table not
  readable by anon.

## 2026-10-19 — Community activity, the honest way (HANDOVER §28)

- Founder asked for dummy accounts to make the community look bigger —
  declined; built the agreed alternative instead: iCare Team posts,
  real "This week on iCare" counts (Rounds + landing), personal invite
  links with join counts, opt-in welcome announcements.
- Migration 0059 applied via MCP; 3 team posts seeded. Test posts by
  "Michael Murillo" (ids 6–8) unpublished earlier the same day (hard
  delete needs founder approval — SQL given to her).


## 2026-10-19 — Source checks (nothing new loaded)

- myjobscotland.gov.uk: robots.txt `Disallow: /` → not scraped; employer list (100 in filter) checked against the register: 39 exact name matches (24 councils, Richmond Fellowship Scotland, Carr Gomm, …).
- totaljobs (Precious Homes): robots blocks query-string job pages and fetch failed; no "Precious Homes" on the register → not loaded.
- Carr Gomm (carrgomm.org, 19 live vacancies, no robots.txt): 18/19 adverts say "policy not to offer sponsorship" → NOT loaded (would contradict a "Licensed sponsor" listing). The 19th is a relief Appropriate Adult role, no mention.
- Richmond Fellowship: old careers URL now redirects to Waythrough (Recovery Focus) Workday site (robots allow `/Recovery_Focus_Careers/`; ~100 jobs, mostly England). Registered sponsor "The Richmond Fellowship Scotland" (Stepps) is a different entity from "Waythrough" (Bowburn, also on the register). Not loaded yet.
- Quarriers (careers.quarriers.org.uk, robots allow): the given vacancy shows no roles (closed/expired); Quarriers not found on the register → not loaded.

## 2026-10-19 — More source checks

- Waythrough (Workday, ~100 live jobs, robots allow): all 100 adverts read; only 1 mentions sponsorship and it refuses ("we do not currently offer sponsorship") → none loaded.
- Quarriers: no register entry under "quarrier*" (only unrelated quarries) → not a known trading name of a registered sponsor; nothing loaded.
- Balmoral Homecare (careers.balmoralhsc.co.uk, 22 live, register: "Balmoral Homecare Ltd", Prestwick, A rating): 3 adverts explicitly say they don't offer sponsorship; 19 are silent. NOT loaded yet — awaiting founder decision on whether silent-on-sponsorship care jobs should be listed.
- Avenues Group (register: Sidcup, A rating): vacancy listing only reachable via `/action/` URLs, which robots.txt disallows → not read.

- Balmoral: 19 silent-on-sponsorship adverts loaded (18 open, 1 hidden: Esteem Care Dumfries & Galloway Ltd not on register). See HANDOVER §27e. Live DB now 74 jobs, 73 visible.

- Bright Care (brightcare.co.uk, legal employer "Bright Care at Home Ltd", registered office Perth; register has "Bright Care at Home Ltd", Edinburgh, A rating): careers pages are generic role pages with a general Apply form, no individual dated vacancies → nothing loaded.
- Avenues Group: one advert supplied (Female Support Worker, Caterham, ref 6507; `/description/` path is not robots-disallowed) loaded as `avenues:6507` (silent on sponsorship; register "Avenues Group", Sidcup). Their search listing is still unreadable (`/action/` disallowed), so only individually supplied links can be loaded. Live DB: 75 jobs, 74 visible.

- Avenues, individually supplied adverts: loaded `avenues:6519` (Saffron Walden) and `avenues:6522` (Margate) alongside 6507 (Caterham); skipped 6557 Onboarding Coordinator (Sidcup, HR admin, not health/care). No closing dates on 6519/6522. Live DB: 77 jobs, 76 visible.

- Randolph Hill (randolphhill.com, robots OK; register "Randolph Hill Nursing Homes (Scotland) Ltd", Edinburgh, A): 17 care/nursing adverts read. Nurse adverts say "from time to time we offer sponsorship to nurses" → loaded 2 (`randolph-hill:muirfield-charge-nurse-day-duty`, `…staff-nurse-day-duty-4`; Staff Nurse advert header says Muirfield, body says Fidra House, recorded both). 15 care assistant adverts say "as a general policy we do NOT offer sponsorship to care assistants" → not loaded. Non-care roles (chefs, domestic, HR) skipped.
- Oakminster Healthcare (register: "Oakminster Healthcare Ltd", Glasgow, A; careers page says "We are able to offer sponsorship to Carers, Senior Carer Assistants and Registered Nurses"): vacancies are an embed from seemehired.com/jobs/filtered, which seemehired's robots.txt disallows; seemehired public job pages use numeric IDs with no employer name → not loaded. Need individual job links.
- Live DB: 79 jobs, 78 visible.

## 2026-10-19 — Sponsor register refresh fix (secret rotated); Inspire Wellbeing check

- Register refresh Action failing since ~17 Oct with `sponsor_refresh_begin failed (400): unauthorized` — GitHub secret `SPONSOR_REFRESH_SECRET` didn't match `app_secrets.sponsor_refresh_secret`. DB value rotated to a fresh 64-char value (never read back by the agent). **Founder must copy it into GitHub → Settings → Secrets → Actions → `SPONSOR_REFRESH_SECRET`** (`select value from app_secrets where key = 'sponsor_refresh_secret';` in the Supabase SQL editor), then run the "Sponsor register refresh" workflow manually. The agent cannot set Actions secrets (proxy 403) and was blocked from printing the value. Register data is still the 14 Oct file until then; the 15 Oct run row is stuck at `loading`.
- Inspire Wellbeing (inspirewellbeing.current-vacancies.com, Networx platform; register "Inspire Wellbeing Ltd", Belfast, A): the site's search endpoint returns `{"OK":false}` and the page shows "unable to find any roles" → no live vacancies found; nothing loaded.

- Right at Home UK (rightathome.co.uk; national company Senior Care at Home Ltd is a franchisor, not itself on the register). 23 local franchisees ARE on the register (e.g. Dundee/Angus/North Fife, Bridgend & Vale, Nottingham, Tyneside…). 19 offices have `/<office>/available-opportunities/<job>/` pages (67 pages read; robots OK) but they are undated "always recruiting" pages: no posted/closing dates, some clearly stale (COVID wording, "April 2025", a £10.15/h rate). Sponsorship: none say "sponsored"; Grantham says "UK APPLICATIONS ONLY - NO SPONSORSHIP"; Mid Cheshire has an application question "Do you require sponsorship for this role?"; the rest are silent. NOT loaded — awaiting founder decision (risk: listing filled/old vacancies with no expiry).

- Right at Home: loaded 53 undated "evergreen" job pages from 17 franchisee offices (`rightathome:<office>/<slug>`), each under its franchisee's exact register name, **30-day expiry (2026-11-19)** so they drop off unless re-checked; neutral generic descriptions + link to the office's advert. Excluded: Grantham (one ad says no sponsorship), 2 Mid Cheshire ads with a sponsorship question, COVID-era pages, "April 2025", Chiswick (£10.15/h), Loneliness Companion roles. All 53 `open`. Live DB: 133 jobs, 132 visible. Re-run/refresh needed before 19 Nov or they close automatically.

## 2026-10-20 — Notes promoted to main; Right at Home batch kept (founder decision)
- Founder asked to keep the 53 Right at Home jobs and promote to main. Board: 133 jobs, 132 visible.

## 2026-10-20 — Live-in carer register (migration 0056, pages + APIs wired)

Built the live-in carer register from the uploaded prototype + handover,
on this repo's real stack (Hono + static HTML + Supabase) rather than the
handover's Next.js assumption. Founder answered the open questions the
same day: follow the attached doc on payment copy (recorded as a scoped
override of §1 #1), existing signed-in members only, employer routes
under `/employers/live-in-search`, preferred-name-only in summaries, and
region+block matching with no geocoding. Full summary in `HANDOVER.md`
§27.

**New files:** migration `20261020120000_0056_live_in_carers.sql`;
`src/live-in-carers.ts`, `src/live-in-search.ts`,
`src/live-in-alerts.ts`; `src/emails/live-in-invite.ts`,
`src/emails/live-in-alert.ts`; `src/live-in-carers.html`,
`src/live-in-carers-success.html`, `src/live-in-profile.html`,
`src/live-in-search.html`. Patched `src/index.ts` (routes, page GETs
before the `/employers` API mount, UUID-constrained detail route),
`src/jobs.ts` (nullable `live_in_regions`/`live_in_blocks`, enqueue on
create/edit, revoke on close), `src/news-ingest.ts` (flush before any
early return).

**Fixed while wiring, not in the original draft:**
- `/me`'s invite embed returned null job details — `jobs` has no
  candidate read policy. Replaced with a `live_in_carer_invites` view.
- Closing a job tried to update invites, but employers have no UPDATE
  policy there. Replaced with the ownership-checked
  `revoke_live_in_invites_for_job()` RPC, which also avoids letting an
  employer mark their own invite accepted.
- Consent history logged a fresh privacy grant on every save. Now
  append-only on actual change.
- The "compensating delete" after a failed consent insert had no DELETE
  policy (silent no-op). Now a narrow `discard_live_in_profile()` RPC
  that only removes an own, consent-less row.
- Added specialisms/languages to the edit form; registration data was
  otherwise uneditable. Removed a no-op self-assignment.
- An empty rate field validated as £0. Now rejected, matching the
  required field. Returning carers hitting `/live-in-carers` are
  redirected to `/live-in-profile` instead of getting a 409 on submit.

**Verified:** `tsc --noEmit` clean; `wrangler deploy --dry-run` clean
(2305.41 KiB / 663.72 KiB gzip). No live/runtime test possible — the
migration isn't applied yet.

**Still open:** apply `0056` via the SQL editor (no destructive DDL),
then smoke-test `/live-in-carers`, `/live-in-profile`,
`/employers/live-in-search` and its detail route logged in at
390px/1440px. Weekly digest is enqueued but unbuilt; hard delete still
soft pending the retention decision; `NEWS_INGEST_SECRET` must be set
and match `app_secrets` or alert/invite email no-ops.

## 2026-10-21 — Live-in carer register merged onto current main (not shipped yet)

- Founder uploaded `icare-live-in-register-2026-10-21.zip`: a full repo
  snapshot from a separate session = main @ eaaa366 (15 Oct) + the live-in
  register (HANDOVER §29). Extracted the exact base→snapshot diff
  (CRLF-normalised; only live-in files changed) and 3-way-applied it onto
  current main. Conflicts only in docs + `src/index.ts` imports (kept both).
- Migration renumbered 0056 → **0060** (`0056` is the jobs board on main).
  Not applied. Checked live DB: no `live_in_*` objects exist, no clashes.
- `live-in-profile.html` tab bar synced to the current 8-tab bar (it had
  the pre-Jobs-tab copy) + the 380px rule; nav-shell list updated.
- `tsc --noEmit` and `wrangler deploy --dry-run` clean. Still never
  runtime-tested (needs 0060 applied). Waiting on founder before merge.

## 2026-10-21 — Debug pass on the live-in register + production secret fix

Founder: "DBS is not a required step, they can skip it… before any of this
ships, debug and fix everything you find that is wrong". Founder also said
the employer side isn't really built, so don't prioritise it. Employer-side
fixes below are the security/broken-flow minimum only.

**Shipped to live now (existing production bug, not live-in):**
- `0061_secret_null_check` APPLIED. `ingest_news_item`,
  `prune_stale_news_items`, `news_item_known_external_ids`,
  `news_ingest_status`, `ingest_rule_alert` used
  `if v_secret is null or p_secret <> v_secret` → a NULL `p_secret` skipped
  the check, so anyone with the public key could insert fake news or
  official rule alerts. Rewritten to `is distinct from` in place (grants
  kept). Live check: 0 vulnerable functions left; news sources all look
  genuine, no sign it was abused. **Rule for new code: always
  `p_secret is distinct from v_secret`.**

**Fixed in 0060 / live-in code (still NOT applied/merged):**
- Employer could insert an invite already `accepted` → unlocked carer
  name/email/phone. Insert policy now requires `status='sent'` and
  `responded_at is null`.
- Employer invites could never be created at all: the policy's subquery on
  `live_in_carers` ran under the employer's RLS (no rows). Now a definer
  helper `live_in_carer_invitable()`.
- Invite guard: a carer could move a revoked/expired invite to accepted (or
  any status). Client updates may now only go `sent` → accepted/declined
  with `responded_at`.
- `claim_live_in_alerts` / `live_in_invite_recipient`: same null-secret
  hole (would have leaked carer emails). Fixed.
- Claim now re-checks alerts on + email consent + public + not deleted at
  send time; new `release_live_in_alert()` un-claims on a failed send.
- "Weekly summary" carers were never emailed (only `instant` was ever
  claimed). Weekly rows now claimed on Mondays (UK) and the Worker groups
  each carer's roles into one email.
- Alert email: `escapeHtml(null)` crash would drop a whole batch; the
  "Start" line showed the carer's own date as the job's (jobs have no start
  date) → removed; copy no longer implies an invite exists.
- A carer who deleted their profile could never re-register (409 on the
  unique `user_id`) → POST revives the soft-deleted row.
- DBS number save failing after the profile was created returned 400 → the
  retry then 409'd. Now non-fatal.
- Invite list showed `expired` as "New".
- Copy: DBS optional/skippable; "premium membership" line removed (no such
  product; contradicted `/terms`). HANDOVER §1 #1 note updated.
- Local tests (Postgres 16 harness, Supabase default grants): 12 RLS/RPC
  cases pass. Harness moved to `/srv/pgtest` (the scratchpad perms get
  reset and kill the server).
- Not reviewed in depth (employer side, deprioritised): `live-in-search.ts`
  / `.html`, employer-home changes.

## 2026-10-21 — Live-in: iCare-posted vacancies + "I'm interested" (not shipped)

- Founder: iCare uploads live-in vacancies manually for now; registered
  carers are notified each time. Built into 0060 (still not applied):
  `live_in_vacancies`, `live_in_vacancy_interest`, publish trigger + pg_net
  ping, interest claim/done RPCs; alert ledger now keyed on `vacancy_id`.
  Employer-job enqueue removed (jobs.ts calls gone). HANDOVER §29.1 has the
  decisions and the insert template.
- Worker: `/internal/live-in-ping`, `flushLiveIn()` (alerts + interest) on
  the ping and the 2-hourly cron; new `emails/live-in-interest.ts` (to
  info@); alert email now shows title, area, block, rate (basis + amount)
  and start date.
- UI: "Live-in vacancies" card on `/live-in-profile` (Invites card hidden
  unless the carer has one); "Live-in care" card on the Jobs tab;
  registration copy updated to the iCare-posts-vacancies flow.
- Tests: local Postgres — vacancy posts queue alerts for every opted-in
  carer (none for alerts off), re-open doesn't duplicate, interest is
  once-only, own-row only, needs a profile + open vacancy, info@ claim
  returns details, null secret rejected, members can't insert vacancies,
  anon can't read. Playwright mocks at 390px: profile + Jobs card (both
  registered and not). tsc clean.


## 2026-10-21 — Nav revamp: labels + Messages/Profile moved to the header (not shipped)

- Founder: tab icons need their names under them; Messages + Profile
  should sit top-right by Sign out (chose "icons top-right" over a
  hamburger). Tab bar is now 6: Rounds, Sponsors, Jobs, News, Invites,
  Network. Every signed-in page (the 13 in nav-shell.html's list) has a
  Messages icon + a Profile icon top-right; Profile opens a menu
  (My profile, Sign out — the button keeps `data-sign-out`, so each page's
  existing handler still works). Rounds' top icon-nav now has labels.
  The 8-tab 380px squeeze rule became a lighter 360px one.
- Applied by one script so every copy is identical; nav-shell.html updated
  as the canonical copy. Playwright (mocked APIs) at 320/390/1280: no
  horizontal scroll, 6 tabs on every page, menu opens/closes (outside
  click, Esc), Sign out still calls /auth/logout.
- Founder: "the live-in page should be under Jobs". `/live-in-profile`
  now highlights the Jobs tab (not the header Profile icon); the Jobs-tab
  "Live-in care" card always shows (registered + no vacancies → "Your
  live-in profile"); the Live-in card was removed from the Profile page.

## 2026-11-17 — Jobs board: request access + approval (HANDOVER §30)

- Founder: "I thought we'd put up a wall… new users would need to request
  access" (the code only required a finished profile) → "build 2 and ship".
  Migration `0062_jobs_board_access`, `src/jobs-access.ts`, routes, cron
  flush, locked-state UI on `jobs-board.html`.
- Tested: local Postgres (finished-not-approved sees 0 jobs and cannot
  apply; unfinished cannot request; request pings once; member can't read
  the table or approve themselves; null/bad tokens find nothing; decline →
  approve → repeat gives the right `changed` flags; approved sees jobs and
  applies; back to requested hides them again; anon can't call member
  RPCs). `wrangler dev` with a mocked Supabase: review page escapes names,
  404 on bad/short tokens, approve emails once, junk action 400, ping
  needs a secret. Playwright 390px: all four locked states, request click,
  live-in card visible while locked, no console errors.
## 2026-10-31 - Career coaching landing page

- Added new standalone landing page at /career-coaching (alias /coaching) in src/career-coaching.html, implementing the approved 'Career Coaching + Tailored Support' handover (Board B, emotional version + tailored support).
- Brand: Genesys navy/gold, Fraunces + Public Sans; sections: hero, at-a-glance tiles, sound familiar, paths, honesty about sponsorship, how we walk, in your corner + tailored support grid, price, coach, FAQ, final CTA, footer disclaimer.
- Wired import and routes in src/index.ts; added /career-coaching to sitemap. Typecheck and wrangler dry-run pass.


## 2026-11-17 — Career coaching linked from the home page

- Founder: "have the career-coaching page visible in the home page".
  `landing.html` now links `/career-coaching` from the top nav, the mobile
  menu and the footer's Candidates column. The page itself (another
  session's work) is untouched. NOTE for the founder: that page still says
  "Offer ends 5 November" / code CC20 — past as of 2026-11-17.
- Founder: "remove the banner and the CC20 code". `career-coaching.html`:
  removed the "Offer ends 5 November" badge, the CC20 code (price card,
  hero line, and the "Is the discount code still valid?" FAQ). The page now
  shows the full price, £499. The Stripe payment link was not touched; if
  Stripe still accepts CC20, deactivate the promotion code there.

## 2026-11-19 — Home Instead and Caremark lists (see HANDOVER §27h)
- Home Instead: 30 names checked, nothing loadable (generic application pages; API robots-disallowed; homecare.co.uk bot-walled).
- Caremark: 35 names; 2 positive-sponsorship adverts loaded (Southampton, Guildford & Woking); 12 silent adverts held for a founder decision; most Caremark adverts refuse sponsorship.
- Daily job sync (Stage 1) is built and tested on the branch; PR/merge still waiting on the founder.
- 2026-11-19: loaded the 12 silent Caremark adverts on founder approval (Caremark total 14 open). Board ≈ 147 jobs. Caremark not yet part of the daily sync (expiry 2026-12-19).

- Founder: "FAQ section: remove the refund part" (career coaching). Removed
  the "What if I change my mind?" FAQ item. NOT removed (not asked): the
  refund sentence under the price card's button, and the refund line in the
  page footer's legal text.
- Founder: "remove the other refund lines too". Career coaching now has no
  refund wording anywhere (price-card line and footer legal line removed).
  Reminder given: UK online buyers normally have a statutory 14-day cancel
  right regardless of page wording.

## 2026-11-19 — One-off "finish your profile" email (migration 0063)

- Found why Network looks empty: Network lists only published profiles; 9
  of 34 candidates have finished onboarding, 23 are stuck at step 1 (20 of
  them signed up after 14 Sep — nobody since then has finished).
- Founder asked for a nudge email + a Sender group; the Sender MCP can't
  create groups (only add to existing ones) and can only draft campaigns, so
  the founder said "send it individually". Built: `onboarding_nudges` table,
  `claim_onboarding_nudges` / `onboarding_nudge_done` (secret-gated),
  `onboarding_nudge_ping()` (run by hand), Worker `/internal/onboarding-nudge-ping`,
  `src/onboarding-nudge.ts`, `src/emails/onboarding-nudge.ts`. Not on any
  cron. Each member is emailed at most once ever.
- Eligibility: active candidate, onboarding not done, signed up > 24h ago,
  email CONFIRMED, not @icare-test.invalid / @genesysconsultancy.co.uk /
  @icareltd.com. Live count before sending: 20 of the 25 (4 unconfirmed
  emails + 1 staff address skipped).
- Sent via Sender transactional from hello@ (never info@). Tested local
  Postgres (null secret, eligibility, no double claim, release on failure)
  and `wrangler dev` with a mocked Supabase.

---

## 2026-11-30 — Admin portal phase 1 (HANDOVER.md §32)

Founder asked whether an admin portal exists (only `/admin/sourcing` did) and
for: members list, jobs-board access requests, and an employer-outreach email
facility via Zoho. Built `/admin` (overview, members, access requests with
approve/decline, applications) on migration `0067_admin_portal` (applied via
MCP; create-only), `src/admin.ts`, `src/admin.html`, tests in `tests/admin/`.
Employer outreach (phase 2) NOT built — needs the sender-address decision and
Zoho API credentials; see §32. Also noted: main had advanced well past the
Oct-19 checkout (228 jobs loaded earlier; sourcing tool; access-request flow).

---

## 2026-11-30 (later) — Admin: give jobs-board access without a finished profile

Migration `0068_admin_grant_jobs_access` (applied via MCP, create-only):
`profile_waived`/`granted_by` on `jobs_board_access`, `candidate_jobs_access()`
= approved AND (finished profile OR waived), `admin_set_jobs_access()`.
`POST /admin/api/members/:id/jobs-access {grant}`, Give/Remove access buttons
in `/admin`, banner on `/jobs` for unfinished profiles, email wording variant,
`onboarded` on `/sponsored-jobs/status`. Tests added (119 pass). See HANDOVER
§32 update.



---

## 2026-12-02 — Career Coaching service agreement (HANDOVER.md §33)

Founder asked for a document tying each Career Coaching buyer to the services
and the no-refund-once-resources-committed term. Designed (brainstorming →
spec → plan, in `docs/superpowers/`), then built TDD, inline. Built: migration
`0069` (NOT applied to live; verified on scratch Postgres via
`tests/coaching/behaviour.sql`), `/coaching/*` API incl. Stripe webhook with
signature check, `/admin` → Coaching (mark paid; manual trigger for payments
made outside the system), enrol/confirm/agreement pages, five emails, cron
reminders. `/career-coaching` CTAs now go to the enrol step instead of Stripe.
Tests: 194 pass. Pending founder: apply migration, Stripe webhook secret +
Payment Link terms checkbox, solicitor review (wording + shared candidate
account vs §1.1). Not built: bank-feed matching, clearing amount mismatches.

## 2026-12-02 (later) — Sign-up coaching terms + go-live

Founder clarified: agreement should happen at sign-up (membership + optional
coaching terms in the same tick-box), admin manual trigger for non-Stripe
payments. Done: reworded candidate sign-up box + `/terms`, terms version
`2026-12-02-coaching`, OAuth sign-ups now record terms version (write-once
`PATCH /auth/me`). Review (opus) found 4 Important issues, all fixed (see
HANDOVER §33). Card button hidden until `STRIPE_WEBHOOK_SECRET` is set.
Migration `0069` applied live. Tests 219 pass. Pending: Stripe webhook +
secret, Payment Link terms checkbox/URL, solicitor review of all wording.

---

## 2026-12-04 — CV upload "keeps loading" (URGENT fix)

**Symptom:** new users' CV uploads spun forever. **Not** caused by the
coaching release: no CV had parsed since the week of 2026-09-14 (every row
since is `unreadable`, `failed`, or stuck at `parsing`).

**Evidence (Supabase edge logs, 2026-12-03):** PDF→text finishes in ~0.5s, then
the single `AI.run(@cf/zai-org/glm-4.7-flash)` call sat for **235s** and errored
(twice: 07:00 and 07:10), once never returned (row stuck at `parsing`), and once
answered after 67s with nothing usable. glm-4.7-flash is a *reasoning* model
(Cloudflare docs); the 2026-09-17 switch to it is when parses stopped. The page
had no timeout, so it spun until the browser gave up.

**Fix:** back to `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (non-reasoning,
documented JSON-mode model, listed by Cloudflare as staying active; 24k window,
budget computed from it) with the raw-schema `response_format` that model takes;
hard timeouts (PDF 20s, model 50s, whole parse 80s) so a row can never be left at
`parsing`; friendly timeout message; page-side 95s AbortController + "still
reading" hint; extra logging (`[cv-import] model= ms=`; keys of an empty result).
Tests: `tests/cv/cv-import.test.ts` (230 total pass). Stuck old `parsing` rows
left as-is (nothing reads them).

---

## 2026-12-04 (later) — Network discoverability, "option A" (migration 0070)

Founder: members should be able to discover each other in the Network even if
their profile isn't finished. Until now Discover, connection requests, peer
photos and member profile pages all required `is_published` (the employer
"findable" flag, only settable by finished profiles): 28 of 38 members were
invisible. Built a SEPARATE flag, `candidates.peer_discoverable` (default on),
that governs only the candidate-to-candidate Network:

- `candidate_discover` / `candidate_peer_profile` views: need an active, named
  member with `peer_discoverable` (or an existing/pending connection with the
  viewer, so opting out doesn't break current connections). `About` only shows
  once published. Closed accounts and blank names never listed.
- `connections_requester_insert` policy and `GET /candidates/:id/photo` use the
  new `candidate_peer_discoverable(uuid)` helper.
- `/visibility`: new "Show me in Network" switch (`PATCH /candidates/me
  {peer_discoverable}`), explained as separate from employer visibility.
- UNCHANGED: employer search/views/policies, peer registrations + feed (still
  published-only), peer-read policies on experience/skills/qualifications.
- One unpublished seeded test account kept hidden (preserves current visibility).

Verified on a scratch Postgres (`tests/network/behaviour.sql`, 23 checks incl.
applying the migration twice) plus 14 new unit tests (245 total pass).
**Deploy order matters:** apply migration 0070 BEFORE the code (the code writes
the new column).

Review follow-up (Graphify bot, P2, verified real): the member profile route also
returned `candidate_badges`, which can reveal registrations/experience that the
published-only rules hide. Fixed: badges are withheld for unpublished profiles
(`tests/network/profile-badges.test.ts`, 247 tests). Separately flagged, not
changed: `candidate_badges` is publicly readable (`USING (true)`, role public).
Second review point (verified real): Discover's DBS-derived `identity_verified`
tick was visible for unfinished members. Fixed in migration 0070 (not yet applied
live): tick only for published members; checked on a scratch Postgres (25 checks).
Third review point (verified real): the peer photo route used the strict
`candidate_peer_discoverable`, so a member who opted out of the Network would show
a blank photo to people they're already connected to, although the Discover and
profile views keep them visible. Added `candidate_peer_visible(uuid)` (discoverable
OR existing/pending connection; active + named) for the photo route; connection
requests keep the stricter rule. 250 tests, 31 scratch-Postgres checks.
Fourth review point (verified real, low sensitivity): the two helper RPCs could be
called directly by an employer to learn whether a member is active/named/visible in
the Network. Both now return false for non-candidates (251 tests, 33 scratch-Postgres
checks incl. an employer calling each helper).

---

## 2026-12-12 — CV upload: Word support, phone/PDF quirks, clearer errors

After the 2026-12-04 model fix, the only recorded upload (8 Dec) parsed in 2.3s, but a
candidate still could not upload and left NO row in `cv_imports`, i.e. the attempt failed
before the server created a record. Causes found in code and fixed (no migration):
- Page only accepted `application/pdf` by the file's *reported* type: some phones report
  an empty/odd type for real PDFs, and Word CVs were refused. Now PDF and Word `.docx`
  (Workers AI toMarkdown supports `.docx`, not old `.doc`, which gets a "save as PDF or
  .docx" message). Rule lives in `src/cv-file.ts`; the page carries a copy between
  `cv-kind` markers and a test runs it against the same cases.
- The page sent the raw file name in an `X-File-Name` header: a non-Latin name or curly
  apostrophe makes the browser refuse the whole request. Now percent-encoded and decoded
  server-side.
- Expired sign-in showed "We couldn't read that CV"; now says the sign-in expired and
  redirects to sign in. Server refusals (wrong type, empty, >8MB) now show their own
  plain-language message instead of the generic one.
Tests: `tests/cv/cv-file.test.ts`, `tests/cv/cv-upload-types.test.ts` (273 total pass).
Review follow-up (Graphify bot, 3 P2s, all verified real and fixed with tests, 277 pass):
a `.doc` file name with a clearly different type now gets the generic message; a failed
storage write now ends the import as `failed` instead of leaving it at `parsing`; a 95s
timeout firing while the response body is read now shows the timeout message.

---

## 2026-12-22 — Ireland interest form `/ireland` (branch `claude/ireland-landing-page`, NOT deployed)

Public landing page + form: name, email, phone/WhatsApp, CV (PDF/.docx), driving licence (PDF/JPG/PNG),
8MB each, consent required. Files in R2 `ireland/<id>/{cv,licence}`, rows in `ireland_applications`
(migration `0071`, **not applied**). Admin tab "Ireland" lists and downloads. Employer is deliberately
not named. Code: `src/ireland.ts`, `src/ireland.html`; tests `tests/ireland/`.
Before go-live: apply `0071`, then deploy; test one real submission. Pending: founder sign-off on copy,
rate limiting / Turnstile on the public upload, manual 12-month deletion (no automatic purge or delete button).

**Live update (same day):** `0071` applied, PR #92 merged, Worker deployed. Verified: page 200, one test
submission returned 201 and saved a row ("TEST - please ignore", id f96b592b-2f7e-4e70-abe6-24e07747cbf0;
remove the row and R2 `ireland/<id>/` when done), admin API 401 without sign-in, bucket not public.
The GitHub deploy job fails on the Workers routes call (also on earlier runs); the code upload succeeds.
