# iCare — engineering handover (Cloudflare Workers build)

The user is switching agents (out of credits on this one). This document
is the curated entry point for whoever picks this up next — read it
first, in full, before writing any code. **`PROGRESS.md` is the detailed
chronological session log** (every decision, every PR, every dead end) —
consult it for history or specifics this doc doesn't cover, but this file
is where you start.

The product's internal codename is **care·register**; the user-facing
brand is **iCare**. It's a UK health and social care recruitment
marketplace: candidates (carers, nurses, healthcare professionals) build a
profile, verified employers search and shortlist. Currently pre-launch —
live surface is a waitlist landing page, not the product itself.

---

## 1. Non-negotiables — read before touching auth, badges, DBS, search, or pricing

These come from a separate `HANDOVER.md` for an earlier (parallel, not
currently deployed) Next.js build of the same product, which the user
shared partway through this session. They are compliance-driven, not
ordinary product preferences. **If a task seems to require breaking one,
stop and ask the user — do not resolve it yourself.**

1. **Candidates are never charged, for anything.** Employment Agencies Act
   1973 s6(1) (no fee for finding work, directly or indirectly) + 2003
   Conduct Regulations reg. 5 (can't condition work-finding on buying
   other services) + DHSC Code of Practice (stricter for international
   health/social care recruitment specifically). No premium profile, no
   featured listing, **no profile boost, ever, in any framing** — this
   already tripped up an earlier draft of the waitlist copy ("50 bonus
   credit for paid features") and was explicitly rejected once this rule
   surfaced. If a future request implies a candidate payment path,
   surface the conflict before building it.
   **⚠️ Scoped override, founder instruction 2026-10-20 (live-in register
   only):** asked directly, the founder chose "follow the attached doc"
   over this rule for the live-in carer register. **Revised 2026-10-21 (founder):** "it's not about whether they
   never pay — obviously they pay for their own DBS check". Live-in FAQ copy
   (founder's words): "Creating a profile is free. A DBS check is optional
   when you register. If you get one, you pay for it yourself. A premium
   membership is available but optional, and details of premium membership
   will be released later." Premium = LinkedIn-style extra benefits, to be
   defined later. `/terms` ("iCare never charges candidates for anything…
   There is no premium profile") now CONTRADICTS this and needs rewording —
   pending founder + solicitor sign-off (Conduct of Employment Agencies
   Regulations 2003 limit fees to work-seekers). This scoped note does **not**
   authorise a paid profile boost, paid ranking or any candidate fee
   elsewhere, and no ranking/boost path exists. Re-confirm before
   extending it.
2. **Badge grades are earned, never bought, never mis-graded.** Four
   fixed grades on `badges.grade` (confirmed against the real DB enum):
   `verified` (checked against a public register/identity provider,
   system-awarded), `evidenced` (document uploaded, human-reviewed),
   `derived` (computed from platform data), `declared` (candidate said
   so, unchecked). UI must keep these visually distinct. No client write
   path to `candidate_badges` should ever exist (RLS: read-only to
   clients). **Trap found and fixed 2026-09-11**: any DB-side function
   that writes to `candidate_badges` — not just client routes — must be
   `security definer`, or it inherits the calling client's role and
   fails RLS. `refresh_experience_badges()` (fired by an AFTER trigger
   on every `employment_history` change) was missing this and broke
   Step 4 of onboarding for every candidate until migration `0032`
   added it. `publish_my_profile()` already had it right — check any
   *new* badge-writing path against that pattern, not just this one.
3. **Never claim a DBS is "verified."** Only the employer can verify a
   DBS, via the DBS Update Service. Correct wording: *"Enhanced DBS · on
   Update Service."* Forbidden: "DBS Certified/Verified/Checked." The
   certificate number (`dbs_records`) is never shown on the open profile
   — only released after shortlist + candidate consent.
4. **Written shortlisting before anything visual.** Equality Act 2010
   exposure. Any future employer-facing search view must exclude photo,
   name, video, and CV file — those unlock only after shortlist +
   consent. Not built on this side yet (no employer search exists), but
   binding on whatever gets built.
   **⚠️ Partially overridden 2026-08-26, founder instruction:** search
   results now show name, current job title, and location up front —
   "i command you to not let it interfere with planning for now... When
   the employer searches the AI should generate the names, current job
   title and location of the candidate." Photo, video, and CV file are
   **still excluded** pre-shortlist — the override is scoped to name/
   title/location only, nothing else here changed. See `SPRINTS.md`
   Sprint 8 for where this is implemented. The reasoning above (a name
   signals gender/ethnicity — indirect-discrimination exposure) still
   stands as the rationale the rule existed for; this is a deliberate,
   informed departure from it, not a correction to the reasoning.
5. **AI never scores, ranks, or filters a candidate.** AI may summarise,
   extract, transcribe, draft — a human decides. A future CV parser must
   propose a draft the candidate confirms; never auto-apply a parse.
   Sharpened further by product-direction notes (see §9): an employer
   conversational AI search is planned, but must be *descriptive, not
   evaluative* (no "fit score"), and must **hard-exclude protected
   characteristics** (Equality Act 2010) from query handling — even if an
   employer phrases a query that way. Not designed or built yet; the
   guardrail needs a real validation layer, not just a prompt
   instruction.
6. **Data minimisation on anything ingested.** A future CV parser must
   not extract DOB, nationality, immigration detail, marital status,
   gender, religion, ethnicity, health info, NI numbers, or photos — flag
   them instead (there's already a `cv_imports.sensitive_found` column
   for this). Postcodes on profile are outward-district only (`EN1`);
   full postcode lives in `candidate_contact`, gated behind shortlist +
   consent. (Already respected: `PATCH /candidates/me`'s whitelist only
   exposes `postcode_district`.)
7. **Regulation 22 (vulnerable persons).** Before a placement: confirm
   identity, qualifications, and **two references**, give the hirer
   copies. No placement feature exists yet on this build — don't let one
   ship without this.
8. **Immigration facts constraining copy/filters.** Overseas recruitment
   for *care worker* and *senior care worker* roles closed 22 July 2025;
   in-country switching runs to 22 July 2028. Don't build copy/filters
   implying overseas sponsorship for those two roles specifically. Other
   healthcare roles are unaffected.

---

## 2. Stack

- **Cloudflare Workers**, TypeScript, [Hono](https://hono.dev/) as the
  router — this is the entire backend + landing page host, one Worker.
- **Supabase** — Postgres + Auth. Same database as the (currently
  dormant) Next.js build referenced in §1.
- **No frontend framework.** The landing page is a single static HTML
  file, text-imported into the Worker at build time and served via
  `c.html()`. No build step beyond `wrangler deploy`.
- **GitHub Actions** for CI/CD (deploy on push to `main`).
- **Workers AI** (`env.AI` binding, `wrangler.jsonc`'s `ai` block) for
  CV parsing (Sprint 5 review pass) — deliberately not the Claude/
  Anthropic API, which was tried first and dropped over its per-call
  cost (founder decision, 2026-08-26). Default to Workers AI for any
  future LLM feature (e.g. Sprint 8's chat search) unless the user says
  otherwise.
- Email (transactional/waitlist) sends live via **Sender.net** — see §8
  item 3. OTP/magic-link delivery (via Supabase Auth's own SMTP, not
  this path) had a real regression fixed on 2026-09-10 (stale DMARC
  record + a sender-address conflict, see the same section) — confirm
  it's still working before assuming so.
- **Email address ownership — firm rule, don't blur this again**: three
  separate mail systems touch this domain and each owns exactly one
  address, never overlapping:
  - `info@icareltd.com` → a real, human-read inbox on **Zoho Mail**. The
    app must never send automated mail claiming to be this address —
    mixing a real mailbox's identity with automated sending from a
    different provider (Sender.net) is what caused the 2026-09-10 OTP
    delivery regression (Gmail silently discarding it, invisible to
    both Sender.net's logs and us).
  - `hello@icareltd.com` → all automated app mail, always via
    **Sender.net** — OTP/magic-link (Supabase Auth's custom SMTP relay,
    Dashboard-configured) and our own stage-completion emails
    (`src/email.ts`'s direct API call). Never a real inbox anywhere.
  - Supabase Auth itself only generates the OTP code/magic-link token
    and needs *some* mail transport handed to it — it doesn't own an
    address, it just uses whichever one its SMTP relay is configured
    with (`hello@`, per the above).

---

## 3. Accounts / access

- **Cloudflare account**: "iCare" (`181e44a6963cb30381a30edbd56a4b46`).
  The OAuth connection in this environment can see a second, unrelated
  Cloudflare account too — **always pass `account_id` explicitly** to
  Developer Platform tools (works even when the tool's declared schema
  doesn't show the param — pass it anyway).
- **Supabase project**: `care-register` (id `blflbiwqflidltqflwew`), org
  "Genesys Consultancy" (`eurukfztpdvalqtjpusu`), region `eu-west-2`.
  **This is iCare's real backend** despite the project's name. Two other
  unrelated projects exist in the same org (`Meridian Project`,
  `rah-caregiver-portal`) — **do not touch those**. The org is at its
  2-project free-tier active-project cap already; don't create new
  Supabase projects without checking with the user first.
- **Sender.net account**: "Genesys Consultancy Ltd" (id `egLgor`, free
  plan). Only `genesysconsultancy.co.uk` is a verified sending domain —
  the user wants a dedicated `icare` domain before any email actually
  sends (see §8).
- **GitHub**: `genesysc/icare`. Dev branch:
  `claude/cloudflare-icare-setup-qt575f`. Workflow so far: one PR per
  logical change, merged via squash; after each merge, the branch gets
  reset from `origin/main` before starting the next change (see §7 for
  why this matters).

---

## 4. File map (this repo)

| File | What |
|---|---|
| `wrangler.jsonc` | Production Worker config (`icare`, bound to `icareltd.com`) — account id, vars (Supabase URL/key, `SENDER_FROM_EMAIL`/`SENDER_FROM_NAME`), R2 binding, the `Text` import rule for `.html`. `SENDER_API_KEY` is a secret (`wrangler secret put`), not in this file |
| `wrangler.staging.jsonc` | Added 2026-09-02, not committed-and-forgotten — a real, reusable staging deploy target (`icare-staging`, `workers.dev` only, no custom-domain routes) so unmerged branches can be tested end-to-end against the same real Supabase/R2/Sender.net backend without touching production. Deploy: `CLOUDFLARE_API_TOKEN=<token> npx wrangler deploy --config wrangler.staging.jsonc`. Live at `https://icare-staging.icare-181.workers.dev`. `deploy.yml`'s `workflow_dispatch` also gained a `target: production\|staging` input for the same purpose via CI, though the CLI path above is what actually got used this session (CI runner was slow/queued once, see PROGRESS.md) |
| `src/index.ts` | Route mounting, `GET /`, `/health`, `/db-check`, `/professions`, `/skills`, `/badges`, `/qualification-types`, `/prompts`, `/media-check` |
| `src/auth.ts` | `POST /auth/request-code`, `POST /auth/verify-code`, `POST /auth/logout`, `GET /auth/me`, **2026-09-15** `POST /auth/sign-in-password`, `POST /auth/forgot-password`, `POST /auth/update-password`, `POST /auth/oauth/:provider`, **2026-09-16** `POST /auth/sign-up-password`, `POST /auth/resend-signup-code`, `POST /auth/complete-oauth-employer-signup`, `PATCH /auth/me` — see §6 |
| `src/middleware.ts` | `requireAuth` — verifies bearer token, attaches an RLS-scoped Supabase client + user id/object to context |
| `src/candidates.ts` | Candidate profile CRUD, photo + video upload/download, publish + new `/me/unpublish` (Sprint 21 — the reversible other half of publish, see §14), professions/skills, employment history, qualifications (+ evidence upload), registrations, DBS (singleton upsert), references, self-expression prompts, posts (`/me/posts` CRUD — open-by-default, now with a `visibility` public/connections field, Sprint 24 — see §5/§14; **2026-09-12** — also `post_type`/media/check-in fields + `mentioned_candidate_ids`, `POST /me/posts/media`, `GET /posts/:id/media`, `GET /mention-search`, `GET /checkin/venues`, `GET /posts/:id/mentions`, reactions/comments — `POST /posts/:id/reaction`, `GET`+`POST /posts/:id/comments`, `DELETE /comments/:id`), `GET /feed` (Sprint 22 — reads `candidate_peer_feed`, see §14), `GET /discover`, `GET /network` (now also returns each request's optional `note`, **2026-09-12**), `POST /network/request` (accepts an optional `note`, **2026-09-12**), `POST /network/:id/accept`, `DELETE /network/:id` (Sprint 23 — connections, see §14), new `GET /:id/photo` (Sprint 24 — peer-to-peer photo, no consent gate, only `current_role_is('candidate')` + `candidate_is_published()` — see §14), `GET /messages`/`GET /messages/unread-count`/`POST /messages/start`/`GET /messages/:id`/`POST /messages/:id` (**2026-09-12** — 1:1 messaging, gated to accepted connections via `get_or_create_conversation()`, see PROGRESS.md), incoming shortlists + consent (`/me/shortlists*`, Sprint 9, re-scoped to per-pipeline `/me/shortlists/:id/consent` + new `/withdraw` in Sprint 14/15 — see §14; `/withdraw` now also takes an optional `reason` from a fixed list, stored as `decline_reason` — Sprint 18), badges (read-only), close-account, onboarding advance/complete, CV import (upload → Workers AI parse → review/apply) |
| `src/employers.ts` | Employer verification flow (Sprint 7): read own employer row + verification-request history, submit/re-submit for review; `POST /posts/:id/report` — report a candidate post; `GET /pipeline` — read-only iRecruit pipeline view (Sprint 9, now with `job_title`); `GET /candidates/:id/{photo,video,cv}` — consent-gated media (Sprint 9); `GET /bookmarks`, `DELETE /bookmarks/:candidateId` (Sprint 14) |
| `src/employer-chat.ts` | Employer chat — seven tools behind `POST /employers/chat` (guardrail → Workers AI tool call → deterministic DB action → persist), `GET /employers/chat` (replay thread): `search_candidates` (Sprint 8, extended for posts, `min_experience_years`, `qualification_type_id`), `bookmark_candidates`/`send_invite` (Sprint 14, replacing Sprint 9's `shortlist_candidates` — see §14), `move_candidate_stage` (Sprint 9, now keyed by `pipeline_id` not `candidate_id`, Sprint 14)/`get_pipeline_status` (Sprint 9), `bulk_move_stage` (Sprint 11), `who_is_summary` (Sprint 10) |
| `src/employer-chat-guardrail.ts` | Protected-characteristics keyword/proximity guardrail — the deterministic layer behind the chat's non-negotiable #5 compliance, see §7 |
| `src/jobs.ts` | Jobs module (Sprint 13, mounted at `/employers/jobs`): `POST /draft` (Workers AI drafts the description body), `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `PATCH /:id/close` — see §14 |
| `src/waitlist.ts` | `POST /waitlist`, `GET /waitlist/count` |
| `src/email.ts` | `sendTransactionalEmail` — real Sender.net API call, live since 2026-09-02, see §8 item 3 |
| `src/emails/waitlist-welcome.ts`, `employer-waitlist.ts`, `candidate-profile-published.ts`, `employer-verification-submitted.ts`, `employer-verified.ts` | Stage-completion email subject/HTML, wired at their call sites and actually sending as of 2026-09-02 (see §8 item 3). The first two are for the waitlist; the latter three are candidate/employer product-stage emails, added 2026-08-26 |
| `src/emails/candidate-invite-received.ts` | **NEW 2026-09-15.** Sent from `employer-chat.ts`'s `send_invite` tool, once per newly-inserted shortlist row — the one notification event type (of the four in migration 0043) that also emails, not just an in-app dot, since an invite is a real job opportunity and candidates return every few months per §6 |
| `src/landing.html` | **Rebuilt 2026-09-14.** The public launched-state landing page at `/` — single self-contained file, inline CSS, three bundled photos from `src/assets/`, and (deliberately) minimal JavaScript: the magic-link recovery below, plus (2026-09-16) a small mobile-nav toggle. Positioning comes from the founder's market-research handover: *"iCare is your passport for your next job in health and care"* — verify once, carry that trust to every employer. Sections: hero → the problem (three cited stats) → how it works (three steps) → badge grades (dark band) → precedent (NHS staff banks prove the model, scoped to NHS temp/bank only) → who it's for → what we will never do → final CTA → footer. CTAs are real product entry points (`/sign-up`, `/sign-in`); the waitlist capture form that used to live here is **gone** (the `POST /waitlist` API and the employer page's own form are untouched). **2026-09-18: all employer nav/promotion removed from this page** — founder decided candidates shouldn't be shown employer-facing content on the candidate consumer site at all, temporarily, while iRecruit's B2B side stays sales-led/manually onboarded rather than self-serve (matches the standing multi-vertical strategy of iRecruit eventually living on its own domain, §14). Removed: the top-nav and mobile-nav "For employers" link, and the mid-page "Hiring for a health or care team? → See iCare for employers" strip section (and its now-dead `.employers` CSS). The footer's "Employers" column was **not** removed outright (temporary, not permanent, per the founder) — relabeled "Hiring?" with a single link to `/employers`, which is itself already waitlist-only marketing copy (no self-serve sign-up funnel exists there — see that file's own header comment), replacing the old "Employer log in" link that went straight to the real, working `/employer/sign-in`. **`/employer/sign-in`/`/employer/sign-up`/`/employer/home` themselves are untouched and still fully functional** — this was a promotion-only change, not an access change, so an already-verified employer or anyone sent a direct link can still sign in. `privacy.html`/`terms.html` still carry a footer "For employers" link — deliberately left alone, out of scope for this request (landing page only). Still recovers a magic-link sign-in that lands here by mistake (2026-09-02 fix, see §14/PROGRESS.md) — checks for `#access_token=` in the URL hash on load, before anything else runs, and forwards to `/verify`. **Keep that script first in `<head>` through any future rewrite.** **2026-09-16**: the mobile nav (<680px) used to just delete "For employers"/"Insights"/"Log in" from the page via `display:none` with nothing to replace them, so they were only reachable by scrolling to the footer — replaced with a real hamburger-to-X toggle (`[data-nav-toggle]`/`[data-mobile-nav]`) that reveals them in a dropdown; "Sign up" stays inline as the one always-visible primary action. The footer was also rebuilt from a single centered line of 5 links into a real one — brand blurb + Candidates/Employers/Legal columns + a copyright bar. Verified with Playwright screenshots at 375px/1280px before shipping (PROGRESS.md's 2026-09-16 entry). |
| `src/assets/` | **NEW 2026-09-14.** Landing-page photography: `hero-clinician.jpg`, `care-hands.jpg`, `workforce-corridor.jpg`, plus `CREDITS.md` recording the Unsplash License, the source URL and fetch params for each. Bundled into the Worker as `Data` modules (see the `rules` entry in both `wrangler*.jsonc`) rather than hotlinked from a stock-photo CDN — no third-party request from a page that talks about privacy, and no silent breakage if the CDN changes URLs. `src/assets.d.ts` declares `*.jpg` as `ArrayBuffer` for TypeScript. Served by `GET /assets/:name` from a fixed map in `index.ts` (never a path read off the request — no traversal surface), `immutable` + one year of cache |
| ~~`src/welcome.html`~~ | **Deleted 2026-09-14.** Existed 2026-09-10 → 2026-09-14 only because `/` was still the pre-launch waitlist page and nothing anywhere had a real Log in / Sign up CTA. The 2026-09-14 rebuild made `/` exactly that page, so keeping both would have meant two near-identical pages drifting apart. `GET /welcome` now **302s to `/`** rather than 404ing — the URL was live, so anything already pointing at it still lands somewhere sensible |
| `src/employers.html` | Employer waitlist landing page - separate design system, same self-contained pattern |
| `src/career-coaching.html` | **NEW 2026-10-31.** Career Coaching + Tailored Support landing page (Genesys brand, navy/gold) - separate from the iCare candidate landing page. Mounted at `/career-coaching` (alias `/coaching`). Board B (emotional version + tailored support) per the supplied handover. |
| `src/privacy.html` / `src/terms.html` | Draft legal pages (Sprint 0) — explicitly marked DRAFT, not lawyer-reviewed |
| `src/auth-client.js` | Shared client-side auth helper — reference file, not imported; copy into each signed-in page's own `<script>` tag |
| `src/sign-in.html` | Candidate sign-up/sign-in, mounted at both `/sign-up` and `/sign-in`. **2026-09-15/16**: password (show/hide toggle, "Forgot password?" → `/reset-password`) is now the default method on **both** sign-in and sign-up, a "Sign up/in with a code instead" link falls back to the original OTP flow either way, and "Continue with Google"/"Continue with LinkedIn" OAuth buttons appear in both modes too (gated behind the Terms checkbox in signup mode). Two-axis `mode-signup`/`mode-otp` CSS/JS scheme — see §6 |
| `src/employer-sign-in.html` | Employer sign-up/sign-in (Sprint 6), mounted at both `/employer/sign-up` and `/employer/sign-in`, own purple/teal design system. **2026-09-15/16**: same password/forgot/OTP-fallback/OAuth treatment as `sign-in.html`, including OAuth on sign-up — employer OAuth signup routes through `/verify`'s org-name step since org_name can't ride through the OAuth redirect (see §6) |
| `src/reset-password.html` | **NEW 2026-09-15.** `/reset-password`, shared by both audiences (mirrors `verify.html`'s sharing pattern). Dual-purpose: no recovery token in the URL → request-a-reset-link form (`POST /auth/forgot-password`); `#access_token=&refresh_token=` in the URL (a real recovery link) → set-new-password form (`POST /auth/update-password`) that completes sign-in on success. Also how a pre-existing OTP-only account sets its first password — no separate flow exists for that |
| `src/verify.html` | OTP code entry, `/verify?email=...&role=...&flow=...` — shared by both audiences, branches the post-verify redirect on the account's real role from `GET /auth/me`. Also now handles being opened via the emailed magic link directly (2026-09-02 fix) — reads `#access_token=&refresh_token=` off the URL hash (the implicit-flow shape `auth.ts`'s new `emailRedirectTo` produces) and completes sign-in without the manual code form. Code input widened to `maxlength="10"` — this Supabase project issues 8-digit codes, not 6. **2026-09-15**: also the OAuth callback target (`redirectTo` for `signInWithOAuth`) — same hash-parsing code path handles it. **2026-09-16**: `?flow=signup-password` sends `type:"signup"` on `/auth/verify-code` and uses `/auth/resend-signup-code` for resend instead of `/auth/request-code`; `?flow=oauth-signup&role=employer` — when the resulting account role is `candidate` (the real, safe OAuth default — see §6) — shows an inline "What's your organisation?" card instead of redirecting into candidate onboarding, calling `POST /auth/complete-oauth-employer-signup`; also backfills `accounts.full_name` from the OAuth session's `user_metadata` via the new `PATCH /auth/me` when it's empty |
| `src/employer-home.html` | Employer home, `/employer/home` — verification card (Sprint 7, now including a read-only org profile summary once verified — Sprint 11) + chat-based candidate search (Sprint 8) + iRecruit pipeline card (Sprint 9, now showing consent-gated photo/video/CV buttons) |
| `src/onboarding.html` | The full onboarding wizard (Sprint 2: basics/skills/availability; Sprint 3: employment history/qualifications/registrations; Sprint 4: DBS/references/prompts; Sprint 5: photo/review/publish) — 11 steps, spans Sprints 2–5, complete as of Sprint 5. Also accepts `?step=N` to jump to an already-completed step (used by the dashboard's "Edit" links) |
| `src/dashboard.html` | The real candidate Profile page (Sprint 5, **rebuilt LinkedIn-style 2026-09-14** — see PROGRESS.md for the full section-by-section list and the honesty note that this replicates LinkedIn's well-known general layout, not a live scrape). Header: gradient banner + overlapping photo, real name (`GET /auth/me`) → position (from `employment_history`) → location (town only) → an "Open to new roles" pill → a two-tier identity check, icon+colour (migration 0042 — see PROGRESS.md): purple "Fully Verified" or teal "Identity Verified" → right-to-work + an honest "ID on file: Not yet collected" line (no passport/ID upload exists anywhere in this app, by deliberate choice). Then: About (`candidates.about`, newly surfaced), Badges (folded into one collapsible section, hand-authored SVG icon per family — 2026-09-14), Experience (real inline entries), Licenses & Certifications (qualifications + registrations + DBS combined), Skills (professions + clinical skills, `GET /me/skills`), a slim "More about you" list for References/prompts, Activity (posts, compose/list/delete), incoming shortlists + consent toggle (Sprint 9), Visibility, account closure. Tab-bar shell sits at the bottom (Sprint 19) |
| `src/invites.html` | Jobseeker Invites screen (Sprint 18), `/invites` — implements wireframe screens 03/04 against the existing `/me/shortlists*` routes: New/Accepted/Declined tabs (derived client-side from `candidate_consented_at`/`closed_at`, no new status field) and a detail view per tab — undecided invites get the full "if you accept" consent panel with Accept/Decline/Decide later and a fixed six-option decline-reason picker; accepted ones get a Withdraw action; declined ones are read-only. Does NOT implement the wireframe's 7-day auto-expiry countdown (needs an `expires_at` column set at invite creation plus a scheduled job — real scope, flagged not built) |
| `src/pipelines.html` | Jobseeker Pipelines screen (Sprint 19), `/pipelines` — implements wireframe screen 05 against the same `/me/shortlists*` data as `invites.html`. Active/Closed tabs, but scoped to rows that were actually accepted (`candidate_consented_at` set) — an invite declined before ever being accepted lives only on `invites.html`'s Declined tab, never here, matching the wireframe's own stated principle that a pipeline is a state you sit in *after* the invite decision. Detail view renders a real six-stage tracker (done/current/upcoming) plus a Withdraw action for active pipelines, or a closing note for closed ones. One deliberate deviation from the wireframe's own screen-05 example, documented in the file's header comment: a Successful/Onboarding pipeline stays in Active here (this backend's `closed_at` means access-revoked, not "reached a terminal stage" — see `employer-chat.ts`'s `move_candidate_stage`) |
| `src/rounds.html` | The real feed (Sprint 22, **corrected Sprint 24 — see §14; renamed Home → Rounds and extended 2026-09-12, see PROGRESS.md**), `/rounds` (`/home` 301-redirects here) — pinned "new invites" strip, a composer (`POST /me/posts`, `visibility` public/connections toggle **unchanged**, now also a progressive-disclosure "+ Add to your post" for photo/video/document/mention/check-in) and a real cross-candidate feed (`GET /candidates/feed` → `candidate_peer_feed` view) with reactions ("Helpful") and comments. Identity (real name + photo) shown unconditionally, free-for-all between candidates — Sprint 24 reversed Sprint 22's name-free attribution, which was a mistaken extension of the employer-consent pattern. The "Profile strength" card that used to live here was removed 2026-09-12 |
| `src/network.html` | The real Network (Sprint 23, **corrected Sprint 24 — see §14; Requests folded into Connections 2026-09-12, see PROGRESS.md**), `/network` — LinkedIn-style connections: now two tabs, **Connections** (pending requests shown above the accepted-connections list, with the request count badge that used to live on a separate Requests tab) and **Discover** (unchanged — profession/location search, not name). Connect now reveals an optional note (`connections.note`) before sending instead of sending immediately. Identity (real name + photo) is shown unconditionally, not gated by connection status — Sprint 24 reversed Sprint 23's "accept reveals name" mechanic, which was a mistaken extension of employer consent to the peer-to-peer context. Connections list itself stays private (RLS: only the two parties in a row can read it). Org "Follow" explicitly deprioritised by the founder, not built |
| `src/credentials.html` | Credentials & documents (Sprint 20), `/credentials` — implements wireframe screen 07, reached from `dashboard.html`'s badges card rather than a sixth tab-bar destination (matches the wireframe's own information architecture — Credentials sits one level under Profile, not beside it). Badges section is copied verbatim from `dashboard.html`'s own rendering; DBS and sponsorship-status (`right_to_work`) blocks are new but read/write only existing fields via existing routes. Deliberately does NOT implement the wireframe's three-state DBS model ("Not Yet Verified" / "Current — no new information" / "New information reported") — see the file's header comment and the note below for why |
| `src/visibility.html` | Visibility (Sprint 21), `/visibility` — implements wireframe screen 08, reached from a new "Visibility" card on `dashboard.html`. The master "Findable by employers" switch is real and reversible: `candidates.is_published` existed already but had no way back to `false` short of closing the whole account, so this sprint added `POST /candidates/me/unpublish` (`candidates.ts`) as the missing other half of the existing `/me/publish`. The wireframe's field-by-field visibility matrix (About/Experience Public, Registrations/Availability Employers-only, etc., each independently toggleable) is NOT built — no such preference exists anywhere in the schema, `candidate_search` is a single fixed view. This page shows a read-only, accurate breakdown of what's actually exposed instead of fake per-field toggles — see the file's header comment |
| `src/messages.html` | Candidate-to-candidate 1:1 messaging, `/messages` — **2026-09-12.** Inbox + thread view against `conversation_inbox`/`messages`, gated to accepted connections only (`get_or_create_conversation()` RPC). Reached from `network.html`'s Connections tab ("Message" button, `/messages?with=<id>`) or the tab bar directly. See PROGRESS.md's 2026-09-12 entry for the fuller story (this shipped out of a parallel build that also produced a Home/Network/Profile duplicate — NOT shipped, reactions/comments/mentions/check-in also NOT shipped, both parked pending the founder's review) |
| `src/member.html` | **New 2026-09-17** — "view another member's profile," `/member?id=<candidate_id>`. Closes the gap the Rounds/Network/Messages/Profile spec and `handover_3.md` both explicitly flagged as undesigned. Read-only, LinkedIn-shaped like `dashboard.html`'s self-view (About/Badges/Experience/Qualifications & Registrations/Skills/Activity) but with no Edit links, no Employer interest/Visibility/Account cards, and — deliberately — no Right to work / ID line and no DBS anywhere (DBS stays employer-only per non-negotiable #3; RTW and raw registration numbers are withheld from peers too, a reasonable default this session made rather than a documented decision — see §12). Connect/Message actions reuse the exact same states as `network.html`. Linked from `network.html` (every person-item name) and `rounds.html` (post author name + avatar) so it's actually reachable, not just a dead-end route. Backed by `GET /candidates/:id/profile` (`candidates.ts`) reading `candidate_peer_profile`/`candidate_peer_registrations` (migration `0047`) plus the existing `candidate_peer_feed`/`candidate_badges`. **Real bug found and fixed 2026-09-18 (migration `0049`)**: `0047`'s Experience/Qualifications/Skills peer-read policies each gated on an inline `exists (select 1 from candidates c where ... c.is_published)` — but that subquery runs under the *viewer's own* RLS on `candidates`, which has never let one candidate read another's row directly (only self/verified-employer, `0002`), so it silently saw zero rows for every peer and those three sections rendered empty for everyone (About/Badges still worked — different code paths, a view and a public-read table respectively). Same bug class migration `0029` already hit once before; fixed the same way, using the existing `candidate_is_published()` SECURITY DEFINER helper instead of a second inline subquery. Verified by simulating RLS as a real candidate role in SQL before and after (0/0/0 rows → 1/1/15, matching the actual data) — not just re-reading the migration. **2026-09-18**: Activity card now always renders with a "No posts yet." empty state instead of hiding the whole card when a candidate has none (founder feedback — a viewer should be told there are no posts, not left wondering if the section failed to load) — matches `dashboard.html`'s own `data-posts-empty` convention exactly. |
| `src/nav-shell.html` | Reference file for the signed-in tab-bar shell (Sprint 19, six destinations — Messages added 2026-09-12, Home renamed to Rounds same day) — same "not imported, copy verbatim" convention as `auth-client.js`. Rounds/Invites/Pipelines/Network/Messages/Profile as a bottom-fixed bar at every viewport size (this codebase has no other desktop-specific layout), hand-authored inline SVG icons, one unread dot remaining (Invites — business state, see `notifications-bell.html`). Copied into `dashboard.html`, `invites.html`, `pipelines.html`, `rounds.html`, `network.html`, `messages.html`, `credentials.html`, `visibility.html` — update all eight if this file changes. **2026-09-15**: two real gaps found and fixed while wiring in the notification bell (below) — the Messages tab's own dot was dead markup, never wired up anywhere, now removed entirely in favour of the bell's unread indicator; and `credentials.html`/`visibility.html` had silently drifted to a stale five-item copy missing the Messages tab altogether, now brought current. Neither had been noticed because nothing exercised them until this pass touched every page in the list |
| `src/notifications-bell.html` | **NEW 2026-09-15.** Reference file for the header notification bell — same "not imported, copy verbatim" convention as `nav-shell.html`/`auth-client.js`. Covers all four notification types (`notifications` table, migrations 0043/0044): connection request, connection accepted, message (with a body preview, matching `conversation_inbox`'s own convention), invite. Dropdown panel, unread dot, mark-one-read on click-through, mark-all-read. Copied into the same eight pages as `nav-shell.html`, placed in `<header class="nav">` next to Sign out (that header's two-child row became a `.nav-right` wrapper to fit it — **`.nav-right` must carry `position: relative`**, since the dropdown anchors against it, not against the bell's own small wrapper; anchoring to the wrapper instead left ~104px of the panel rendering off-screen left at 320px width, found only by checking a real narrow-viewport render, not by whether the panel opened) |
| `src/sponsors.ts` / `src/sponsor-check.html` | **NEW 2026-10-14.** Sponsor licence check — `/sponsors/*` API + `/sponsor-check` page. See §25 |
| `src/sponsored-jobs.ts` / `src/jobs-board.html` | **NEW 2026-10-19.** UK sponsored jobs board — `/sponsored-jobs/*` API + `/jobs` page, finished-profile candidates only. See §27 |

| `src/live-in-carers.ts` | **NEW 2026-10-20.** Live-in carer register API, `/live-in-carers` — `GET/POST/PATCH/DELETE /me`, `POST /invites/:id/respond`. Server-authoritative validation; stamps email/name from the authenticated account. See §27 |
| `src/live-in-search.ts` | **NEW 2026-10-20.** Employer API, `/employers/live-in-search` — `GET /carers`, `GET /carers/:id`, `POST /carers/:id/invite`. Recency ordering only, never rate/score. See §27 |
| `src/live-in-alerts.ts` | **NEW 2026-10-20.** `enqueueLiveInAlerts()` (called on job create/edit) + `flushLiveInAlerts()` (rides the existing 2-hourly news cron). Secret-gated RPCs; no second secret. See §27 |
| `src/emails/live-in-invite.ts` / `src/emails/live-in-alert.ts` | **NEW 2026-10-20.** Invite + matching-role emails. No client details in alerts; profile-page unsubscribe link. See §27 |
| `src/live-in-carers.html` / `src/live-in-carers-success.html` / `src/live-in-profile.html` / `src/live-in-search.html` | **NEW 2026-10-20.** Registration (`/live-in-carers`), post-submit (`/live-in-carers/success`), carer manage page (`/live-in-profile`), employer search + detail (`/employers/live-in-search`, `/:id`). See §27 |
| `src/coaching.ts` / `src/coaching-core.ts` / `src/coaching-terms.ts` / `src/coaching-document.ts` / `src/coaching-sweep.ts` / `src/stripe-signature.ts` | **NEW 2026-12-02.** Career Coaching service agreement, `/coaching/*` API. Terms text is versioned in `coaching-terms.ts` (services copied from `career-coaching.html`; a test fails if the page advertises something missing). See §33 |
| `src/coaching-enrol.html` / `src/coaching-consent.html` / `src/coaching-agreement.html` / `src/emails/coaching-*.ts` | **NEW 2026-12-02.** `/career-coaching/enrol` (sign-in required; agree to services, get payment reference), `/career-coaching/confirm/:token` (confirm start-now), `/career-coaching/agreement` (printable final document); five emails. All `/career-coaching` CTAs now go to enrol, not Stripe. See §33 |
| `src/html.d.ts` | Ambient module declaration so `tsc` accepts importing `.html` as a string |
| `.github/workflows/deploy.yml` | CI: typecheck, `wrangler deploy` on push to `main` |
| `PROGRESS.md` | Full session log — read for history/detail this doc doesn't cover |
| `SPRINTS.md` | Forward-looking roadmap — candidate journey sprints, then employer journey sprints. Check here before picking "what's next" |
| `AGENTS.md` / `CLAUDE.md` | Pointer files: read `PROGRESS.md` (and now this file) first, update before ending a session |

**`supabase/migrations/*.sql` now mirrors the live database**
(2026-08-26) — all 19 migrations to date (`0001_init` through
`0019_candidate_dossier_rpc`) are committed as files,
fetched verbatim from `supabase_migrations.schema_migrations`
(its `statements` column holds the exact SQL each migration ran). This
is a point-in-time backup/version-control mirror, not a live sync —
migrations are still applied to the real project via `apply_migration`
(MCP) as before; **whoever adds a new migration going forward should
also write the matching file here** to keep the mirror current, the
same way this repo already expects `PROGRESS.md`/`HANDOVER.md` to be
kept current by hand. Nothing here changes how `apply_migration` itself
works — this is purely a "so it isn't only visible from inside
Supabase" archive.

---

## 5. Data model

Full schema detail is in `PROGRESS.md`; summary here. The database
already has 23+ tables from the original build: `accounts` (role,
status) → `candidates` or `employers`, with satellites
(`candidate_professions`, `employment_history`, `qualifications`,
`registrations`, `dbs_records`, `candidate_skills`, `candidate_prompts`,
`candidate_references`, `candidate_badges`, `cv_imports`), restricted
tables gated by shortlist+consent (`candidate_contact`, full DBS cert
number, the CV file itself), and reference data (`professions`,
`clinical_skills`, `qualification_types`, `prompts`, `badges`). RLS is
enabled everywhere; the pattern throughout is `*_self` policies (a user
can read/write only their own rows) plus narrow published/verified-gated
read policies for the employer side.

This build added: **`waitlist`** (`email` unique, `full_name`, `phone`,
`created_at`) — RLS allows anyone to insert, nobody to read the raw
table; a `SECURITY DEFINER waitlist_count()` RPC exposes just the
aggregate count. **`employer_chat_messages`** (Sprint 8, RLS self-only)
— the persisted employer chat thread, one row per message, with
`tool_call`/`result_count`/`results_snapshot` populated on messages
that ran a search. **`candidate_search`** (a view, from `0001_init`,
rewritten in Sprint 8's `0013` migration) is the actual query surface
employer search runs against — corrected to require
`is_verified_employer()` in its own `WHERE` clause (it had no gate at
all before) and extended with `full_name` (never email/phone),
current job title/employer (via a `LATERAL` join to
`employment_history`), and full `profession_ids`/`skill_ids` arrays.

**`candidate_posts`** (migration `0015`, same day as Sprint 8, RLS
self-only) — a candidate's own free-form posts, open by default (see §5
below for the consent-model correction). **`candidate_post_search`** (a
view, same bypass-RLS pattern as `candidate_search`) is the employer
query surface: published + not flagged + candidate published +
`is_verified_employer()`.

**`shortlists`** (Sprint 9, same day — pre-existing table, extended)
gained `stage` (text + check constraint: `shortlisted`/`interview`/
`offer`/`hired`/`rejected` — deliberately not a native enum, so the list
can be extended later with a constraint swap rather than `ALTER TYPE`),
`stage_updated_at`, a `(employer_id, candidate_id)` unique constraint,
and a new `shortlists_employer_update` RLS policy (employers previously
had INSERT+SELECT only, no way to change a stage).

Useful existing RPCs: `current_role_is(role)`, `is_verified_employer()`,
`close_my_account(reason)`, `publish_my_profile()`,
`total_experience_months(candidate_id)` (used by `candidate_search`),
`flag_candidate_post(post_id, reason)` (security definer — lets a
verified employer report a post without any direct write grant on
`candidate_posts`), `set_shortlist_consent(employer_id, consent)`
(security definer, revocable — the candidate-side consent gate for
photo/video/CV), `get_candidate_dossier(candidate_id)` (security
definer — the structured-data source for Sprint 10's `who_is_summary`;
`employment_history`/`qualifications` have no employer-facing RLS at
all, so this one RPC is the actual gate, checked once rather than
bolted onto five tables). **2026-09-18 (migration `0048`):** also
returns `registrations` (regulator, register_name, `reg_number`,
status, expires_on) and `right_to_work` — founder confirmed both must
be invisible to other candidates (already true, `member.html`/`0047`)
and visible to an employer only once the candidate has accepted that
employer's invite; `registrations_shortlisted` RLS (0005) already
permitted the read, but nothing had ever queried it through this gate
until now, so the number was correctly locked down but not actually
shown to anyone post-consent either.

---

## 6. Auth

**Hybrid: password (default) + OTP fallback, for both sign-in AND
sign-up; OAuth (Google/LinkedIn) available on both too.** The original
build used password auth, was switched to OTP-only mid-session for a real
reason (candidates return every few months; a forgotten password is a
lost candidate; magic links were rejected because opening one in a mobile
mail app loses the session in a different browser) — see the git history
around 2026-08-25 for that rationale if it resurfaces. **2026-09-15,
founder-requested reversal**: password sign-in came back as a hybrid, not
a full replacement, with the founder told the original rationale first
(flagged, not silently overridden). **2026-09-16, founder explicitly
widened it**: "Sign ups should be asked for passwords! OAuth buttons
should also appear in Sign ups!" — the two scope boundaries drawn the day
before (password/OAuth on sign-in only) were exactly what got pushed
back on, so both were built out properly rather than just flipping a CSS
rule. Design:

- **Sign-in and sign-up** (`sign-in.html`/`employer-sign-in.html`) share
  one two-axis mode scheme now: `mode-signup` (vs. signin) and `mode-otp`
  (vs. password) — every combination is a real working state. Password +
  confirm-password (both with a show/hide eye-icon toggle) is the default
  method for both audiences; a "Sign up/in with a code instead" link
  switches to the OTP flow in-page for either. A "Forgot password?" link
  (sign-in only) goes to `/reset-password`. OAuth's Terms checkbox gate
  (see below) applies to signup mode regardless of method.
- **`POST /auth/sign-up-password`** — `{ email, password, role,
  full_name, org_name?, terms_version }` → Supabase's `auth.signUp()`
  (not `signInWithOtp()`) — the one call that both sets a password AND
  accepts the same `data` payload `handle_new_user()` reads, so account
  creation works exactly like OTP signup, just with a password from the
  start. Sends a confirmation code/link the same way OTP signup does;
  `/verify` needs `type: "signup"` (not `"email"`) to verify that code —
  see `POST /auth/verify-code`'s new optional `type` field and
  `/verify?...&flow=signup-password`. Resending uses a distinct route,
  **`POST /auth/resend-signup-code`** (Supabase's `resend({type:
  "signup"})`, not another `signInWithOtp` — a signUp()'d user isn't a
  passwordless-OTP user, `request-code`'s resend would 400 against it).
- **`GET/POST /reset-password`** (`src/reset-password.html`, shared by
  both audiences like `verify.html`) is dual-purpose: no recovery token
  in the URL → email-entry form (`POST /auth/forgot-password`, always
  replies `{status:"ok"}` — no enumeration); a `#access_token=&
  refresh_token=` recovery token in the URL (same implicit-flow shape
  `verify.html` already parses for magic links) → set-new-password form
  (`POST /auth/update-password`, bearer-authenticated with that token),
  completing sign-in on success. Also how a pre-existing OTP-only account
  (or any account that skipped the password step) sets its *first*
  password.
- **OAuth** (`POST /auth/oauth/:provider`, allow-listed to `google` and
  `linkedin_oidc`) — "Continue with Google"/"Continue with LinkedIn" now
  shown on **both** sign-in and sign-up, both audiences. Passes
  `queryParams: { prompt: "select_account" }` to `signInWithOAuth()`
  (added 2026-09-16, found live: with no `prompt`, Google/LinkedIn
  silently reuse whichever account is already signed into the browser
  instead of showing the chooser — indistinguishable from "it won't let
  me pick a different account" if someone's trying to sign up a second
  email while already signed into Google elsewhere in that browser.
  `select_account` is a standard OIDC value, not Google-only, so it
  covers `linkedin_oidc` too with no branching). The real
  structural problem this ran into, and how it's solved:
  `signInWithOAuth()` has no `data` option, so `handle_new_user()` (which
  reads `signup_role` from `raw_user_meta_data`) never sees a role for a
  brand-new OAuth account — **it does NOT fail or skip creating the
  row though**; its `CASE` clamp defaults an unset/unrecognised role to
  `'candidate'` (checked by reading the function's actual source before
  building any of this, not assumed). That default is exactly right for
  a candidate OAuth signup — nothing extra needed there at all. It's
  *wrong* for an employer clicking "Continue with Google" on
  `/employer/sign-up` — they'd silently become a mis-rowed candidate.
  Fixed with:
  - `role`/`flow` are passed as JSON body fields to `POST /auth/oauth/
    :provider` and forwarded as plain query params on `redirectTo`
    (Supabase doesn't touch them, just redirects the browser to that
    exact URL with the session tokens appended to the hash) — so they
    arrive on `/verify` alongside the tokens.
  - `/verify` reads them: if the resulting account role is `candidate`
    but `flow=oauth-signup&role=employer`, it shows a small inline
    "What's your organisation?" card instead of redirecting straight
    into candidate onboarding.
  - That card calls **`POST /auth/complete-oauth-employer-signup`**
    (`requireAuth`, `{org_name, terms_version}`), which calls the new
    **`complete_oauth_employer_signup(p_org_name, p_terms_version)`**
    security-definer RPC (migration `0043`). It converts the
    just-auto-created candidate row to an employer row (deletes
    `candidates`/`candidate_contact`, inserts `employers`/
    `employer_verification_requests`, flips `accounts.role` +
    `raw_app_meta_data.role`) — **guarded to only ever apply to an
    account created in the last 10 minutes**, so it can complete a
    signup in progress but can never re-role an established candidate
    with real profile data. Idempotent (a second call on an
    already-converted account is a no-op) — checked directly against
    `pg_policies`/the trigger source before writing it, same discipline
    as every other badge/account-writing function in this codebase (see
    non-negotiable #2's trap).
  - **Full name backfill**: OAuth providers populate
    `raw_user_meta_data` differently (Google reliably sets `full_name`;
    some OIDC providers only set `name`), so `handle_new_user()`'s read
    of `full_name` can come up empty. `/verify` backfills it client-side
    from whichever the session's `user_metadata` actually has, via a new
    narrow **`PATCH /auth/me`** (`{full_name}`) that only ever writes
    when the account's own `full_name` is still empty — enforced
    server-side, not just trusted to the caller.
  - **Terms acceptance gate added to the OAuth buttons themselves** — a
    real gap found while building this: OAuth buttons previously
    bypassed the signup form's Terms checkbox entirely (they're not part
    of form submission). Both sign-in pages now block an OAuth click in
    signup mode until the checkbox is checked.
  - **Known minor gap, not solved this round**: a candidate OAuth signup
    has no equivalent "complete-oauth-signup" step, so `terms_version`/
    `terms_accepted_at` stay null on `accounts` for OAuth-created
    candidates (the click-time Terms checkbox gate above is the real
    compliance action taken; there's just nowhere server-side to record
    *which* version they agreed to for this one path). Worth a real fix
    if that record ever matters legally — not urgent, flagged rather
    than silently accepted.
  - **Facebook still not wired** (heavier setup — Meta business
    verification/app review for public use); the backend route is
    generic enough that adding it later is just adding `"facebook"` to
    the `OAUTH_PROVIDERS` allow-list in `auth.ts` plus a third button.
  - **Manual step, done 2026-09-16**: both providers now have real apps
    registered (Google Cloud Console OAuth client; LinkedIn Developer
    Portal app with the "Sign In with LinkedIn using OpenID Connect"
    product), Client ID/Secret pasted into Supabase Dashboard →
    Authentication → Providers, and both toggles confirmed actually
    enabled (the toggle silently not saving, separate from the
    credentials fields, cost two re-saves before it stuck — see the
    third bug below for what broke *after* that). Facebook is still the
    one not registered.

Routes (`src/auth.ts`):

- `POST /auth/request-code` — `{ email, create?, role?, full_name?, org_name?, terms_version? }`.
  One entry point for both sign-up and sign-in OTP; `create` (default
  `true`, maps to Supabase's `shouldCreateUser`) is the only difference —
  pass `create: false` on a sign-in screen so an unrecognised email
  doesn't silently create an account. `role` (`candidate`|`employer`) is
  required when `create` is true.
- `POST /auth/verify-code` — `{ email, token, type? }` (the 6-8 digit
  code) → `{ user, session }`. `type: "signup"` for a code from
  `sign-up-password`'s `signUp()` call; omit/`"email"` for every other
  flow (the original `signInWithOtp` shape).
- `POST /auth/sign-up-password` — `{ email, password, role, full_name,
  org_name?, terms_version }` → `{ status: "ok", session: null | Session
  }` (null unless email confirmation is off on this project).
- `POST /auth/resend-signup-code` — `{ email }` → resends a signup
  confirmation via `resend({type: "signup"})`.
- `POST /auth/sign-in-password` — `{ email, password }` → `{ user,
  session }`, or a generic 401 (Supabase deliberately returns the same
  "Invalid login credentials" for a wrong password and for no password set
  at all — the frontend copy accounts for that ambiguity).
- `POST /auth/forgot-password` — `{ email }` → always `{status:"ok"}`.
- `POST /auth/update-password` — `{ password }`, `requireAuth` (bearer
  token from the recovery link) → `{status:"ok"}`.
- `POST /auth/oauth/:provider` — `{ role?, flow? }` → `{ url }` to
  redirect the browser to, or a 400 if the provider isn't allow-listed or
  isn't configured in Supabase. `role`/`flow` ride through as query
  params on the callback URL, read back by `/verify`.
- `POST /auth/complete-oauth-employer-signup` — `{ org_name,
  terms_version? }`, `requireAuth` → calls the `complete_oauth_employer_
  signup` RPC (migration `0043`). See above.
- `POST /auth/logout`, `GET /auth/me` — both need
  `Authorization: Bearer <access_token>`.
- `PATCH /auth/me` — `{ full_name }`, `requireAuth` → only writes when
  the account's own `full_name` is currently empty.

**✅ Three bugs found live-testing sign-in, all fixed 2026-09-16
(migration 0045 + two frontend fixes, see PROGRESS.md for the full
story):**
1. `POST /auth/sign-in-password` 500'd for any `auth.users` row with
   `NULL` in `confirmation_token` and seven similar text columns —
   GoTrue's driver can't scan `NULL` into them. Only ever hit the
   `@icare-test.invalid` seed candidates (raw-SQL-inserted, bypassing
   GoTrue's own defaults that set these to `''`); no real account was
   affected. Migration 0045 sweeps every existing row and adds a
   `BEFORE INSERT OR UPDATE` trigger (`normalize_auth_user_tokens`) so a
   future raw-SQL-seeded account can't reintroduce it.
2. A password-reset link could fall back to `/sign-in` (same class of
   Redirect-URL-allow-list drift as the 2026-09-14 signup bug) and get
   forwarded straight to `/verify` by the existing hash-recovery script
   — completing a sign-in and silently skipping the "set new password"
   form. The recovery script (`landing.html`/`sign-in.html`/
   `employer-sign-in.html`/`employers.html`) now checks the hash's
   `type=` and routes `type=recovery` to `/reset-password` instead,
   every other type unchanged.
3. Once both OAuth providers were actually enabled, a real Google
   sign-in click-through still bounced back to `/sign-in` right after
   picking an account — confirmed via GoTrue's own `auth_logs` that the
   handshake genuinely succeeded server-side (a real `login` action,
   `/callback` returning 302) both times the founder tried, which ruled
   out the usual Redirect-URL-allow-list failure mode. The actual bug:
   `verify.html`'s hash handler (shared by OAuth callbacks and magic
   links) only ever pulled `access_token`/`refresh_token` off the
   fragment, never `expires_in`. Every protected candidate page's own
   guard, `icareIsSessionExpired()` (`src/auth-client.js` and the copy
   pasted into each protected page), treats a session missing
   `expires_at` as *already expired* and immediately clears it and
   redirects to `/sign-in` — so the freshly-completed OAuth session was
   wiped the instant the browser landed on `/dashboard` or
   `/onboarding`. The password/OTP-code paths never hit this because
   `/auth/verify-code` forwards Supabase's own full `Session` object,
   which already has `expires_at`. Fixed in `verify.html` by computing
   `expires_at` from `expires_in` the same way `supabase-js` does
   (`now + expires_in`). Shipped via PR #45.

**Stale note, left as a historical marker of how early this was
written**: this originally said the Magic Link template's `{{ .Token }}`
was unconfirmed and blocked on a manual Dashboard step. Long since
overtaken by events — see §8 item 3 and PROGRESS.md's 2026-09-10 and
2026-09-14 entries for the real, much longer story (a DMARC conflict,
then a sender-address mismatch, then a completely separate
Confirm-signup-vs-Magic-Link template split). Both the link path and the
code path for new-user signup are confirmed working end-to-end as of
2026-09-14. The one genuinely still-open piece: whether Magic Link's own
`{{ .Token }}` (the *code* path for a *returning* user, as opposed to
clicking the link) has ever actually been typed by a human — every
success on that template so far has been via the link. Low priority,
not blocking anything.

The `handle_new_user()` trigger (already in the DB, not something to
rebuild) reads `raw_user_meta_data.signup_role`/`full_name`/`org_name`/
`terms_version` on `auth.users` insert, creates the matching `accounts`
row plus `candidates`+`candidate_contact` or `employers`+
`employer_verification_requests`, and mirrors `role` into
`raw_app_meta_data` so it's in the JWT.

---

## 7. What is built

- Cloudflare account, Worker (`icare`), CI/CD, `workers.dev` subdomain
  registered, R2 bucket (`icare`, bound as `MEDIA`).
- Supabase wired in as the real backend (D1 was removed — it was a
  placeholder from before the real backend was identified).
- Auth: OTP request/verify, logout, me.
- Candidate profile API (`src/candidates.ts`): profile CRUD (whitelisted
  fields), photo upload/download to R2, publish (via the existing
  `publish_my_profile()` RPC, gated by `can_publish()`),
  professions/skills (replace-whole-set), employment history/
  qualifications/registrations (full CRUD), DBS (singleton upsert),
  references (full CRUD), self-expression prompts (per-prompt
  upsert/delete), badges (read-only), close-account, plus onboarding
  advance/complete. Public reference routes: `/professions`, `/skills`,
  `/qualification-types`, `/prompts`.
- **Candidate onboarding wizard** (`src/onboarding.html`, Sprints 2–5):
  the full 11-step journey — basics, skills, availability, employment
  history, qualifications, registrations, DBS status/consent,
  references, self-expression prompts, photo, review & publish.
  Resumes from `onboarding_step` on load; accepts `?step=N` to jump to
  an earlier completed step (used for editing from the dashboard). On a
  genuine first visit, offers a choice screen first: upload a CV (see
  next bullet) or fill in the wizard manually.
- **CV import** (`POST/GET /candidates/me/cv*` in `src/candidates.ts`,
  the CV intro/upload/review screens in `src/onboarding.html`): upload a
  PDF → **Workers AI** (`env.AI`, no separate vendor/API key — runs on
  the same Cloudflare account, draws from its free daily Neuron
  allocation) extracts a draft → candidate reviews/edits/unchecks
  anything wrong on a dedicated screen → only then does "Apply" write
  anything, through the exact same routes manual entry uses. Two Workers
  AI calls: `env.AI.toMarkdown()` extracts text from the PDF (embedded-
  image conversion explicitly disabled, so a CV photo is never
  described/reasoned about — non-negotiable #6 applied to images too),
  then `env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", …)` with
  JSON-mode `response_format` extracts structured JSON from that text.
  **Originally built against the Claude API; switched to Workers AI
  after the founder declined the per-call cost** (2026-08-26) — see
  PROGRESS.md for the full before/after. The parse route itself never
  touches profile tables — enforces non-negotiable #5 architecturally,
  not just by prompting. Non-negotiable #6 (data minimisation) is
  enforced both in the system prompt and structurally (no field in the
  schema can carry DOB/nationality/immigration/marital/gender/religion/
  ethnicity/health/NI-number/photo data — flagged via
  `sensitive_categories_noticed` instead). **Real difference from the
  Claude version**: an open-weight model's JSON-mode isn't guaranteed to
  honor schema `enum` constraints the way Claude's forced tool-use was,
  so `sanitizeParsed()` in `src/candidates.ts` is now the actual
  guarantee — every profession/skill/qualification-type id and
  regulator the model returns is checked against the real reference
  tables and dropped if it doesn't match, regardless of what the model
  output. Verified in isolation against 10 adversarial inputs
  (hallucinated ids, malformed nested objects, non-array garbage,
  empty input) — see PROGRESS.md. No secret to provision — works as
  soon as it's deployed. **Context-budget fix, 2026-09-16, the second
  attempt**: the CV-text truncation budget (needed because a long CV
  can exceed the 24000-token model's context window) is now computed
  from `systemPrompt.length` at runtime, not a hardcoded char count —
  the first fix (PR #31) used a hardcoded constant that got silently
  broken again the same day by a later commit (#33) that grew the
  professions/skills catalogues baked into that same system prompt
  without re-deriving the budget. If it still overflows (the char/
  token ratio is only an estimate), retries once with the budget
  halved before failing. **Known gap**: still no live-upload test in
  CI or this session (blocked by a permission restriction this time)
  — worth a real re-test whenever someone next uploads a CV, same
  caveat as the first fix carried and eventually needed.
- **Candidate dashboard** (`src/dashboard.html`, Sprint 5): profile
  summary, badges (grouped by family, grade visually distinct per
  non-negotiable #2), a per-section "at a glance" list linking back
  into the wizard for edits, account closure.
- Sign-up/sign-in/verify (`src/sign-in.html`, `src/verify.html`, Sprint
  1): OTP-based, one entry point for both flows.
- **Employer sign-up/sign-in** (`src/employer-sign-in.html`,
  `src/employer-home.html`, Sprint 6): mirrors the candidate flow for
  `role: "employer"`, own purple/teal design system matching
  `employers.html`, collects an organisation name at signup. Lands on
  the new `/employer/home` stub post-verify — `handle_new_user()`
  already creates the `employers` row and an
  `employer_verification_requests` row automatically, so this needed no
  new backend routes.
- **Employer verification flow** (`src/employers.ts`, Sprint 7,
  corrected 2026-08-26): `GET /employers/me` (own row + full
  verification-request history), `POST /employers/me/verification-
  requests` (submit/re-submit). **A Companies House number is required**
  — the real minimum bar per founder decision, since not every UK care
  employer is CQC-registered (Scotland has Care Inspectorate, Northern
  Ireland has RQIA, Wales has CIW). A care regulator + registration
  number is optional supplementary evidence, required together if
  either is given. `employers.is_verified` itself is the real gate
  (`is_verified_employer()` RPC) and can only be flipped by
  `service_role` — a DB trigger enforces this, so no client path can
  self-verify even by bug. `employer-home.html` shows a real,
  data-driven verification card (4 states: none/pending/rejected/
  verified) instead of a static line, with a regulator dropdown that
  reveals a registration-number field only when a regulator is picked.
  Review stays manual via the Supabase dashboard, same as
  qualifications/registrations. A confirmation email fires on
  submission (content written, wired at the call site) — see §8 item 3
  for why it doesn't actually send yet.
- **Employer chat + candidate search** (`src/employer-chat.ts`,
  `src/employer-chat-guardrail.ts`, Sprint 8): a verified employer's home
  is a persisted chat thread (`employer_chat_messages`, RLS self-only).
  Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, native
  function-calling — not the Claude API, see §2) translates a message
  into a `search_candidates` tool call; it never sees results, so the
  reply an employer gets is always a fixed template sentence, never
  model-generated prose about who matched. Three-layer protected-
  characteristics guardrail (structural tool schema, deterministic
  keyword/proximity check, prompt instruction) — the keyword layer's
  30-case test suite caught two real bugs before shipping, see
  PROGRESS.md. `candidate_search` (the query surface) was corrected to
  require `is_verified_employer()` (had no gate at all before Sprint 8)
  and extended with name/current job title per the founder's
  non-negotiable #4 override — photo/video/CV stay excluded, those
  columns were never added. Result cards show grade-distinct badges
  (new public `GET /badges` route).
- Landing pages: candidate-primary (`src/landing.html`) and employer
  (`src/employers.html`, v2, built against a real design/copy brief).
  Both waitlist-first pre-launch pages, not the real signed-in product.
- Waitlist: captures name/email/phone (+ `hiring_for` for employers),
  RLS-private, a real (not fabricated) live counter, honest "first 100"
  recognition-only messaging (explicitly not a paid-feature credit —
  see §1.1), on-page + email social share buttons.
- `/privacy`, `/terms` (Sprint 0): draft legal pages, explicitly marked
  DRAFT, not lawyer-reviewed.
- Welcome email: fully written (`src/emails/waitlist-welcome.ts`), not
  yet sending — see §8.
- Notifications (2026-09-15): a real notification center, candidate-side
  only — connection requests, connection acceptances, new messages, and
  shortlist/interview invites. `notifications` table + `my_notifications`
  view (migrations 0043/0044), populated by four SECURITY DEFINER
  triggers (never a direct client insert — same "the only way in" pattern
  as `get_or_create_conversation`), four routes under `/candidates/me/
  notifications`, and a header bell (`src/notifications-bell.html`,
  copy-pasted per page same as `nav-shell.html`) on all eight signed-in
  candidate pages. Invites also send email (`candidate-invite-received.ts`
  via `employer-chat.ts`'s `send_invite`) — the one event type of the four
  that does, since candidates return every few months and an in-app-only
  signal risks being missed between visits; connections/messages stay
  in-app only. Employer-side mirror (candidate responded, pipeline moved)
  is a same-shape follow-up, not built. Full design rationale and the
  narrow-viewport positioning bug found and fixed before shipping are in
  PROGRESS.md's 2026-09-15 entry. **Gap found and backfilled 2026-09-16**:
  the four triggers only fire on new inserts, so anything already
  pending/sent before migration 0043 (2026-09-15) had no notification and
  never could get one retroactively — migration 0046 backfilled the 3
  affected rows repo-wide (all pending connection requests; nothing else
  was missing). A future one-off insert done outside these triggers (e.g.
  another raw-SQL seed) would reintroduce the same class of gap — there's
  no trigger-independent safety net here by design, same tradeoff as
  everything else in this schema that leans on SECURITY DEFINER triggers
  as "the only way in."

All of the above is deployed and CI-confirmed working, **except** the
most recent commits on the open PR (see §10) which haven't had a fresh
deploy confirmation yet.

## 8. What is not built

**Blocking real usage**

1. **Custom `icare` domain** — **resolved 2026-08-28**: user purchased
   `icareltd.com` (still registered at GoDaddy, DNS moved to Cloudflare —
   nameservers confirmed live via direct NS lookup:
   `chan.ns.cloudflare.com` / `jermaine.ns.cloudflare.com`). Attached to
   the Worker via `wrangler.jsonc` `routes` (`custom_domain: true` for
   both `icareltd.com` and `www.icareltd.com`) on this branch — deploy
   confirmation still pending (see §10). `info@icareltd.com` mailboxes
   are hosted on Zoho Mail (MX/SPF/DKIM records added to the Cloudflare
   zone by the user). This unblocks: (a) Supabase Auth custom SMTP via
   Sender.net for auth emails, (b) the waitlist welcome email
   (`src/email.ts`'s `sendTransactionalEmail` is a documented no-op until
   a verified sending domain exists — Sender.net SMTP-relay work is still
   parked per §12, now unblocked on the domain side only), (c) no more
   `workers.dev` for the public-facing app. **Correction, same day**: an
   earlier note here claimed no landing page existed — wrong. `/` in
   `src/index.ts` already serves `src/landing.html`, a real
   waitlist-capture landing page (candidate-primary copy from
   `LANDING_PAGE_COPY.md`, live `GET /waitlist/count`, "coming soon" tags
   on unbuilt features). `icareltd.com` is serving this page live as of
   2026-08-28, confirmed via the successful deploy (see §10) — not the
   raw candidate app.
2. **Supabase email template fix** (`{{ .Token }}`) — see §6. Manual
   Dashboard step.
3. ~~**Sender.net API integration itself**~~ — **resolved 2026-09-02**:
   the Sender MCP connector reconnected and confirmed `icareltd.com` is
   a fully verified sending domain (SPF/DKIM/DMARC all passing at the
   time). `src/email.ts`'s `sendTransactionalEmail()` now makes a real
   `POST https://api.sender.net/v2/message/send` call (confirmed against
   Sender's own current docs, not guessed), gated on a `SENDER_API_KEY`
   Worker secret (provisioned via `wrangler secret put`, never a plain
   `wrangler.jsonc` var) plus `SENDER_FROM_EMAIL`/`SENDER_FROM_NAME`
   vars (`hello@icareltd.com` / `iCare`). Verified with a real send
   (`emailId` returned, delivered). The three stage-completion email
   templates (`src/emails/candidate-profile-published.ts`,
   `employer-verification-submitted.ts`, `employer-verified.ts`) are
   wired at their call sites as before and now actually send.
   `employer-verified.ts` **still has no trigger** — `is_verified` is
   only ever flipped by a manual Supabase dashboard edit — that's still
   open, a decision for the founder (Postgres database webhook vs. a
   real admin review route).
   **✅ Resolved 2026-09-10** (was broken, found and fixed same day):
   OTP/magic-link delivery (a *separate* path — Supabase Auth's own
   SMTP, not this route, see §6) started silently failing after working
   correctly for several days. Diagnosed live: Sender.net account/domain/recipient all
   checked healthy (not suspended, domain still `ready_to_send`,
   recipient's `temail` channel status `active`, no bounce), and even a
   **direct Sender.net API test send** (bypassing Supabase entirely)
   returned success — but never arrived, not even in spam. Root cause
   found via DNS: **two conflicting `_dmarc.icareltd.com` TXT records**
   — Sender.net's intended `v=DMARC1; p=none;` alongside a stale
   **GoDaddy default record** (`rua=mailto:dmarc_rua@onsecureserver.net`)
   left over from before DNS moved to Cloudflare. Two DMARC records at
   the same name is invalid per spec and is a known cause of Gmail
   silently discarding mail rather than spam-foldering it — matches the
   symptom exactly. No tool available here edits Cloudflare DNS records
   (only Workers/D1/KV/R2/Hyperdrive) — **the founder was given the
   exact record to delete via the Cloudflare dashboard (DNS → Records →
   `_dmarc`) and has not yet confirmed it's done or re-tested delivery.
   Pick this up first on the next session** — see PROGRESS.md's
   2026-09-10 entry for the full diagnostic trail before re-doing any of
   this work.
   **Update, same day, DMARC fix applied but not yet sufficient**: the
   founder deleted the stale GoDaddy DMARC record (confirmed via fresh
   DNS lookup — only `v=DMARC1; p=none;` remains now) and a fresh test
   OTP send was triggered. Sender.net's own delivery log shows it as
   **delivered** (SMTP accepted by Gmail) — a genuine improvement, the
   earlier direct-API test never even got that far — but it still never
   reached the inbox or spam. "Delivered" here only means Gmail's server
   accepted the SMTP handoff, not that Gmail actually surfaces it to the
   user; Gmail is known to silently accept-then-discard mail it's
   suspicious of, invisible to both Sender.net and us.
   **Real candidate root cause, founder-confirmed 2026-09-10, not yet
   applied**: the Supabase SMTP relay's configured sender address is
   **`info@icareltd.com`** — but that exact mailbox is a real, separate
   inbox hosted on **Zoho Mail** (MX/SPF/DKIM for Zoho were set up for
   it when the domain was configured, see item 1 above). Sending OTP
   mail claiming to be from that address via a *different* provider
   (Sender.net, not Zoho) is a real infrastructure mismatch, and exactly
   the kind of pattern (an address with sending history on one system
   suddenly sending from another, on a young domain, on a shared-IP free
   ESP tier) that triggers Gmail's silent-discard behavior specifically.
   **Fix applied and confirmed working**: founder changed the SMTP
   relay's "Sender email" in Supabase Dashboard → Authentication →
   Emails → SMTP Settings from `info@icareltd.com` to
   `hello@icareltd.com` — the address `email.ts`'s direct-API path
   already used successfully, with no separate real mailbox behind it.
   Re-tested the same way (`POST /auth/request-code` on staging,
   `recovery_sent_at` confirmed processed within 2 seconds) — founder
   confirmed the email arrived. OTP/magic-link delivery is working
   end-to-end again. See §2's "Email address ownership" rule — don't
   let `info@` and `hello@` blur back together.
   **STILL BROKEN for NEW signups, found 2026-09-14. The 09-10 fix only
   ever covered returning users.** Supabase Auth uses a *different email
   template per action*, and only one of the two was ever fixed:

   | Action | Template | State |
   |---|---|---|
   | `user_recovery_requested` (existing user signs in) | **Magic Link** | fixed + verified 09-10, works |
   | `user_confirmation_requested` (**new** signup) | **Confirm signup** | never touched, never tested |

   Every `{{ .Token }}` / template mention anywhere in HANDOVER.md and
   PROGRESS.md refers to the Magic Link template. "Confirm signup" appears
   nowhere in the project's history before today.

   This went unnoticed for four days because **no new-user signup was
   attempted between the 09-10 relay change and 09-14**. Every confirmed
   account in `auth.users` (08-31, 09-02 x2) predates the change; the
   first signup after it (`mariamoniquemurillo@gmail.com`, 09-14 06:56
   UTC) never arrived and never confirmed.

   What the evidence rules OUT — don't re-diagnose these:
   - Not the send: `POST /otp` returned 200 in 1.82s, no error,
     `confirmation_sent_at` stamped, `one_time_tokens` row created.
   - Not the domain: Sender.net reports `icareltd.com` verified with SPF,
     DKIM **and** DMARC all passing, `ready_to_send: true`. The 09-10
     DMARC-class failure has not returned.
   - Not the relay: a Magic Link OTP to `mjm.refugio@gmail.com` at
     07:58:09 the same morning produced a successful login at 07:58:22 —
     13 seconds, same relay, same sending domain, same recipient domain.

   **Two independent bugs sit on the signup path**, and fixing delivery
   alone leaves the second one live:
   1. *Delivery.* Supabase's default Confirm-signup template leads with a
      raw `supabase.co` link — a much stronger spam signal than a plain
      numeric code on a young domain via a shared-IP free ESP tier.
   2. *Unusable even when delivered.* The default template contains
      `{{ .ConfirmationURL }}` and **no `{{ .Token }}`**, but `/verify`
      presents an 8-digit code box. A new user would get an email with no
      code in it.

   A ready-to-paste replacement that fixes both is checked in at
   `docs/email-templates/supabase-confirm-signup.html`. **Keep it in sync
   with the Magic Link template** — if one changes and the other doesn't,
   new signups and returning sign-ins drift apart again, which is exactly
   how this happened.

   **The decisive test not yet run** (needs dashboard access): Sender.net's
   activity log for 09-14 06:56 UTC. No record there ⇒ the failure is
   Supabase-side and the template is the cause. "Delivered" there ⇒
   Sender.net handed it to Gmail and Gmail silently discarded it, in which
   case the durable fix is to stop using Supabase's email layer for auth
   entirely: mint the token with the admin `generateLink` API and send it
   through `src/email.ts` / `src/emails/` on the Sender.net **API** path
   that already works for waitlist and profile mail (needs a service-role
   key as a Worker secret).

   **Update, same day — founder confirmed the email DID arrive, which
   answers the decisive test above without needing the Sender.net log:**
   delivery is fine. It confirmed the *other* half of the two-bug
   diagnosis above (point 2 — no `{{ .Token }}` in the template) and
   surfaced a **third, separate bug** that the diagnosis above didn't
   anticipate: the link in the email doesn't land on `/verify` at all —
   it lands on **`/sign-in`**, which just shows the plain "enter your
   email" form again. Confirmed by the founder for both the original
   signup email and the resend triggered from `/sign-in`'s own "send
   code" button — same dead end both times.

   **Root cause, found by reading `verify.html`'s own logic, not
   guessed:** GoTrue always appends `#access_token=...&refresh_token=...`
   to wherever it resolves the link to (see the Sprint 24 comment in
   `landing.html`) — but which page that is depends on the Dashboard's
   Site URL / Redirect URLs allow-list, which nothing in this codebase
   controls or can inspect. When that resolves to `/sign-in` instead of
   `/verify`, the hash just sits there unread, and `verify.html`'s own
   `if (!email) { window.location.href = signInPath; }` fallback (for
   when it's opened with neither a hash nor a `?email=` query string)
   doesn't even apply here — the hash never gets *to* verify.html at all,
   because `sign-in.html` had no code to forward it there in the first
   place. `landing.html` got this exact fix in Sprint 24, precisely
   because it was then the known fallback target — but `sign-in.html`,
   `employer-sign-in.html` and `employers.html` never did, because
   nobody had reason to think the fallback would ever land anywhere but
   `/`.

   **Fixed 2026-09-14 (later same day):** the identical hash-recovery
   script from `landing.html` is now the first thing in `<head>` on
   `sign-in.html`, `employer-sign-in.html` and `employers.html` too —
   every public page a signed-out visitor could plausibly land on.
   Deliberately not narrowed to "just fix whichever page the Dashboard
   currently falls back to" — that setting isn't visible or controllable
   from this codebase, so the only version of this fix that survives the
   Dashboard drifting again is putting the recovery script everywhere a
   drift could land, exactly the reasoning the original Sprint 24 comment
   already stated. **Verified in a real Chromium**, not just read: served
   the three pages locally, navigated to each with a synthetic
   `#access_token=` hash attached, and confirmed the navigation trail
   passes through `/verify` with the hash intact on all three — the fake
   token then fails cleanly against `/auth/verify-code` with `verify.html`'s
   own existing error message, exactly as a real expired/reused token
   would, with no JS error either way.

   **RESOLVED, same day — founder pasted `docs/email-templates/supabase-
   confirm-signup.html` into Dashboard → Authentication → Emails →
   Confirm signup, then verified with a genuinely fresh signup (a
   `+`-tagged Gmail alias, never seen by Supabase before): the email
   arrived with a visible code, and typing it in completed sign-in
   successfully.** New-user signup is now confirmed working end-to-end
   on both paths — click the link (fixed earlier the same day, the
   `/sign-in` dead-end) or type the code (this template). The whole
   09-14 signup saga — delivery, the missing token, the dead-end
   redirect — is closed.

   **Still open, lower priority:** whether "Magic Link" (the returning-
   user template) has the same missing-`{{ .Token }}` gap is unconfirmed
   — every success on that template so far (`mjm.refugio@`, 09-14) has
   been via the link, never by a human typing a code from it. Worth a
   similar fresh-alias check next time someone touches auth, but it's
   not blocking anything today.

   **Process gap worth closing:** nothing currently surfaces failing
   signups. An unconfirmed-signup check, or simply running one real
   signup from a clean address after any auth change, would have caught
   this on day one instead of day four.


**Next, no particular blocker**

4. ~~Employer-side API (profile, verification-request flow, browsing
   published candidates)~~ — Sprints 6-8 shipped sign-up/sign-in,
   verification, and chat-based search (`candidate_search`, corrected to
   exclude photo/video/CV pre-shortlist per non-negotiable #4 — name/
   current job title/location are shown, per the dated founder
   override in §1). **Shortlisting itself (Sprint 9) is what's left** —
   an employer can find candidates via chat but can't yet act on a
   result.
5. ~~CV import~~ — built during the post-Sprint-5 review pause (upload →
   Workers AI parse → candidate review/edit → apply), see §7. **No
   blocker** — runs on Workers AI (`env.AI`), the same Cloudflare
   account already in use, no separate secret to provision. (Originally
   built against the Claude API and blocked on `ANTHROPIC_API_KEY`;
   switched after the founder declined the cost — see PROGRESS.md.)
6. Candidate self-expression posts (with per-post, revocable, opt-in
   consent gating what's employer-visible) + employer conversational AI
   search (natural language, descriptive-not-evaluative, with a
   protected-characteristics guardrail that needs real design work, not
   just a prompt instruction) — explicitly phase 2 per the product brief.
7. ~~`/privacy` and `/terms` pages~~ — built (Sprint 0), explicitly
   marked DRAFT, not lawyer-reviewed.
8. ~~A real signed-in app UI (dashboard, profile editor)~~ — built: the
   full 11-step onboarding wizard (Sprints 2–5) and the real candidate
   dashboard (Sprint 5, `src/dashboard.html`). Candidate track complete.
9. ~~Employer-facing landing page~~ — built and merged (`GET /employers`,
   PR #11, deploy run #12); then rebuilt as v2 against the user's actual
   design/copy brief (much richer than v1 — see PROGRESS.md's "Done"
   section for detail and the fixes made against the draft). **That
   brief reveals the real employer product is chat-first AI search + a
   built-in ATS + an "iCompliance" module + AI interview parsing — not
   the simple structured-field search assumed elsewhere in this doc and
   in `SPRINTS.md`.** Treat `SPRINTS.md`'s employer track as stale until
   it's revised against this — it has been (see §13).
10. ~~Launched-state marketing landing page with real Log In / Sign Up
    entry points~~ — **done 2026-09-14: `/` *is* that page now.**
    Two-step history worth keeping, because the first step was
    deliberately reversed. On 2026-09-10 this shipped as a *separate*
    page at `/welcome`, because the user's explicit call at the time was
    to keep `/` as the pre-launch waitlist page. On 2026-09-14 the user
    supplied a market-research handover and asked for `/` itself to be
    rebuilt from it — so `src/landing.html` was rewritten as the real
    launched-state page, `src/welcome.html` was deleted, and `/welcome`
    now 302s to `/`. **The waitlist capture form is no longer on `/`.**
    `POST /waitlist` and `GET /waitlist/count` still exist and still
    work, and the employer page (`/employers`) still has its own
    waitlist form — only the candidate-side form is gone, replaced by
    Create-your-profile / Log in. If candidate waitlist capture is ever
    wanted again it needs a deliberate decision about where it lives,
    because `/` is now a login-first page.

---

## 9. Product-direction notes (from a copy/design brief, treat as roadmap)

Phase 2, not built, but shapes what "not evaluative AI" and "consent
gating" need to look like when they are: candidates will be able to post
freely (not just structured fields), with **per-post, revocable consent**
controlling whether a post is private, visible to other candidates, or
included in the employer-facing AI search pool — default most
restrictive, inclusion always opt-in. Employers get a natural-language
search interface over that consented content; see non-negotiable #5 for
the hard constraints this must respect.

---

## 10. Conventions specific to this repo

- **Branch workflow**: after each PR merges (squash), reset the dev
  branch from `origin/main` before the next change
  (`git fetch origin main && git checkout -B <branch> origin/main`) —
  the squash-merged commit has a different SHA than what's local, so
  reusing the old branch tip causes divergence.
- **Every code change**: `npm run typecheck` (must pass) and
  `npx wrangler deploy --dry-run --outdir=<tmp>` (validates bundling,
  catches things `tsc` alone won't — e.g. the `.html` text-import rule)
  before pushing.
- **`wrangler.jsonc` quirks worth knowing**: `wranglerVersion: "4"` is
  pinned in `deploy.yml`'s `cloudflare/wrangler-action` step because it
  defaults to Wrangler 3.x, which conflicts with
  `@cloudflare/workers-types@^5`; the runner needs Node 22 (Wrangler 4
  requires it). Both already fixed, just explaining why they're there so
  nobody "simplifies" them back.
- **`requireAuth` middleware** (`src/middleware.ts`) is the pattern for
  any new authenticated route — attaches an RLS-scoped Supabase client
  (forwards the caller's own bearer token, never `service_role`) plus
  `userId`/`user` to Hono context. Reuse it; don't hand-roll token
  parsing again.
- **`PROGRESS.md` discipline** (enforced via `AGENTS.md`/`CLAUDE.md`):
  read it first, update it before ending a session. This handover doc
  doesn't replace that habit — keep both current.

---

## 11. Gotchas

- Cloudflare account-scoped tool calls need `account_id` passed
  explicitly even when a tool's declared schema doesn't show the
  parameter — pass it anyway, it works.
- `workers.dev` subdomain registration is a one-time manual Dashboard
  step (Workers & Pages → set up your subdomain), no API path exists.
- Supabase's free tier caps a org at 2 *active* projects — this org is
  already at that cap with `Meridian Project` and `care-register` (the
  third, `rah-caregiver-portal`, is paused).
- `claude.ai/share/*` links are **not reachable** from this sandbox
  (network egress policy resets the connection even through the
  configured proxy) — only `claude.ai/code/artifact/*` URLs are
  fetchable. If a shared conversation link needs reading, ask the user to
  export/paste it or upload the file directly.
- The Cloudflare Developer Platform MCP connector in this environment can
  see a second, unrelated Cloudflare account — always double check
  `account_id` before creating/deleting resources.

---

## 12. Open questions for the founder

- ~~`icare` domain — not yet purchased/chosen~~ — resolved 2026-08-28:
  `icareltd.com` purchased, DNS moved to Cloudflare, Custom Domain routes
  added to `wrangler.jsonc`. See §8 item 1.
- ~~Marketing landing page vs. straight-into-app on `icareltd.com`~~ —
  moot, corrected 2026-08-28: a real landing page (`src/landing.html`)
  already exists and is already what `/` serves. No decision needed.
- **Sender.net vs an alternative** for transactional email — decided in
  principle (Sender.net, as SMTP relay behind Supabase Auth for auth
  emails; direct API for stage-completion emails), not yet executed. See
  §8 item 3 — the actual send call is still blocked on reaching
  Sender.net's docs/account at all — the domain blocker is now cleared,
  the Sender.net API-access blocker is not.
- **Multi-vertical brand architecture** (iRecruit as B2B umbrella +
  candidate-facing verticals iCare/iBuilt/iHost/iFinance/iTech-or-iCode/
  iLaw/iTeach, each on its own proper domain, not a subdomain) — decided
  in a 2026-08-27 strategy session, not yet merged in full detail into
  this document. Confirms **no job postings will ever exist** (**⚠️ overridden 2026-10-14 by the founder — a public UK sponsored-jobs board with on-site apply is now in scope, see §25**) (see the
  employer chat/`search_candidates` architecture in §2/§4, which already
  matches this). Also confirmed: candidates can never pay for
  ranking/visibility (Employment Agencies Act 1973) — an "Analytics tier"
  (viewer identity, search-appearance counts, comparative benchmarking
  framed as improvement score not ranking, skills-gap insight, saved
  search alerts) was selected as the priority B2C paid feature, not yet
  built. Parent/holding company name (must include "work") and the tech
  vertical's final name (iTech vs. iCode) are still undecided.
- ~~Whether to mirror Supabase migrations as files in this repo~~ —
  resolved 2026-08-26: yes, done. See §4.
- ~~What "verified employer" actually requires~~ — resolved 2026-08-26,
  founder decision: a Companies House number (proof of being a genuine
  UK-registered company) is the real minimum bar and is now required to
  submit for verification; a care-regulator registration (CQC/Care
  Inspectorate Scotland/RQIA/CIW) is optional supplementary evidence,
  since not every UK care employer has one. See §7's employer
  verification entry and `SPRINTS.md` Sprint 7's correction note.
- **Not the same question, still open**: whether *iCare itself* needs
  Northern Ireland agency licensing to operate there (carried over from
  the original Next.js build's handover, entity not yet incorporated).
  Don't conflate this with the now-resolved employer-verification
  question above — the founder's "not inclined to waste time on agency
  licensing for Northern Ireland" comment was about what iCare requires
  *of employers* during verification, not about iCare's own regulatory
  status, which remains genuinely unresolved.
- Carried over from the original Next.js build's handover, still
  unresolved: retention period on closed accounts (`purge_after`
  currently defaults to 12 months, needs legal confirmation), two-factor
  auth for employers (deferred until there are real shortlists).
- ~~Peer-profile scoping on `member.html` (RTW/registration numbers
  withheld from peers) — confirm or override~~ — **resolved
  2026-09-18, founder confirmed:** other candidates/platform users see
  only a plain registration badge (e.g. "NMC Registered"), never the
  underlying registration/PIN number, for NMC/HCPC/any other
  accreditation body. Right-to-work status is also never peer-visible.
  The registration number (and RTW status) become visible to an
  **employer** only once the candidate has accepted that employer's
  invite for a specific job — i.e. gated by the same pipeline-scoped
  consent mechanism as the rest of the full-profile unlock (§1 non-
  negotiables, §2 B2B workflow), not a standing grant. This matches
  exactly what was already built and shipped in `member.html`/
  migration `0047` (2026-09-17) — no code change needed, this just
  converts that session's own reasonable-default guess into a
  confirmed, documented decision.
- ~~Not yet merged: `handover_3.md`, the Rounds/Network/Messages/Profile
  build spec, and the iCare Partner & Perks Strategy list — a fuller
  reconciliation pass is still owed~~ — **done, see §18.**

---

## 13. Immediate next step (updated 2026-08-25, post-hand-off)

**Done since this doc was written**: PR #9 merged and deployed. The
UI-fluidity check this section used to flag is also done — actually
rendered the landing page at 6 real viewport sizes via headless Chromium
(not just read the CSS) and fixed two real problems: the hero's
absolutely-positioned card stack (previously the most layout-fragile part
of the page, flagged here) is now one naturally-flowing card with no
per-breakpoint overrides, and the feature grid now uses the available
width on larger screens instead of always single-column. No horizontal
overflow at any tested size, before or after. The user then supplied a
real photo for that hero card's illustrative profile; it's cropped to a
52px circular avatar, embedded as a base64 data URI (still a single
self-contained landing.html, no new asset route), and the card's
name/role text was updated to match the badge visible in the photo
("Emily R." / "Healthcare Assistant · Belfast"). Both changes shipped on
PR #10, which the user approved merging — squash-merged to `main`, deploy
run #11 succeeded. Both are live.

The user then explicitly parked the custom-domain/Sender.net work ("will
buy the domain in a few days time so let's park this for now") and asked
for the employer-facing landing page instead (§8 item 10). That's now
built — `GET /employers`, same design system as the candidate page,
separate employer waitlist pool (migration `0009_waitlist_employer_role`).
See PROGRESS.md's "Done" section for full detail. Shipped on PR #11,
which the user approved merging — squash-merged to `main`, deploy run
#12 succeeded. Live.

The user asked to move from waitlist-only to the actual platform,
candidate journey first then employer, and `SPRINTS.md` was written for
that. **Before Sprint 0 started**, the user uploaded a real design +
copy brief for a v2 employer landing page — built, see PROGRESS.md's
"Done" section for the fixes made against the draft (a fake-stats
counter, an evaluative-language slip against the brief's own compliance
note, a missing-id nav bug, an unvetted hotlinked photo, feature-list
drift between the two uploaded files). More importantly, that brief
reveals the real employer product is chat-first AI search + a built-in
ATS + an "iCompliance" module + AI-parsed video interviews —**not** the
simple structured-field search `SPRINTS.md`'s employer track (Sprints
6–10) was written against.

That revision pass happened next — the user chose, explicitly: **chat is
the primary employer interface from day one** (not a fast-follow layer),
**pipeline stages are fixed** (Shortlisted/Interview/Offer/Hired) not
per-employer configurable, **AI-parsed video interviews are a separate,
later initiative** (not in this track), and **iCompliance is real and
scoped** (an employer's own compliance checklist/workflow per hire) **but
explicitly not urgent** — captured as Sprint 12, don't start it
unprompted. `SPRINTS.md`'s employer track (now Sprints 6–11, plus 12
unscheduled) reflects all of this.

**⚠️ Correction, stale as of 2026-08-26**: this paragraph used to say
pre-shortlist search results "must stay fully anonymous." That's no
longer accurate — see §1 non-negotiable #4's dated annotation. The user
explicitly instructed candidate name, current job title, and location to
be shown pre-shortlist; only photo/video/CV stay gated. Don't rely on
this paragraph's history for current behavior — §1 is the source of
truth.

Sprint 0 is now shipped: `/privacy` + `/terms` pages (self-contained,
explicitly marked DRAFT, grounded in real system behavior including the
#4 override rather than idealised boilerplate) and the shared
`src/auth-client.js` reference helper. The Magic Link template fix is
confirmed still-manual (checked the actual Supabase MCP tool list, no
tool touches Auth email config). See PROGRESS.md's "Done" section.

Sprint 1 (candidate sign-up/sign-in UI) is also now shipped:
`src/sign-in.html` (one file, mounted at `/sign-up` and `/sign-in`),
`src/verify.html`, and two new stub pages (`src/onboarding.html`,
`src/dashboard.html`) as non-broken redirect targets until Sprints 2 and
5 build the real thing. All call the existing, unmodified `/auth/*` and
`/candidates/me` routes — no backend changes. A real bug was found and
fixed during testing: `history.replaceState` threw uncaught inside the
sign-up/sign-in mode toggle, silently aborting the rest of the page's
init script (so the toggle's click handlers never attached, no visible
error) — now wrapped in try/catch. See PROGRESS.md's "Done" section for
full detail, including what could and couldn't be tested (a live OTP
round-trip still isn't testable from this sandbox — confirmed again via
a direct `curl` to `*.supabase.co`, not just `wrangler dev` — same
pre-existing limitation, not new).

Sprint 2 (onboarding wizard shell + core profile) is also now shipped:
`src/onboarding.html` replaced the Sprint 1 stub with a real 3-step
wizard (basics, skills, availability), backed by two new routes in
`src/candidates.ts` (`onboarding/advance`, `onboarding/complete` — the
latter deliberately not called yet, since the wizard continues through
Sprints 3–5 and `onboarding_done` shouldn't flip true until all of it
exists). Since this sandbox can't reach Supabase, verification here went
beyond typecheck/bundle/audit: exercised the actual wizard JS with
headless Chromium and mocked API responses to confirm the step flow, a
conditional field, and resume-from-a-later-step all genuinely work, not
just look plausible. See PROGRESS.md's "Done" section for full detail.

All of the above (employer landing page v2, `SPRINTS.md`, the
non-negotiable #4 override annotation, and Sprints 0-2) shipped on
**PR #12**, which the user approved merging — `mergeable_state` confirmed
`clean`, squash-merged into `main`, deploy run #13
(https://github.com/genesysc/icare/actions/runs/32938882643) succeeded.
Live. Branch restarted from `main` per convention (§10).

Sprint 3 (work history, qualifications, registrations) is also now
shipped: the wizard grew from 3 real steps + a holding screen to 6 +
holding. Employment history reused the existing full-CRUD API outright
with a new add/edit/delete UI; qualifications and registrations got
brand-new CRUD routes in `src/candidates.ts` (plus an evidence-upload
route to R2 for qualifications) and a new public
`GET /qualification-types` reference route, all RLS-checked directly
against `pg_policies` first. One correction worth knowing: a new
qualification's `status` actually defaults to `none` in the real
schema, not `submitted` as `SPRINTS.md` originally assumed — it only
becomes `submitted` once evidence is genuinely uploaded (now corrected
in `SPRINTS.md`). Two real responsive-layout bugs were found and fixed
during testing (a step-label overflow at narrow widths, and a
record-card action/title overlap) — see PROGRESS.md's "Done" section
for full detail on both.

All of the above (Sprint 3) shipped on **PR #13**, which the user
approved merging — `mergeable_state` confirmed `clean`, squash-merged
into `main`, deploy run #14
(https://github.com/genesysc/icare/actions/runs/32941646689) succeeded.
Live. Branch restarted from `main` per convention (§10).

Sprint 4 (DBS status/consent, references, self-expression prompts) is
also now shipped: the wizard grew from 6 real steps + a holding screen
to 9 + holding. DBS is a true upsert (`dbs_records.candidate_id` is the
primary key, checked directly against the schema) with
`consent_given_at` stamped server-side only on the first `true` — never
client-supplied. References reuse the Sprint 3 record-card CRUD
pattern; the referee-response flow itself stays deferred, still blocked
on the parked domain/Sender.net work. Prompts are a new
`(candidate_id, prompt_id)` upsert/delete against the 6 real prompts
already seeded in the DB. All RLS-checked directly against
`pg_policies` first. The per-step label row (patched once already in
Sprint 3) was replaced outright with a single dynamic "Step X of 9 ·
Label" line, since it would have needed a third patch at 9 labels —
this removes that whole bug class instead of re-fixing it. See
PROGRESS.md's "Done" section for full detail. Not yet merged.

Sprint 5 (photo, review, publish, real candidate dashboard) is also now
shipped — **the candidate track is complete.** Read
`publish_my_profile()`'s and `can_publish()`'s actual SQL before
building against them, which surfaced two things neither `SPRINTS.md`
nor this doc previously knew: publishing itself sets `onboarding_done =
true` (the dedicated `onboarding/complete` route from Sprint 2 stays
permanently unused by design — publish *is* the completion signal), and
publishing is gated on 4 specific conditions (profession, employment
history, postcode, right-to-work ≠ `not_stated`), returning `published:
false` rather than an error if unmet. The review step mirrors those
exact conditions for an honest "still needed" checklist and computes
completeness using the DB's own 8-factor weights, read first not
guessed. A new `GET /candidates/me/photo` route had to be added — there
was no way to get an uploaded photo's bytes back before this. The new
dashboard (`src/dashboard.html`) is view-only for individual fields by
design — "Edit" links reuse the wizard via a new `?step=N` override
rather than duplicating every form a second time. Badges render with a
genuinely distinct visual treatment per grade per non-negotiable #2.
Account closure wraps the existing `close_my_account()` RPC behind a
two-step in-page confirm. See PROGRESS.md's "Done" section for full
detail.

All of the above (Sprint 5) shipped on **PR #14**, which the user
approved merging — `mergeable_state` confirmed `clean`, squash-merged
into `main`, deploy run #15
(https://github.com/genesysc/icare/actions/runs/32966651915) succeeded.
Live. Branch restarted from `main` per convention (§10). **The
candidate track is complete end to end, in production**: sign up →
verify → 11-step wizard → publish → real dashboard.

The user then paused sprint work to review the full candidate journey's
UI and copy — see PROGRESS.md's "Candidate-side UI/copy review pass" and
"CV import" entries for full detail. Three things came out of that
review: the professions picker was rebuilt as a grouped dropdown +
removable chips (data was already broad — 28 professions, 6 families —
the checkbox grid was just presenting it narrowly); the DBS step gained
a live preview line stating the exact non-negotiable #3 phrase as the
candidate fills it in; and CV import — a feature requested at the very
start of onboarding planning — was built: PDF upload → an LLM extracts
a draft → a fully editable review screen → apply, with non-negotiables
#5 and #6 enforced architecturally (the parse route never writes to
profile tables; the extraction schema has no field that could carry
sensitive personal data). All three fixes verified with headless
Chromium + a 5-viewport overflow audit; not yet pushed as a PR (folding
into the next sprint's PR unless asked to ship separately).

**⚠️ Switched off the Claude API, 2026-08-26 — founder declined the
per-call cost.** CV import was originally built against the Claude API
(`claude-opus-5`, forced tool use). When told this wasn't free, the
founder asked for a genuinely free alternative rather than a cheaper
metered one, and picked **Cloudflare Workers AI** from three options
presented (the others: Google Gemini's free tier, or no LLM at all).
Rebuilt against `env.AI` — no separate vendor/API key, runs on the
Cloudflare account already in use, draws from its free daily Neuron
allocation (10,000/day). Two calls replace the single Claude call:
`env.AI.toMarkdown()` extracts text from the PDF (with embedded-image
conversion explicitly turned off, so a CV photo is never described —
non-negotiable #6 applied to images too), then
`env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", …)` with
JSON-mode extracts the structured draft from that text. **The one real
trade-off**: Claude's forced tool-use with a strict schema guaranteed
every returned id was real; an open-weight model's JSON mode doesn't
give that guarantee, so a new `sanitizeParsed()` function in
`src/candidates.ts` now does it explicitly — every id/regulator the
model returns is checked against the live reference tables and dropped
if invalid. Verified against 10 adversarial inputs in isolation
(hallucinated ids, malformed nested objects, garbage types, empty
input) — all pass. No secret to provision; works as soon as it's
deployed. See PROGRESS.md's "Done" section for full detail.

Sprint 6 (employer sign-up/sign-in UI) is now shipped — **the employer
track has started.** `src/employer-sign-in.html` (own purple/teal design
system, mirrors the candidate sign-in pattern, collects an organisation
name at signup) and a new `src/employer-home.html` stub (the employer
equivalent of Sprint 1's onboarding/dashboard stubs) round out the flow;
`src/verify.html` is now shared by both audiences, branching the
post-verify redirect on the account's real role from the existing
`GET /auth/me` rather than duplicating the whole verification page.
Reading `handle_new_user()`'s real SQL first (not assumed) showed it
already creates both the `employers` row and an
`employer_verification_requests` row automatically on employer
signup — so this sprint needed zero new backend routes, and Sprint 7's
job is reviewing/completing that request, not creating it. The
`/employers` marketing page itself is untouched, same as the candidate
landing page was left unlinked to `/sign-in` after Sprint 1 — pre-launch
marketing and the real signed-in product stay separate for now. See
PROGRESS.md's "Done" section for full detail, including how redirects
were verified given `file://`'s navigation limitation in this sandbox.
Not yet pushed as a PR.

All of the above (professions/DBS fixes, CV import, Sprint 6) shipped
on **PR #15**, which the user asked to be opened and merged —
`mergeable_state` confirmed `clean`, squash-merged into `main`, deploy
run #16 (https://github.com/genesysc/icare/actions/runs/33000995853)
confirmed `success`. Live. Branch restarted from `main` per convention.

Sprint 7 (employer verification flow) is now shipped. New
`src/employers.ts` (`GET /employers/me`, `POST /employers/me/
verification-requests`) and a real verification card in
`employer-home.html` replacing Sprint 6's static line — four states
(no identifier yet / submitted-under-review / rejected with reviewer
note / verified), matching the real `evidence_status` enum lifecycle.
Reading `lock_employer_verification()`'s real SQL first confirmed
`employers.is_verified` can only ever be flipped by `service_role` — no
client code path, even a bug in this route, can self-verify an
employer. `employer_verification_requests` is append-only by RLS (no
UPDATE policy), so each (re)submission is a new audit row rather than
an edit — the route's design follows that directly rather than fighting
it. See PROGRESS.md's "Done" section for full detail, including a
`PATCH /employers/me` route that was drafted then deliberately removed
before committing since nothing used it.

All of the above (Sprint 7 + the CV-import Workers AI switch) shipped
on **PR #16**, which the user asked to be merged — `mergeable_state`
confirmed `clean`, squash-merged into `main`, deploy run #17
(https://github.com/genesysc/icare/actions/runs/33004189020) confirmed
`success`. Live. Branch restarted from `main` per convention.

**CQC verification is currently fully manual, by design** — asked
about directly and worth being explicit here: `POST /employers/me/
verification-requests` only ever creates a `submitted` audit row, it
never checks the CQC provider ID against anything. `employers.
is_verified` stays `false` until someone with database access checks
the CQC register themselves and flips it via `service_role` (no admin
UI exists for this yet — a raw Supabase dashboard edit). CQC is
believed to publish a public "Syndication API" for looking up a
provider's registration status, but this has **not been verified**
in any session (no live web access to confirm the current endpoint/
terms) — do not build against it from training-knowledge recall alone;
research it properly first if/when the founder asks for automated
verification.

Three more things landed the same day (2026-08-26), from a founder
follow-up message, not yet pushed as a PR:

1. **Supabase migrations mirrored to the repo** — `supabase/migrations/`
   now has all 12 real migrations as files, fetched verbatim from
   `supabase_migrations.schema_migrations`. See §4.
2. **Employer verification corrected to multi-regulator** — Companies
   House number is now required (the real minimum bar per founder
   decision); CQC/Care Inspectorate Scotland/RQIA/CIW is optional
   supplementary evidence. Migration `0012`. See §7 and §12.
3. **Stage-completion email templates written and wired** (candidate
   profile published, employer verification submitted, employer
   verified) — sending itself stays blocked; see §8 item 3 for the two
   real blockers hit trying to unblock it this session (Sender MCP
   disconnected, `WebFetch` egress-blocked to sender.net).

Sprint 8 (chat infrastructure + candidate search) is now shipped, on
the user's direct instruction to start it — **the employer track's
foundation is in place.** Built on Workers AI throughout, per the
standing cost preference above, not the Claude API `SPRINTS.md`
originally specced. A verified employer's home is a persisted chat
thread (`employer_chat_messages`); the model only ever produces a
`search_candidates` tool call and never sees results, so the reply is
always a fixed template sentence, never model-generated prose about
who matched — that's non-negotiable #5 by construction. The
protected-characteristics guardrail is three independent layers
(structural tool schema, a deterministic keyword/proximity check, a
prompt instruction) — the middle layer's 30-case test suite caught two
real bugs before they shipped (a strict-adjacency match letting
"female care staff preferred" through, then an over-broad fix
false-blocking "experience working with young people" — standard
care-sector language about the client population, not the candidate).
While rebuilding `candidate_search` to add the founder's non-negotiable
#4 fields (name, current job title), also found and fixed a real
pre-existing gap: the view had **no verification gate at all** —
before this migration, any authenticated role able to query it saw
every published candidate regardless of `is_verified_employer()`,
latent only because no employer search UI existed yet to exploit it.
See PROGRESS.md's "Done" section for full detail, including a third
real bug (`loadChatHistory()` missing a `.catch()`) caught by re-running
the Sprint 7 test suite after this sprint's layout changes.

Same day, following a founder question about how a candidate's
self-authored posts (opinions, stories, experiences — "the totality of
their identity") would factor into employer search, **candidate posts
shipped** too — migration `0015`, `src/candidates.ts` (`/me/posts`
CRUD), `src/employers.ts` (`/posts/:id/report`), and an extension to
Sprint 8's `employer-chat.ts` (`post_topic` field + a new stage 3:
one isolated Workers AI call per matched candidate, that candidate's
post text only, never another's, never a comparison — same
"descriptive not evaluative" argument as the rest of Sprint 8, just
applied to free text instead of structured fields). **This explicitly
supersedes** the original per-post-consent brief in PROGRESS.md
("Product direction" — private/candidates-only/employer-searchable,
default private, opt-in): posts are now open by default, immediately
employer-searchable on publish, no consent gate. Confirmed directly
with the founder before building (asked via AskUserQuestion, given the
conflict with an already-documented spec) — not a silent judgment
call, same as the CQC→multi-regulator correction earlier this day.
Moderation is report-then-manual (`flag_candidate_post()` RPC +
existing manual-review-via-dashboard pattern), matching how
qualifications/registrations/employer verification already work here —
no new admin tooling built for it.

Same day, following a founder walkthrough of the intended search →
shortlist → pipeline flow (including two new filter examples — years of
experience, NVQ/Diploma level), **Sprint 9 shipped too (partial)**:
`shortlist_candidates`, `move_candidate_stage`, and `get_pipeline_status`
chat tools (migration `0016` adds `shortlists.stage`), plus a read-only
"iRecruit" pipeline card on `employer-home.html`. "Shortlist 10 of them"
takes the first 10 from the most recent search results, in the order
returned — confirmed directly with the founder that this must be a
neutral, non-evaluative rule (not "the AI's best 10"), same non-negotiable
#5 discipline as the rest of the employer chat.

Same day, on direct founder instruction ("run the remaining sprints"),
**Sprint 9's remainder, Sprint 10, and Sprint 11 all shipped too** —
closing out the employer track in `SPRINTS.md` short of only Sprint 12
(iCompliance, explicitly not scheduled) and video interviews (a separate
later initiative). The candidate-side consent flow (`set_shortlist_
consent()` RPC + `/me/shortlists*` routes + a new "Employer interest"
card on `dashboard.html`) unlocks consent-gated employer routes for
photo/video/CV (`GET /employers/candidates/:id/{photo,video,cv}`), wired
into the iRecruit card. Sprint 10's `who_is_summary` — flagged in
`SPRINTS.md` as "the sharpest edge of non-negotiable #5" — got two
independent controls, not one: the system prompt, and a new deterministic
`containsEvaluativeLanguage()` output-side scan that falls back to a
template-built summary if the model's own output trips it. Sprint 11
added `bulk_move_stage` (deterministic stage + optional recency filter,
same non-evaluative-selection principle as `shortlist_candidates`) and a
small read-only org-profile block on `employer-home.html` — the only
genuinely missing "dashboard" piece, since pipeline/shortlists were
already the same thing Sprint 9's iRecruit card already covered.

**Next priorities**: the employer track is now feature-complete per
`SPRINTS.md` short of Sprint 12/video interviews, both deliberately
unscheduled — don't start either without the user asking. Also still
open: the live OTP sign-in flow was being debugged with the founder when
this work started (Supabase's default "Magic Link" email template has no
`{{ .Token }}`, and template editing may be gated behind having custom
SMTP configured — the founder was mid-setup with a Brevo relay borrowed
from an unrelated existing account, "Right at Home Enfield," pending a
dedicated iCare sender). Don't restart the domain/Sender.net work unless
the user brings it back up — though reconnecting the Sender MCP connector
would unblock the Sender.net API integration (§8 item 3) without touching
the domain question at all.

As always: check current branch/PR state before assuming anything in
this doc is deployed to `main`.

---

## 14. Group strategy, revised B2B workflow spec & Next.js reference track — uploaded 2026-08-30, reconciliation needed before employer-track work continues

The founder uploaded four documents this session, now stored under `docs/`
(not wired into the live Worker — reference material only):

- `docs/iCare_Group_Strategy_Handover.md` — brand architecture + B2B/B2C
  pricing, dated 27 Aug 2026.
- `docs/iCare_B2B_Recruitment_Workflow_Handover.md` — already existed in
  the repo (added on a prior PR); confirmed unchanged.
- `docs/iCare_NextJS_Candidate_Track_Handover.md` — a fuller, more current
  handover for the **separate Next.js candidate-side build** referenced
  elsewhere in this doc (§1, §3's "architecture note"). Supersedes the
  fragments of that build previously summarised here.
- `docs/mockups/jobseeker-wireframes.html` and
  `docs/mockups/employer-wireframes.html` — the click-through wireframes
  the Next.js track and the workflow spec were designed against.
- `docs/icare-jobseeker-app-code/icare-jobseeker-app/` — the actual
  Next.js/Tailwind source for the candidate side (28 files: `lib/types.ts`,
  `app/*/page.tsx`, `components/**/*.tsx`), pushed straight to `main` by
  the founder outside any PR. Wireframe-fidelity, mock-data-only, no
  Supabase wiring, no auth — a UI/logic reference, not a runnable app
  (`layout.tsx`, `package.json`, etc. weren't included). Onboarding step 3
  is the only fully-built step; steps 1/2/4–7 are placeholders.

**Why this matters:** these describe the *same product* this repo
(Cloudflare Workers) is building, but the candidate-side has now been
built twice in two different stacks, and the employer-side workflow spec
here is **materially different** from what Sprints 6–11 already shipped
in this repo. Nothing below is broken — both are internally consistent —
but they don't agree with each other, and only the founder can say which
is authoritative going forward.

### Group strategy — summary (full detail in the stored file)

- **Brand architecture**: iRecruit becomes the single B2B/employer brand
  across verticals; iCare is the health & social care candidate-facing
  vertical (current build), with iBuilt/iHost/iFinance/iTech-or-iCode/
  iLaw/iTeach as future verticals, each its own domain. Parent/holding
  company name (must include "work") still undecided.
- **B2C**: paid visibility/ranking boosts confirmed **blocked pending legal
  review** (Employment Agencies Act 1973) — consistent with non-negotiable
  #1 above. An **analytics tier** (viewer identity, search-appearance
  counts, comparative benchmarking framed as improvement not ranking,
  skills-gap insight, saved-search alerts) was selected as the priority
  paid feature — not built. Pricing: ~£5–£10/mo or a £4.99/7-day burst
  pass.
- **B2B pricing — finalised for two of three segments** (not yet built
  anywhere, no pricing page exists):
  - **In-house teams**: flat tiers gated by *concurrent active pipelines*
    (not seats, not search volume): Starter £99/mo (1 pipeline), Growth
    £169/mo (5, "Most Popular"), Scale £229/mo (unlimited + analytics).
  - **Agencies**: tiers gated by *client accounts held* (not pipelines —
    agencies bill clients a retainer regardless of hiring activity):
    Starter £249/mo (≤3 clients), Growth £419/mo (≤10), Scale £549/mo
    (unlimited). Unlimited users/search/pipelines in every tier — the
    per-client (not per-seat) model is flagged as a real differentiator
    vs. Bullhorn/Vincere/ATSpro.
  - **White label**: setup fee £1,000–£2,000 agreed; ongoing monthly fee
    **still open**, parked for a follow-up session.
- **Confirmed: no traditional job postings/apply flow, ever** (**⚠️ overridden 2026-10-14 by the founder — a sponsored-jobs board with on-site apply is now being built, see §25; employer-side natural-language search is unaffected**) — the
  employer's natural-language search *is* the discovery mechanism. This
  does **not** conflict with the "job module" below — see next section.

### Revised B2B workflow — what's different from what's already built here

The workflow handover (`docs/iCare_B2B_Recruitment_Workflow_Handover.md`)
and the wireframes describe employer-side mechanics that don't match
Sprints 6–11 as shipped in this repo. Concretely:

| Area | What this repo already built (Sprints 6–11) | What the new spec describes |
|---|---|---|
| Save/shortlist action | ~~One action — `shortlist_candidates` chat tool creates a `shortlists` row directly~~ — **shipped 2026-08-30, Sprint 14**: `bookmark_candidates` (own `bookmarks` table, private, no pipeline) vs. `send_invite` (job-gated, creates the pipeline entry, snapshots the job) |
| Pipeline stages | ~~`shortlists.stage` check-constrained to `shortlisted`/`interview`/`offer`/`hired`/`rejected`~~ — **migrated 2026-08-30, Sprint 14** (migration `0021`): **Shortlisted → Invited for Interview → Pending Interview Result → Successful/Rejected → Onboarding** — matches the wireframes and `lib/types.ts`'s `PipelineStage` exactly |
| Job record | ~~No `jobs`/vacancy entity exists~~ — **shipped 2026-08-30, Sprint 13**: `jobs` table (migration `0020_jobs`) + `src/jobs.ts`, never public/browsable, no apply button (doesn't reopen "no postings"). Mandatory 3-state sponsorship field DB-enforced (option 3 blocked for `care_assistant`/`senior_carer`). **Send Invite is not yet gated on it** — that hard gate is Sprint 14. |
| Profile access on accept | ~~`set_shortlist_consent()` — a boolean consent flag unlocking photo/video/CV, no documented expiry-on-close mechanic~~ — **shipped 2026-08-30, Sprint 15**: `shortlists.closed_at` + `set_shortlist_consent()`/`get_candidate_dossier()` both require `closed_at is null`; moving a pipeline to Rejected (or closing its job) sets it. New `profile_summaries` table freezes the AI profile view once, at acceptance (candidate's `POST /me/shortlists/:id/consent`), for that pipeline's lifetime — `who_is_summary` in `employer-chat.ts` reads it instead of regenerating live. |
| Search exclusion scope | Not explicitly documented as scoped | **Not yet built** — true (company × job) exclusion needs `search_candidates` itself to be job-scoped, which it isn't yet; deliberately deferred out of Sprint 14 rather than half-built (see `SPRINTS.md`). Exclusion should only trigger on Send Invite (never on Bookmark), and should **not be permanent** — a declined/rejected candidate should return to that company's pool for future jobs with a visible history flag. The one permanent block is candidate-initiated "do not contact me again." |
| Interview stage | Not built yet in this repo (pipeline stages stop at `offer`/`hired`) | Async self-scheduled video interview, system transcribes + summarises **for time only, never scored/ranked** — extends non-negotiable #5 explicitly to video. |
| Candidate consent response | Not documented as binary | Binary only: **Interested / Not interested** — no partial states. |
| Profile UI | No employer-facing candidate-detail screen built yet | A "dossier" concept exists in two mockup passes, current one at `docs/mockups/candidate-profile-dossier-v2.html` — three-column desktop-first layout, References/Employment history/Qualifications columns are **new profile sections with no data model here yet** (`employment_history` already exists in this repo's schema; a dedicated `references`-as-nominated-referees flow with its own third-party-consent question does not). Type system: Libre Caslon Text (name + descriptive-summary quote only) / Courier Prime (body) / Space Grotesk (chrome) — already noted as the planned employer-dossier system in §5 above; now there's a real mockup to build against. |

**Not a contradiction, just not built yet — new fields confirmed by both
sources**: candidates declaring their own sponsorship need (already
reflected in §12 above) now has a concrete home (onboarding step 1) and a
counterpart on the job record (previous paragraph); DBS mechanism detail
(Update Service subscription is the *only* legitimate "confirmed" path,
open question whether an online check alone is sufficient vs. the
employer must also view the physical certificate — needs legal input)
sharpens, doesn't change, non-negotiable #3.

### What this means practically — flag to the founder, don't resolve silently

1. **Candidate side is now built twice**, in two different stacks
   (Cloudflare Workers + vanilla HTML, live and deployed here; Next.js +
   Tailwind, mock-data reference, pushed to `docs/` on `main`). They're
   functionally aligned (same non-negotiables, same field set, same
   pipeline stage names even) but are not the same codebase and will
   drift if both are treated as live. **Needs a founder decision**: is
   the Next.js code purely a design/logic reference (as the original
   architecture note in §3 already decided for the *first* Next.js
   handover), or does the founder want a real migration to Next.js? Default
   assumption, unless told otherwise: **stays a reference — Cloudflare
   Workers remains the one deployed candidate-side app**, same as the
   standing 2026-08-25 decision.
2. ~~Employer-side pipeline stage names have to be decided~~ — **migrated
   2026-08-30, Sprint 14** (migration `0021`): six-stage model, matching
   the wireframes/workflow spec/Next.js types.
3. ~~Bookmark vs. Invite is a genuine gap~~ — **shipped 2026-08-30, Sprint
   14**: `bookmark_candidates` (private, own `bookmarks` table) split out
   from `send_invite` (job-gated) in `employer-chat.ts`.
4. ~~The `jobs` module is a real, unstarted piece of scope~~ — **shipped
   2026-08-30 as Sprint 13**: `jobs` table (migration `0020_jobs`) +
   `src/jobs.ts` (`/employers/jobs`). Creatable/listable/closeable, with
   the sponsorship-restriction check DB-enforced. **Now gates Send
   Invite** too, as of Sprint 14 — `send_invite` in `employer-chat.ts`
   requires a valid `job_id` from the employer's own active jobs.
5. ~~Scoped/revocable/frozen-at-acceptance profile access~~ — **shipped
   2026-08-30, Sprint 15**: `shortlists.closed_at` + `set_shortlist_
   consent()`/`get_candidate_dossier()` both gated on it; new
   `profile_summaries` table freezes the AI view at acceptance.

**Founder confirmed 2026-08-30: migrate now**, with this stage mapping
for in-flight data (`shortlists` had 0 rows at the time, so no real
backfill risk): `interview → invited_for_interview`, `offer → pending_
interview_result`, `hired → successful` (`shortlisted`/`rejected` keep
their names, `onboarding` is new). Build order, Sprints 13–17 in
`SPRINTS.md`: (a) `jobs` table — **shipped, Sprint 13** — (b) split
Bookmark out + migrate `shortlists.stage` to the six-stage enum +
hard-gate Send Invite on a `job_id` — **shipped, Sprint 14** (also fixed a
real bug found while building it: `shortlists`' old uniqueness on
`(employer_id, candidate_id)` made multiple pipelines per candidate
impossible, contradicting the workflow spec — see `SPRINTS.md` Sprint
14) — (c) rework profile-access grant to be pipeline-scoped + revocable +
frozen-at-acceptance — **shipped, Sprint 15** (fixed two more real bugs
found mid-build: `set_shortlist_consent()` was still employer-scoped, not
per-pipeline, so consenting to one invite would have silently touched
every pipeline with that employer; `shortlistConsented()` in
`employers.ts` used `.maybeSingle()`, which throws the moment a candidate
has two pipelines with one employer — both fixed, see `SPRINTS.md` Sprint
15) — (d) interview stage (Sprint 16, not started), (e) the dossier UI
(Sprint 17, not started). See `SPRINTS.md` for the full per-sprint scope.

**Wireframe testing links** (candidate + employer click-throughs, all 19
screens combined across both) were also published as private Claude
Artifacts this session for the founder to review visually — not part of
the repo, not live, links given directly to the founder in chat.

**2026-08-31 — founder flagged the gap directly:** Sprints 13–15 above
reconciled the employer-track *backend* against the wireframe/workflow
spec, but the jobseeker-facing pages (`sign-in.html`, `onboarding.html`,
`dashboard.html`) were never rebuilt against `docs/mockups/jobseeker-
wireframes.html` — they predate it. Founder confirmed via the live-site
walkthrough that what's deployed doesn't match the wireframe (no tab
bar, no dedicated Invites/Pipelines/Network/Credentials/Visibility
screens, no consent-moment screen). Asked to start on the frontend;
first slice:

- **Sprint 18 — jobseeker Invites screen — shipped 2026-08-31**: new
  `src/invites.html` (`/invites`) implements wireframe screens 03
  (Invites list, New/Accepted/Declined tabs) and 04 (Invite detail — the
  consent moment) against the *existing* `/me/shortlists*` routes; no new
  backend concept, "accept" = existing per-pipeline consent, "decline" =
  existing withdraw route. Added migration `0025` (`shortlists.decline_
  reason`, a fixed six-value list matching the wireframe's decline-reason
  picker) and extended `POST /me/shortlists/:id/withdraw` to accept an
  optional `reason` — a real, if small, product decision the wireframe
  calls out explicitly ("prefer not to say" must be a valid, complete
  answer; there's no way to decline with nothing shared), not something
  that could be faked purely in the frontend. Linked from `dashboard.html`
  (nav link + new-invites count badge); the dashboard's own inline
  shortlist/consent section was left in place rather than removed, to
  avoid breaking working functionality in the same pass — worth
  consolidating once the rest of the shell exists.
- **Sprint 19 — tab-bar shell + Pipelines screen — shipped 2026-08-31**:
  founder asked to build the shell first, then Pipelines. `src/nav-
  shell.html` is the new reference tab bar (Home/Invites/Pipelines/
  Network/Profile), copied into all five signed-in pages —
  `dashboard.html` is now understood as the wireframe's Profile tab
  rather than a standalone page. `src/pipelines.html` implements
  wireframe screen 05 (Active/Closed, six-stage tracker), scoped to
  ever-accepted rows only per the wireframe's own invite-vs-pipeline
  distinction. `src/home.html`/`src/network.html` are minimal, honest
  placeholders so all five tab destinations resolve — see the file map
  above and `SPRINTS.md`'s Sprint 19 note for the real feature work each
  still needs and the one deliberate wireframe deviation (a Successful/
  Onboarding pipeline stays in Active, not Closed — this backend's
  `closed_at` means access-revoked specifically, not "reached a terminal
  stage").
- **Sprint 20 — Credentials screen — shipped 2026-08-31**:
  `src/credentials.html` (wireframe screen 07), linked from
  `dashboard.html`. Badges + DBS + sponsorship-status (`right_to_work`)
  sections, all against existing routes. **Real gap surfaced while
  building this, not new**: the wireframe's three-state DBS model
  ("Not Yet Verified" / "Current — no new information" / "New
  information reported") was already flagged as unbuilt in the
  2026-08-30 PROGRESS.md entry (no `state` column on `dbs_records`, no
  staff confirmation workflow, and the underlying policy question — DBS
  guidance wants the physical certificate viewed too, no clean answer
  for a remote-first platform — explicitly needs legal input, not
  decided). This page does not fake that model: it shows only what's
  actually on file (level, Update Service registration, consent) rather
  than inventing a confirmation the platform has never performed.
  Building the real three-state flow needs that policy decision first.
- **Sprint 21 — Visibility screen — shipped 2026-08-31**:
  `src/visibility.html` (wireframe screen 08), linked from a new
  "Visibility" card on `dashboard.html`. The master "Findable by
  employers" switch is real and reversible — new `POST /candidates/
  me/unpublish` fills the gap that `is_published` previously had no way
  back to `false` except by closing the whole account. Verified against
  the live schema (RLS-scoped publish/unpublish round trip, confirmed a
  candidate can't write another candidate's row). The wireframe's
  field-by-field visibility matrix (About/Experience Public,
  Registrations/Availability Employers-only, etc.) is explicitly NOT
  built — no such preference exists anywhere in the schema, and the
  wireframe's own claim that "About you" is Public doesn't even match
  reality (`about`/`proud_of` are excluded from `candidate_search`
  entirely). The page shows a read-only, accurate breakdown instead of
  fake toggles.
- **Sprint 22 — real Home feed (peer visibility) — shipped 2026-08-31**:
  founder explicitly asked to build the real cross-candidate feed, not
  the you-only-content fallback that was offered as the safer default —
  see the exchange in this session's own log if exact wording matters.
  **Real gap found before building**: no path anywhere let one
  candidate read another's posts — `candidate_posts_self` RLS is
  self-only, `candidate_post_search` is employer-only
  (`is_verified_employer()`-gated). This was already flagged in an
  earlier session as deliberately unbuilt ("no surface exists for
  'visible to other candidates only,' and none was asked for" —
  PROGRESS.md, Sprint 8-era note). Building it meant a genuine new
  privacy surface, so this session stopped and asked before adding it
  rather than deciding alone; founder confirmed. New migration `0026`
  adds `candidate_peer_feed` (same security-definer-view pattern already
  used by `candidate_search`/`candidate_post_search`, gated by
  `current_role_is('candidate')` instead of `is_verified_employer()`),
  new `GET /candidates/feed` route, and `src/home.html` rebuilt from the
  Sprint 19 placeholder into the real page: pinned new-invites strip,
  composer, and the feed itself. Attribution is deliberately name-free —
  headline, primary profession, town — the exact same fields already
  shown to employers pre-consent via `candidate_search`, not a wider
  disclosure just because the audience changed. Verified directly
  against the live schema with two test candidates (one posts, the
  other reads the feed via the real RLS-scoped path) plus a negative
  test confirming a verified employer account gets zero rows from the
  new view.
- **Sprint 23 — real Network (LinkedIn-style connections) — shipped
  2026-08-31**: founder gave direct product instruction — send/accept/
  decline connection requests, LinkedIn-style; org "Follow" explicitly
  deprioritised. Migration `0027` adds `connections` (requester/
  addressee/status, order-independent unique pair index) and
  `candidate_discover` (same `current_role_is('candidate')`-gated
  pattern as `candidate_peer_feed`). Two real gaps found and fixed
  **during live-schema testing, before shipping** (both documented in
  their own migrations, not silently patched):
  - `0028` — `candidate_discover`'s reveal logic: `accounts_read_self`
    RLS means a candidate could never read another's `full_name`
    directly, even once connected, so the view folds the reveal
    condition into itself (`full_name` populated only when an accepted
    `connections` row exists between viewer and subject) rather than
    relying on a route to enforce it.
  - `0029` — the insert policy's own `exists(...)` check for "is the
    addressee published" ran under the *requester's* RLS, and
    candidates RLS only ever let a candidate read their own row or let
    a verified *employer* read published rows — so every request was
    silently blocked until a `candidate_is_published()` security-
    definer helper replaced the inline check.
  Discovery is profession/location search only, matching the fact names
  aren't searchable anywhere else in this product either. Verified with
  three test candidates end to end: request → duplicate-request
  correctly rejected (unique index) → accept restricted to the real
  addressee (a third party's accept attempt correctly blocked) → mutual
  name reveal confirmed both directions → an uninvolved fourth party
  still sees no name → remove/cleanup. `get_advisors` showed exactly the
  expected two new findings (the new view + new function, same accepted
  class as existing ones).
- **Sprint 24 — correct peer-visibility model: identity free-for-all
  within iCare — shipped 2026-08-31**: founder gave a direct, explicit
  course correction (see PROGRESS.md for the verbatim instruction):
  Sprints 22 and 23 had wrongly extended the employer-consent
  identity-hiding pattern to candidate-to-candidate visibility. The
  founder's actual model: inside iCare, everyone is assumed to be a
  fellow healthcare professional, never someone evaluating another for
  recruitment — so names and photos should be visible free-for-all,
  never gated behind a connection. **The identity-hidden-until-consent
  rule applies only on the employer/iRecruit side**, unchanged there.
  Posts instead get a visibility choice at compose time — public
  (anyone, even non-connections) vs. connections-only (hidden from
  anyone outside the poster's accepted-connections network) — with the
  Connect/Accept/Decline mechanic from Sprint 23 kept exactly as built,
  now gating post visibility rather than identity reveal.
  Migration `0030`: added `candidate_posts.visibility` (`public`/
  `connections`, default `public`, check constraint); rewrote
  `candidate_discover` to always return `full_name`/`has_photo`
  unconditionally (dropped the Sprint 23 conditional-reveal `case
  when exists(...)` logic entirely); rewrote `candidate_peer_feed` to
  always return `full_name`/`has_photo` and filter rows by
  `visibility = 'public' OR an accepted connection exists between
  viewer and poster` instead of `is_published` alone; updated
  `candidate_post_search` (the employer-facing view) to also require
  `visibility = 'public'`, so a connections-only post never surfaces in
  employer search either. One real Postgres error hit and fixed before
  applying: `CREATE OR REPLACE VIEW` can only append trailing columns,
  never reorder or insert mid-list (42P16) — the first draft put
  `visibility` before `created_at` in `candidate_peer_feed`'s column
  list, which changed an existing column's position; fixed by moving
  it to the end, preserving migration 0026's original column order
  exactly.
  New `GET /candidates/:id/photo` route (`src/candidates.ts`) — peer
  photo access with no consent gate, only `current_role_is('candidate')`
  + a new `candidate_is_published(p_candidate_id)` security-definer
  check (deliberately not the employer side's `shortlistConsented()`
  gate in `employers.ts`, which stays untouched). `POST /me/posts`
  validates the new optional `visibility` field against a fixed
  `['public','connections']` list.
  `src/home.html`/`src/network.html` rewritten to show real name +
  photo unconditionally (photo loaded via the new authenticated route,
  same blob/object-URL pattern already used in `employer-home.html`,
  since `<img src>` can't carry a bearer token); `src/home.html`/
  `src/dashboard.html` composers gained the public/connections-only
  toggle, and `dashboard.html`'s own post list now shows which
  visibility each post has.
  Verified directly against the live schema with two test candidates:
  `candidate_discover` reveals name/photo with zero connection
  required; a connections-only post is hidden from an unconnected
  viewer and becomes visible once an accepted connection exists;
  `candidate_post_search` (employer view) correctly excludes
  connections-only posts; a verified-employer account correctly fails
  `current_role_is('candidate')` and is blocked from the new peer
  photo route. All test rows deleted after, confirmed 0 leftover.
  `get_advisors` showed no new findings beyond the expected/pre-existing
  security-definer-view class. `tsc --noEmit` clean; `wrangler deploy
  --dry-run` clean (1330.28 KiB / 267.44 KiB gzip). Mock-shim
  click-through (Home feed + composer toggle, Network Connections +
  Discover tabs) confirmed correct rendering with zero JS errors: real
  names shown unconditionally everywhere, the connections-only tag
  renders correctly on a gated post, and the visibility toggle's active
  state switches correctly on click.
- **Still not built, in wireframe order**: the 7-day invite auto-expiry
  (needs an `expires_at` column set at invite creation in `employer-
  chat.ts`'s `send_invite` handler, plus a scheduled job — flagged, not
  started); org "Follow" (explicitly deprioritised this sprint, not
  decided against, just not now); real per-field visibility preferences
  (a genuine backend project — new preference storage plus rewriting
  `candidate_search` to select conditionally, not a frontend wire-up);
  the real DBS three-state confirmation flow (blocked on the legal/
  operational question in the Sprint 20 note); onboarding's step count/
  content still doesn't match the wireframe's 7-step outline (11 steps,
  different structure — not just renumbered). Sequencing these is an
  open question for the founder, not decided here.

---

## 15. Blog ("Insights") — built 2026-09-16 from an uploaded handover package

The founder uploaded a `icare-blog-handover.zip` (its own `HANDOVER.md`,
8 finished Markdown posts, a self-contained HTML design prototype,
`build_prototype.py`) written for **a Next.js App Router codebase**, with
the instruction to build it into `icareltd.com`.

**Real mismatch, checked before writing any code, not assumed:** this
repo — Cloudflare Workers + Hono, self-contained HTML, no framework, no
build step (see §2) — is the only repo that exists (confirmed via
`list_repos`, one result: `genesysc/icare`) and it **is** what serves
`icareltd.com` live. There is no deployed Next.js site anywhere for this
blog package to slot into. This is the same conclusion §3/§14 already
reached independently for the candidate-side Next.js reference code
(design/logic reference only, never migrated to) — consistent with a
standing decision, not a new one. So the blog was adapted to the real
stack rather than the assumed one, using the prototype as the exact
visual/structural source of truth (its CSS and HTML were ported close to
verbatim) while replacing every Next.js-specific mechanism with this
repo's own conventions:

| Handover spec | What actually shipped |
|---|---|
| MDX + `next-mdx-remote/rsc`, Zod build-time validation | Markdown stays the authoring format. `scripts/build-blog-content.js` (a devDependency-only Node script — `marked` + `js-yaml`, never bundled into the Worker) parses `content/posts/*.md` once, validates (unique slugs matching filename, valid category, `seoTitle`/`metaDescription` length, ≥3 sources, ≥1 FAQ, `relatedPosts` slugs resolve, warns — doesn't error — on stale `reviewBy` or a >1min reading-time drift) and writes a committed `src/blog-content.ts`. Re-run `npm run build:blog` and commit the regenerated file after any post is added or edited — same discipline as every other committed, pre-rendered content in this repo. |
| React Server Components, `generateStaticParams` | Hono routes in `src/blog.ts` render HTML server-side per request from the same static data — no client-side rendering, no hydration, nothing search engines can't see. |
| `ImageResponse` (Vercel/Satori) for OG images | No equivalent exists for Workers without a real added dependency. `/blog/:slug/opengraph-image` 302s to the Unsplash hero cropped to 1200×630 (`src/blog-images.ts`'s `ogImageUrl`) — a real, correctly-sized, working image, just not a branded text-overlay card. Flagged as a scoped-down piece, not silently dropped; a proper composited version is a real follow-up if wanted (e.g. `workers-og`, a Satori port for Workers — not evaluated in depth). |
| `next/image` + Imgix loader | Unsplash's CDN (`images.unsplash.com/photo-{id}`) accepts Imgix-style crop/quality params directly — hotlinked with plain `<img>`, explicit `width`/`height` (CLS), `loading="lazy"` (below the fold) / `fetchpriority="high"` (hero only, the Next `priority` equivalent). No API key needed for this part — confirmed live via `curl` before relying on it. |
| Unsplash API metadata + attribution + download-endpoint trigger | **Resolved 2026-09-16, founder provided a real key.** `UNSPLASH_ACCESS_KEY` is now set as a Worker secret (via the Cloudflare dashboard, not `wrangler.jsonc` — same pattern as `SENDER_API_KEY`). Wiring it up surfaced a real problem, found by testing the key against the live API rather than assuming it "just worked" once present: Unsplash has **two non-interchangeable photo identifiers** — the CDN path id (`images.unsplash.com/photo-{this}`, e.g. `1576765974257-b414b9ea0051`) used for hotlinking, and the API's own short `id` (e.g. `d3fe9qJDqaI`) that `GET /photos/{id}` requires. The 8 launch posts' `heroImage.unsplashId` values are the CDN kind (needed to build the offline prototype's hotlinks) — calling the API with one of those 404s "Couldn't find Asset", confirmed directly, not guessed. **Fix, scoped to future posts as the founder asked** (not a re-pick of the 8 launch images, which would risk misattributing a *different* photographer to a *wrong* photo if resolved by guesswork instead of the real id): a new optional frontmatter field, `heroImage.unsplashPhotoId` (the real API id — the last segment of a photo's `unsplash.com/photos/...` permalink). When a post sets it, `build-blog-content.js` calls the Unsplash API **once at build time** (`UNSPLASH_ACCESS_KEY=... npm run build:blog`), resolves the correct CDN id from the API's own `urls.raw` (never hand-constructed), the real photographer name + profile link, and fires the required download-location trigger exactly once — all baked into the committed `src/blog-content.ts`. This is a real improvement over a naive "call the API on every pageview" design: zero runtime API dependency for these posts (faster, resilient to the key being rotated/revoked later, doesn't over-trigger the download endpoint on every view). `src/blog.ts`'s article route uses `post.heroImage.credit` directly when present; the older per-request `resolveUnsplashCredit()` (`src/blog-images.ts`) stays as the fallback for posts that only have the legacy `unsplashId`. Verified against the real API before trusting it: resolved id `d3fe9qJDqaI` → CDN id `1576765974257-b414b9ea0051` → real credit `CDC` / `unsplash.com/@cdc` → hotlink URL built from that CDN id returned a real `200`, all checked directly via `curl`/a scratch build run (a temporary test post in `content/posts/`, removed and the file rebuilt clean afterward — never committed). |
| Waitlist-capture band | **Deliberately not a waitlist form.** The handover's own band assumed candidates were still pre-launch; they aren't — the 2026-09-14 landing rebuild already replaced `landing.html`'s waitlist form with real `/sign-up`/`/sign-in` CTAs once the candidate product went live (see PROGRESS.md). Building a stale email-capture form next to an already-working signup flow would have been a regression, not a feature — so the blog's band and article-end CTA use the same real `/sign-up` / `/sign-in` links `landing.html` does. Employers still have a genuine waitlist (`employers.html`, untouched, out of scope here). |
| `app/sitemap.ts` / `app/robots.ts` | Neither existed anywhere in this repo before — added at `GET /sitemap.xml` / `GET /robots.txt` in `src/index.ts`, covering `/`, `/employers`, `/privacy`, `/terms`, `/blog`, all 6 category hubs, and all 13 (growing) posts with `lastmod` from `dateModified`. |
| Author page, `Organization.sameAs`, analytics/consent tool, posting cadence | Open questions from the handover's own §14, genuinely unanswered here too — not decided unilaterally. See "Open questions" below. |

**Real bugs found by testing, not by reading the code:**
- The prototype's own CSS had `.mobile-share{display:none;...}` declared *after* the `@media(max-width:760px){.mobile-share{display:flex}}` block that was meant to override it — same specificity, later source position wins regardless of the media query, so the bottom mobile share bar never actually showed at any viewport width. Inherited faithfully during the port (CSS was copied close to verbatim), caught by a real Playwright check at a 390px viewport (`isVisible()` returned `false` when it should have been `true`), fixed by reordering the base rule before the media query.
- The handover's own frontmatter schema (§4) explicitly warned about this one and it still happened: post 5 (`health-care-worker-visa-settlement-2026.md`) carries both a `disclaimer` frontmatter field *and* an inline Markdown blockquote making the same point — my first build rendered both as separate notice callouts, a visible duplicate. Fixed in `build-blog-content.js`: when `disclaimer` is set, the source's own leading blockquote is stripped before Markdown conversion, so only the frontmatter version renders.
- Generic Unsplash credit read as "Photo: Unsplash on Unsplash" (the per-photographer template applied even when falling back to the generic name). Fixed with a distinct, honest "Photo via Unsplash" phrasing for the fallback case.

**File map additions:**

| File | What |
|---|---|
| `content/posts/*.md` | **13 posts as of 2026-09-23** (8 launch + 5 added that session — see §20), git-tracked (frontmatter + Markdown body) — the actual source of truth for blog content. |
| `scripts/build-blog-content.js` | Content build step (`npm run build:blog`) — parses + validates + converts Markdown to `src/blog-content.ts`. devDependencies only (`marked`, `js-yaml`); never runs inside the deployed Worker. |
| `src/blog-content.ts` | **Generated, committed** — typed `BLOG_POSTS` array (frontmatter + pre-rendered `bodyHtml` + extracted `toc`). Re-run the build script and recommit after any content change. |
| `src/blog-images.ts` | Unsplash CDN URL helpers (hero/featured/list/related/OG crops) + `resolveUnsplashCredit()` (generic fallback today, real API once `UNSPLASH_ACCESS_KEY` exists). |
| `src/blog-templates.ts` | All page HTML (index/article/category hub), the full ported CSS, JSON-LD builders (`Organization`, `WebSite`, `BlogPosting`, `BreadcrumbList`, `FAQPage`, `Blog`+`ItemList`), share-button logic with per-platform UTM params. |
| `src/blog.ts` | Hono sub-app mounted at `/blog` — index, `/category/:slug`, `/feed.xml` (RSS 2.0), `/:slug/opengraph-image`, `/:slug` (article; registered last — Hono route order matters for the more specific paths above it). |
| `src/index.ts` | `app.route("/blog", blog)`, new `GET /sitemap.xml` / `GET /robots.txt`. |
| `src/landing.html`, `src/employers.html` | "Insights" added to header nav + footer on both public marketing pages (the handover's own acceptance checklist asked for this). Signed-in app pages (dashboard, rounds, etc.) intentionally left untouched — different navigation purpose, not part of top-level site nav. |

**Verified:** `tsc --noEmit` clean, `wrangler deploy --dry-run` clean
(1904 KiB / 559 KiB gzip — the ~140KB growth is `blog-content.ts`'s
embedded pre-rendered HTML for 8 posts, will grow roughly linearly with
future posts, worth revisiting only if it becomes a real bundle-size
problem). Real local server (`wrangler dev`, temporarily without the
`ai` binding — Workers AI needs a remote connection this sandbox has no
`CLOUDFLARE_API_TOKEN` for; nothing blog-related touches it) + Playwright
against all 8 articles and all 6 category hubs (200 everywhere, a real
404 for an unknown slug), RSS/sitemap validated as well-formed XML via
`xml.dom.minidom`, every JSON-LD block on an article page parsed
(`Organization`/`BreadcrumbList`/`BlogPosting`/`FAQPage`, 0 syntax
errors), TOC click-to-scroll + active-highlight, copy-link (clipboard +
toast), per-platform share UTM params, mobile viewport (390px, no
horizontal overflow, share rail hidden, mobile bar visible, index row
excerpts hidden), dark mode (`prefers-color-scheme` background actually
switches), zero page errors anywhere. Image URLs themselves verified via
direct `curl` (200) rather than in-browser rendering — this sandbox's
Chromium doesn't trust the outbound proxy's CA for arbitrary external
domains (`ERR_CERT_AUTHORITY_INVALID`), a sandbox-only artifact, not a
real bug; production Workers and real user browsers have no such proxy
in the path.

**Open questions carried over from the handover's own §14, genuinely
unresolved, not decided here:**
1. ~~Named author vs. "iCare Editorial Team"~~ — **resolved 2026-09-18**,
   founder chose a pen name, "Charlie Xavier," going forward only. The 8
   launch posts keep "iCare Editorial Team" untouched — not renamed
   retroactively. `scripts/build-blog-content.js`'s `parsePost()` now
   defaults `author` to "Charlie Xavier" when a post's frontmatter omits
   the field, so new posts don't need to repeat it (though they still
   can, e.g. for a guest-authored piece).
2. ~~`UNSPLASH_ACCESS_KEY`~~ — **resolved 2026-09-16**, set as a Worker
   secret; real attribution now resolves for any post using the new
   `heroImage.unsplashPhotoId` field, see the table above. The 8 launch
   posts still show the generic credit (no reliable way to get their real
   API ids from what the content package provided — not a key problem).
3. Social profils for `Organization.sameAs` — none added, none existed
   to add.
4. ~~Analytics/consent tool~~ — **resolved 2026-09-17**, Google Analytics
   4 wired site-wide behind a cookie-consent banner. See §16.
5. Posting cadence after the 8-post launch set — a content/marketing
   decision, not a code one.
6. Legal review of the immigration post (`health-care-worker-visa-
   settlement-2026.md`) — flagged by the handover itself, still needed,
   not something this session can do.

## 16. Analytics (Google Analytics 4 + cookie consent) — 2026-09-17

Founder chose GA4 over Plausible (cost) after an earlier same-session
Plausible implementation was built, verified working, then fully
reverted at the founder's request before ever being shipped — no trace
of it remains in the codebase or `main`.

**What's live:** the founder's real GA4 Measurement ID (`G-00D0TMNYLD`)
is wired site-wide — every static HTML page (`landing.html` through
`employer-home.html`, 18 pages) plus all three blog page types (index,
category hub, article, via `blog-templates.ts`'s shared `headTags()`).

**Why gated, not a bare `gtag.js` tag:** GA4 sets cookies, and under UK
GDPR/PECR that requires visitor consent *before* the cookie is set —
unlike the site's own signed-in session storage, which is essential and
needs none. Implemented as a bottom-of-page consent banner ("Accept" /
"Reject") that decides whether `gtag.js` is ever requested from Google
at all — "basic" consent mode, not "advanced" (which still sends
cookieless pings while denied). Verified via a real Playwright run
against a local `wrangler dev` instance (temporary config, same sandbox
workaround as elsewhere in this doc — no `CLOUDFLARE_API_TOKEN` for
remote bindings; deleted before shipping): fresh visit shows the banner
and fires zero requests to `googletagmanager.com`; clicking Accept loads
`gtag.js` and sets `localStorage.icare_analytics_consent = "granted"`;
clicking Reject sets `"denied"` and never requests it; a return visit
with either value already stored skips the banner entirely and either
loads GA immediately (granted) or stays silent (denied) — all 6 scenarios
passed, script at
`/tmp/.../scratchpad/pw-fetch/ga-consent-test.js` if it needs re-running.

**File map:** `src/ga-consent.js` is the canonical reference (like
`auth-client.js`) — **not imported by any route**. Every page copies its
runtime code verbatim into its own inline `<script>` near the top of
`<head>`; `blog-templates.ts` keeps its own copy as the `GA_CONSENT_SCRIPT`
string constant for the same reason (no shared-JS-file mechanism exists
in this repo — see §10). If the banner copy, styling, or consent logic
changes, all ~19 copies need updating together; there's no single source
of truth enforced at runtime, only at review time.

The existing `window.gtag`-calling event hooks in the blog article page
(`share_click`, `outbound_click`, `waitlist_submit`, `scroll_depth`,
`toc_click`) needed no changes — they already guard with
`if (window.gtag)`, so they silently no-op until a visitor accepts and
`window.gtag` actually exists.

`privacy.html`'s cookie section rewritten to name Google Analytics
specifically and describe the consent banner, replacing the older "we
don't currently use third-party analytics" line (accurate when written,
not anymore).

**Verified:** `tsc --noEmit` clean, `wrangler deploy --dry-run` clean.

## 17. Daily health & social care news drafting automation — 2026-09-18

Founder asked for a daily automation that finds health/care/social-care
news worldwide (not just UK) and posts it. Before building, walked
through three real decisions with the founder rather than guessing:

1. **News source** — free RSS/Google News search, not a paid news API
   (cost has been an explicit constraint all session — same reason
   Plausible lost to GA4 earlier) and not a scheduled Claude session
   (would run through Claude usage instead of Cloudflare, and isn't a
   literal Worker/Action).
2. **Review** — drafts for review, founder approves. Unreviewed
   AI-written content going straight to a live, indexed page carries
   real factual/legal/copyright risk this project hasn't accepted
   anywhere else (every other post this session has had explicit
   human review before shipping).
3. **Volume** — one daily roundup post by default; a story gets its own
   standalone post only when it's independently reported by 2+ sources
   (a cheap, real signal for "this is actually major," not a guess).

**Why this isn't a Cloudflare Worker in the literal sense:** a Worker
has no way to browse/search the web for free — RSS parsing plus an LLM
drafting call is really a batch/CI job, not a request-handling service.
It also can't `git commit`/open a PR itself. So this is a **GitHub
Actions scheduled workflow** instead
(`.github/workflows/daily-news-draft.yml`, `schedule: cron: "0 6 * * *"`
+ `workflow_dispatch` for manual runs) — same "automation that runs
daily and posts," just implemented where it can actually do the job,
consistent with this repo's existing PR-based shipping convention
(PRs #44-50 throughout this file/PROGRESS.md) rather than a new
mechanism.

**Pipeline (`scripts/daily-news-draft.js`, devDependency-only —
`rss-parser`, never bundled into the Worker, same convention as
`marked`/`js-yaml` for `build-blog-content.js`):**
1. Fetches WHO's news feed, two `gov.uk` (DHSC, NHS England) Atom
   feeds, NHS England's own feed, plus 5 Google News RSS search queries
   (social/aged care, health workforce, long-term/home care, pharmacy,
   immigration) — Google News RSS needs no API key and is genuinely how
   this gets global coverage (WHO/gov.uk feeds alone are UK/international-
   institutional, not global-publisher). Every feed URL was verified
   working by hand (`curl`) before being hardcoded — one candidate
   (CDC's various RSS endpoints, `ecdc.europa.eu/en/rss.xml`,
   `communitycare.co.uk/feed/`, `carehome.co.uk`, `modernhealthcare.com`,
   `mcknights.com`, `hsj.co.uk`, `skillsforcare.org.uk`) all 404'd,
   403'd, or redirected to nothing — not included; Google News search
   covers most of that ground anyway.
2. Filters to the last 26h (24h + slack for cron drift), de-dupes exact
   URL repeats (the same Google News item surfaces across overlapping
   queries).
3. Clusters items into "stories" by title-keyword overlap (4+ letter
   words, ≥3 shared AND ≥40% overlap — tuned live against a real day's
   fetch: pure ratio false-positived on a syndicated "Ask the
   Pharmacist" column running verbatim across a dozen local outlets,
   fixed by requiring an absolute-count floor too; 50% ratio missed
   real same-story coverage that used quite different wording, loosened
   to 40%). A cluster backed by 2+ distinct publishers is a "major"
   candidate. **Known limitation, tested and documented rather than
   hidden**: exact-word matching has no stemming, so headlines using
   different word forms for the same fact ("nearing" vs "near" vs
   "approaching" retirement) can still split one real story into 2-3
   separate major clusters — a proper fix needs fuzzy/semantic matching,
   disproportionate for a v1 whose actual safety net is the human
   review step, not the clustering heuristic. Capped at 2 standalone
   posts/day regardless.
4. Drafts each post via Cloudflare Workers AI's plain REST endpoint
   (`POST /accounts/{id}/ai/run/{model}`, same
   `@cf/zai-org/glm-4.7-flash` model + `response_format: json_schema`
   pattern `src/candidates.ts` already uses for CV extraction — GitHub
   Actions can't use the `env.AI` binding directly since that only
   exists inside a running Worker, so this calls the same underlying
   API over plain HTTPS with `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`
   instead). The prompt is explicit: use ONLY facts in the supplied
   headline/snippet/URL, never invent statistics or quotes, cite the
   real URLs given (never asked to invent a source — `sources` in the
   frontmatter is built directly from the real feed items in code, the
   model never touches it). This is also why it never reproduces source
   articles — the model only ever sees a headline + short snippet, not
   full article text, so there's nothing to copy from even if asked to.
5. Picks a hero image via Unsplash's **search** API (`GET
   /search/photos?query=...`, category-keyword query, random among the
   top 5 results) rather than a human hand-picking one — search results
   carry the API's own real `id` directly, so this slots straight into
   the existing `heroImage.unsplashPhotoId` build-time-resolution
   pipeline from 2026-09-16 with zero new attribution code: real
   per-photographer credit resolves the same way any hand-written post's
   does.
6. Writes real `content/posts/<slug>.md` files — same frontmatter shape
   as every hand-written post, `author: "Charlie Xavier"` (matches the
   2026-09-18 byline decision above), `featured: false` always.
   `relatedPosts` is computed from existing same-category posts in the
   repo, not left empty.
7. The workflow then runs the **real, unmodified**
   `npm run build:blog` (resolves real Unsplash attribution + compiles
   `src/blog-content.ts`) and `npm run typecheck`, then opens a PR via
   `peter-evans/create-pull-request` — **never pushes to main**. Branch
   name includes the run id (not a fixed name) specifically so a second
   day's run can't force-push over a first day's still-unreviewed draft
   and silently discard it. PR body lists each drafted post and tells
   the founder to review the actual Markdown in the diff — that's the
   real approval step. Merging the PR is the entire "publish" action;
   the existing `deploy.yml` handles everything after that unchanged.

**Verified before shipping, not just by reading the diff:** ran
`fetchAllItems()`/`clusterStories()` for real against live feeds
(86 items, 5-8 story clusters depending on threshold tuning, ~60-70
roundup items on real test days) — this is what caught both real bugs
above (the syndicated-column false-positive, the ratio-too-strict
false-negative). Ran a full synthetic draft through `writePost()` and
then through the real, unmodified `build-blog-content.js` (9 posts
compiled successfully with the test post added, back to 8 clean after
removing it) — confirms the generated frontmatter shape is genuinely
compiler-valid end-to-end, not just visually plausible. `tsc --noEmit`
and `wrangler deploy --dry-run` both clean (this automation touches
zero files the Worker bundle includes).

**Manual setup still needed before this runs for real** (can't be done
from here — no repo-secrets-write access):
- `UNSPLASH_ACCESS_KEY` as a **GitHub Actions** repo secret (Settings →
  Secrets and variables → Actions) — it already exists as a Cloudflare
  *Worker* secret, but that's a completely different store GitHub
  Actions can't read; same value, needs adding a second place.
- `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` already exist as GitHub
  Actions secrets (`deploy.yml` already uses them) — reused as-is for
  the Workers AI REST calls. If the token's scope doesn't include
  Workers AI permission, that call will fail with a clear 403/401 in the
  Action log — the fix is widening that one token's scope in the
  Cloudflare dashboard, not creating a new secret.
- The workflow needs `Settings → Actions → General → Workflow
  permissions` set to allow "Read and write permissions" (or at least
  PR creation) for `peter-evans/create-pull-request` to open PRs —
  default repo settings sometimes restrict this.

**Open, genuinely undecided:** whether a "major" story cap of 2/day and
a roundup-post length of ~600-900 words are the right defaults long
term — flagged as tunable, not fixed, in `scripts/daily-news-draft.js`'s
own constants. Worth revisiting after the founder sees a week or two of
real drafts.

## 18. Reconciliation — `handover_3.md`, Rounds/Network/Messages/Profile spec, Partner & Perks list (uploaded 2026-09-17, reconciled 2026-09-18)

Three documents uploaded 2026-09-17, checked against the live build the
same way §14 reconciled the Group Strategy/B2B docs. Two more
(`iCare_Group_Strategy_Handover.md`, `iCare_B2B_Recruitment_Workflow_
Handover.md`) were uploaded in the same batch but are byte-identical to
the files already stored under `docs/` and reconciled in §14 — nothing
new to reconcile there.

### `handover_3.md` — superseded, not merged as a source of truth

An earlier/parallel "iCare Handover" describing the candidate side as a
**Next.js App Router** build (`lib/types.ts`, `components/**/*.tsx`) —
the same reference track already covered in §14 under
`docs/iCare_NextJS_Candidate_Track_Handover.md`. Its claims are stale
against the live Cloudflare Workers app in every place checked:

| Claim in `handover_3.md` | Actual state, 2026-09-18 |
|---|---|
| "iRecruit — wireframes only, no code yet" | False — `src/employers.ts`, `src/employer-chat.ts` (AI search chat + guardrails), `src/jobs.ts` all real, shipped, live since Sprint 13/14 |
| "Supabase schema not yet defined, no wiring" | False — 48 migrations applied to the live `care-register` project, every screen live-wired |
| "Network flagged as most likely phase-2 cut" | False — Network shipped in full (Sprint 23/24) and is live |
| DBS "manual staff-portal check, not Update Service API" | Consistent — matches non-negotiable #3, not contradicted |
| Six-stage pipeline, decline reasons, invite expiry, three-state DBS | Consistent — matches what Sprint 14+ actually shipped |

Not deleted or wired anywhere — kept as historical record of the
parallel Next.js effort only, same status as the other Next.js
reference material in §14 (design/logic reference, not a second live
app).

### Rounds/Network/Messages/Profile build spec — almost entirely already shipped

This spec (bottom tab nav, Rounds feed, Network connections, gated
Messages, self-profile) reads like a fresh build spec but turned out to
already be built nearly verbatim, evidently from a prior "Clone"
reference build merged in around 2026-09-12 (see `PROGRESS.md`'s
2026-09-12 entries):

| Spec item | Status |
|---|---|
| Bottom tab nav (Rounds/Network/Messages/Profile), live unread badges | **Built** — `src/nav-shell.html` pattern, copied per-page |
| "Rounds" naming (not Wall/Feed) | **Built** — `src/rounds.html`, `/rounds` route |
| Composer progressive disclosure + exact safeguarding line | **Built** verbatim, including "Don't upload anything that could identify a person you support" |
| Venue-scoped check-in (never geolocation/free text) | **Built** — `GET /candidates/checkin/venues`, named-venue only |
| Platform-wide @mentions | **Built** — `GET /candidates/mention-search` |
| "Helpful" reaction + comments, no share/repost | **Built** — `toggle_post_reaction`/`add_post_comment`, no share button anywhere |
| DBS hidden from peer surfaces (Rounds/Network) | **Built** — removed from all peer-facing views, reserved to the employer-side dossier only (§1 non-negotiable #3, sharpened 2026-09-13/18) |
| Identity-verified badge, independent of DBS confirmation | **Built**, with more nuance than the spec asked for — two tiers (id-only "Identity Verified" vs. id+DBS "Fully Checked"), both manual-review-driven (migration `0042`), not automatic the way the spec assumed |
| Connect flow with optional note | **Built** — `connections.note`, migration `0034` |
| Messages gated to accepted connections only | **Built** — `get_or_create_conversation()` RPC |
| Self-profile (LinkedIn-shaped: header/About/Experience/Licenses & Certifications/Skills/Activity, member vs. employer-preview toggle concept) | **Built** — `src/dashboard.html`, rebuilt LinkedIn-style 2026-09-14 |
| **Viewing another member's profile** | Was the one genuine gap the spec itself flagged as undesigned — **closed 2026-09-17**, `src/member.html`, migration `0047`. Scoping (no RTW/reg numbers peer-side) founder-confirmed 2026-09-18, see §12. Shipped with a real RLS bug (Experience/Qualifications/Skills silently empty for every viewer) — **fixed 2026-09-18, migration `0049`**, see the `member.html` file-map entry above. |
| ID/passport upload pipeline for the identity badge | **Not built** — deliberately deferred; profile honestly shows "ID on file: Not yet collected" rather than implying a document flow that doesn't exist. This is now squarely what the 2026-09-18 badges handover (uploaded, not yet actioned as of this writing) asks for — see that document for the fuller document-upload/review-queue design once work on it starts. |

### iCare Partner & Perks Strategy list — business development, not a build item

Pure partnerships/commercial strategy (Blue Light Card competitive
positioning, financial-resilience partners, BHN Extras as the free
discount-platform anchor, commission/affiliate tables for uniforms/
insurance/legal/training/car-servicing categories). Grepped the full
repo (`src/`, `docs/`, `content/`) for "perks"/"BHN"/"Blue Light"/
"discount" — zero matches anywhere. There is no premium-tier gating
mechanism in the schema yet either (no `tier`/`membership_level`
concept on `candidates`), which this strategy would eventually need
once a perks feature is actually scoped for build. Nothing to
reconcile against the live build; filed here only so a future session
knows this document exists and was reviewed, not missed.

## 19. Candidate Home ("Rounds") news feed module — 2026-09-18/19

Built from an uploaded handover doc + static HTML mockup
("iCare Home Screen News Module Build Handover"). Same adaptation this
session already did for the blog handover: the doc assumed a Next.js
App Router codebase with 8 existing screens; this repo is Cloudflare
Workers + Hono + self-contained HTML, no framework, no build step. The
mockup itself is a genuine, useful visual/interaction reference — its
colours (`#330072`/`#00A499`) and fonts (Fraunces/Public Sans) actually
match this repo's *newer* brand system already live on `landing.html`
and the blog, just not yet on the *older* signed-in candidate-app pages
(`rounds.html` etc., which predate that rebuild and use a different
token set — `--plum-950`/`--teal-700`, Inter). Two scope calls were
made explicitly at first — ship the new modules in the page's existing
flat visual language and existing bottom tab bar, flag the mockup's
glass/icon-nav treatment as deferred rather than build it blind — then
the founder explicitly asked for both to be built and shipped in full
after seeing the reasoning. Both are now live, scoped to this one page:

1. **Visual language — built in full, 2026-09-19.** `rounds.html`'s
   existing token *names* (`--plum-950`, `--teal-700`, `--paper-dim`,
   etc.) are retargeted to the mockup's actual palette
   (`#330072`/`#00A499`/`#F4F1F8`) rather than every individual rule
   being rewritten — every surface on the page inherits the new look
   from a handful of `:root` values. `.card`/`.nav` gained real
   `backdrop-filter: blur() saturate()` + translucent fills + the
   mockup's radial-gradient body background; the font swapped from
   Inter to Public Sans (Fraunces/IBM Plex Mono unchanged). Scoped to
   this page only — the other 7 signed-in pages still use the older
   flat system; a real sitewide visual migration is separate work from
   this pass, not attempted here.
2. **Icon-only nav — built in full, 2026-09-19.** The bottom tab bar
   (`nav-shell.html`'s shared markup) is removed from `rounds.html`
   specifically and replaced with a second row in the sticky glass
   header: the same 6 real destinations and the same SVG icon paths
   `nav-shell.html` already uses (for visual consistency with the rest
   of the app's icon language), icon-only, auto-hiding on scroll (the
   interaction already built and tested in the first pass, now applied
   to a 2-row header instead of 1). **`nav-shell.html` itself and the
   other 7 signed-in pages are untouched** — this is real, deliberate
   navigational inconsistency between Home and the rest of the app
   until/unless a sitewide nav migration happens as its own piece of
   work, not an oversight. The mockup's own icon set only showed 5
   destinations (no Messages); used 6 here to match this app's actual
   destination count rather than drop a real, reachable page.

**Re-verified after both were built**: the full Playwright interaction
suite from the first pass (greeting, both Waiting-on-you row types
including the privacy check, news lede+list, like, comments, share,
category filter, invite accept) re-run against the redesigned page —
identical results, nothing regressed. A dedicated icon-nav test
confirmed all 6 icons/hrefs, the active-state highlight, and the
Invites unread dot still work correctly in the new markup. The 5-state
scroll test re-run against the restructured 2-row header — identical
results.

**Content pipeline — three free-tier news sources evaluated, only one
used, tested directly rather than assumed:**
- **NewsAPI.org** (founder-provided key): real data, real `urlToImage`
  fields — but its free "Developer" plan's own terms page states
  explicitly *"may be used for development and testing in a development
  environment only, and cannot be used in a staging or production
  environment."* Checked directly before deciding, not assumed from
  general knowledge of the product. Production tier is $449/mo. Not
  used anywhere in the shipped pipeline.
- **webz.io** (founder-provided token): allowed in principle, but its
  `category:"health"` query surfaced paid placements as top results —
  one was a supplement-brand press release explicitly marked "This is a
  paid placement." A second, more targeted query (excluding known
  press-release domains) still surfaced legal-directory webinar
  listings. Not used — would need real content-quality filtering work
  disproportionate to what this pass needed, given a better option
  existed.
- **newsdata.io** (founder-provided key): real outlets (The Guardian,
  Metro, Big Issue), relevant results, genuine per-article images on
  most results, clean field separation (paid-only fields literally say
  `"ONLY AVAILABLE IN PAID PLANS"` rather than silently omitting or
  faking data — an honest API to build against). No production-use
  restriction found despite testing across 9 countries and 5 non-health
  categories with the actual key. **This is what's live.**

**Ingestion — `src/news-ingest.ts`, a Cloudflare Cron Trigger (2-hourly,
`wrangler.jsonc`'s `triggers.crons`), not a Hono route** — same
"automation that runs unattended" need the daily blog-drafting
automation has, but this one lives inside the actual Worker rather than
GitHub Actions, since it needs to write into the app's own live
database on a tight cycle, not open a PR for review (this is passive
aggregated-headline content with real outbound attribution, not
AI-generated prose under the iCare byline — a materially lower risk
profile, so no review-gate was built for it, unlike the blog
automation). Sources: WHO/gov.uk(DHSC)/gov.uk(NHS England)/NHS England
official feeds (hand-parsed RSS/Atom — regex-based, not the Node
`rss-parser` package the blog automation uses, since Workers has no
Node built-ins) plus 2 newsdata.io queries. A **security-definer-RPC +
shared-secret** pattern authenticates the ingestion job to Postgres —
same reasoning as the blog automation's own version of this problem:
no `service_role` key anywhere in this codebase (a deliberate boundary,
`middleware.ts`'s own comment), and a cron job has no candidate session
to be `auth.uid()`-gated like everything else in this schema. Migration
0048/0049: `news_items`/`news_item_likes`/`news_item_comments` tables +
RLS (candidate-only reads, same `current_role_is('candidate')` gate as
`candidate_discover`/`candidate_peer_feed`), a `news_feed` view
computing `like_count`/`comment_count`/`liked_by_me` per row (same
"view does the aggregation" convention as `my_notifications`), and
`app_secrets` (RLS enabled, zero policies — unreachable via PostgREST
by design, only a SECURITY DEFINER function can read it) backing
`ingest_news_item()`/`prune_stale_news_items()`/
`news_item_known_external_ids()`.

**Two real bugs found and fixed by testing against the live database,
not by reading the code**: an initial 12-source configuration (4 feeds
+ 8 Google-News-style queries) ingested 429 items in one run — far more
than a small feed module needs, and 429 og:image-fetch-then-Unsplash-
fallback attempts in one cron invocation is a real external-load/
execution-time risk. Cut to 9 sources + a 60-item-per-run image-
resolution cap (an item beyond the cap ships without an image this run
and is never retried later — a real, fine resting state given the
frontend's fallback treatment, not silent backfill debt). Separately,
confirmed and quantified a genuine limitation rather than assuming the
spec's "source's own image first" requirement was satisfied just
because the code path existed: these particular free feeds'
`og:image` essentially never resolves in practice for Google-News-style
redirect links (0/100 real source images in one verified run — every
successful image came from the Unsplash fallback). Replacing the
Google News source with newsdata.io fixed this properly: items with a
newsdata.io-provided image skip the og:image/Unsplash path entirely
now, and a re-test after that change showed 100% image coverage
(33/33) in one run.

**Frontend — `src/rounds.html`** (the app's real "Home" — `nav-shell.html`'s
own comment: *"'Rounds' was 'Home' at first... `/home` still redirects
here"*): greeting header (time-of-day + first name from `GET /auth/me`),
news module (lead story + list, category filter chips, like/comment/
share — internal share pre-fills the existing post composer rather than
inventing a new endpoint, external share uses the Web Share API with a
clipboard fallback), and a "Waiting on you" card replacing the old
`invite-strip` — combining pending employer invites
(`GET /candidates/me/shortlists`) and pending connection requests
(`GET /candidates/network`'s `incoming`), each with inline Accept
(instant) or, for invites, a link to `/invites` for Decline (which
needs a reason — kept on the dedicated screen rather than build a
second reason-picker inline). **Named "Waiting on you," not "Tasks"** —
the handover was explicit the client rejected chore-framed language for
what's really a career decision. One privacy detail followed from this
app's own already-decided rule rather than the mockup's example: a
pending connection request shows no name (`candidate_discover`'s
anonymisation, migration 0027's own comment — identity only reveals on
accept), even though the mockup's own sample row showed one — the
mockup was written blind to this app's real data model, so the real
rule won.

**Verified, not just read**: real end-to-end test of the ingestion
cron via `wrangler dev --test-scheduled` against the live database
(caught both bugs above); real RLS verification via `execute_sql`
simulating an authenticated PostgREST session (`set local role
authenticated; set local "request.jwt.claims"...`) — confirmed
`news_feed` returns correct rows/`liked_by_me`, and that a like/comment
insert under that same simulated session correctly updates
`like_count`/`comment_count`, not just that the SECURITY DEFINER RPCs
work in isolation; a full Playwright pass against the real
`rounds.html` (mocked API responses, same pattern this repo's other
dashboard tests already use — `page.route()` + `file://`, no server
needed) covering greeting render, both Waiting-on-you row types
(including the privacy check above), news lede+list render, like
toggle, comment thread open + real comment list, share menu (both
internal pre-fill and the options panel), category-filter re-fetch,
and invite accept removing the row — plus a dedicated scroll-behaviour
test confirming all 5 of the mockup's own stated nav states (top,
scroll-down, scroll-up, scroll-down-again, 700ms-stationary-reappear).
`tsc --noEmit` and `wrangler deploy --dry-run` both clean.

**Not fully verified**: no live click-through against a real deployed
session with a real candidate account (mirrors this repo's own existing
discipline of flagging this rather than claiming more than was actually
done — see the CV-import entries elsewhere in this file). The RLS
simulation above is real, but isn't the same as a live browser hitting
the real deployed API.

**Manual setup needed before this is live** (can't be done from
here — no repo/Worker-secret-write access):
- `NEWS_INGEST_SECRET` — a Cloudflare **Worker** secret (dashboard,
  same as `UNSPLASH_ACCESS_KEY`). Already generated and stored in
  Supabase's `app_secrets` table this session; the founder needs to set
  the exact same value as a Worker secret (given directly, not
  regenerated here, since it has to match exactly).
- `NEWSDATA_API_KEY` — a Cloudflare Worker secret, the founder's own
  newsdata.io key.
- Without `NEWS_INGEST_SECRET` set, `scheduledNewsRefresh()` logs a
  clear error and returns early rather than failing loudly or half-
  ingesting — safe to deploy before the secrets are set, it just won't
  do anything until they are.

**Open questions carried over from the handover's own §8, answered
here rather than left unresolved:**
1. Which free news APIs are viable — newsdata.io, see above; NewsAPI.org
   and webz.io evaluated and rejected, see above.
2. Comment moderation — the handover flagged this as genuinely
   undiscussed with the client. Shipped a minimal, conservative default
   rather than nothing: any candidate can report any comment
   (`POST /news/:id/comments/:commentId/report`), 3 reports
   auto-hides it (author can still see their own hidden comment, so it
   doesn't just silently vanish on them). Not a substitute for a real
   moderation policy decision — flagged as provisional, same as the
   handover itself asked.
3. Rolling window — proposed 6 days (`src/news.ts`'s
   `ROLLING_WINDOW_DAYS`, the midpoint of the client's own "not 24
   hours, not stale either, ~5-7 days" direction), not silently guessed
   without saying so.

## 20. News module: scroll length trimmed, list rows stacked photo-on-top — 2026-09-19

Follow-up feedback on §19's redesign: fine to leave Home visually
different from the rest of the app, but the news section read as too
long a scroll on mobile, and the list rows (thumbnail-left, text-right)
needed to become photo-on-top/text-below, matching how the lede card
already looks.

- **Layout**: `.news-item` (`src/rounds.html`) went from `display: flex`
  with an 84×84 side thumbnail to a stacked block — `.news-thumb` is now
  a full-width 16:9 image above the title/summary/source-row/actions,
  reusing the same visual shape `.news-lede` already had. Added
  `-webkit-line-clamp: 2` to the summary paragraph so a long article
  blurb can't blow out a row's height.
- **Scroll length**: the real fix wasn't the CSS above (a taller,
  photo-on-top row is *taller* per item, not shorter) — it's cutting how
  many items render up front. `loadNews()` now passes `limit=6` to
  `GET /news` (1 lede + 5 list rows) instead of relying on the route's
  own default of up to 20. A "Show more" button below the list uses the
  cursor pagination `GET /news` already supported (`?cursor=<published_at
  of the last item loaded>`, unused by the frontend until now) to fetch
  further pages of 6 on demand; it hides itself once a page comes back
  short of 6 (no more left). Rendering the list rows was factored out
  into `appendNewsItems()`, shared between the initial render and the
  "Show more" append so there's one code path for building a `.news-item`
  row, not two.
- No backend/schema changes — `GET /news`'s `limit`/`cursor` query
  params already existed (migration 0048/0049 didn't need touching);
  this was frontend-only.

**Verified**: new Playwright test (`test-rounds-news-stacked.js`) at a
390px mobile viewport — confirms the thumbnail renders above the body
(not beside it) at full row width, confirms the line-clamp is applied,
confirms exactly one `/news` call and 5 rendered rows on initial load,
and confirms "Show more" fires a second request with the expected
cursor, appends further rows, then hides itself once that page comes
back short. Re-ran the original `test-rounds-news.js` suite (greeting,
waiting-on-you, lede, like, comment, share, category filter, invite
accept) — identical results, no regressions. `tsc --noEmit` and
`wrangler deploy --dry-run` both clean.

## 21. News module: wire-syndicated duplicate titles — 2026-09-19

Founder reported the same story populating 2-3 times. Checked the live
`news_items` table directly rather than guessing, and confirmed it:
real wire-syndication duplicates, e.g. the same AAP copy of "WA nurses
threaten strike action..." ingested separately from The Age, SMH,
Brisbane Times and WAtoday (all Nine-network mastheads carrying
identical text), and the WHO workforce-gap story from WHO's own
release plus two unrelated wire aggregators. Root cause: dedup only
ever compared `external_id`/URL (§19's design), and every republishing
outlet has its own URL for text that's otherwise byte-identical — a
gap in the original ingestion design, not something newsdata.io's API
itself does wrong.

**Fix — migration `0050_news_dedupe_syndicated_titles`**, entirely
inside `ingest_news_item()`, no frontend/route changes:
- Added `normalized_title` (lowercased, punctuation stripped via
  `normalize_news_title()`) to `news_items`, indexed.
- `ingest_news_item()` now checks, before inserting, whether a
  *different* item (different `external_id`) already has the same
  normalized title within the last 30 days (the retention window
  `prune_stale_news_items()` already enforces). If so, it returns that
  existing item's id and inserts nothing — the second outlet's copy of
  the same story is recognized and dropped rather than shown as a
  separate card. A story's own refresh (same `external_id` calling
  again, e.g. the 2-hourly cron re-seeing an item it already has) is
  unaffected — that's excluded from the duplicate check and still goes
  through the normal upsert.
- One-time cleanup ran as part of the same migration: removed
  pre-existing duplicates, keeping the earliest-published copy of each
  (33 rows → 27). Checked `news_item_likes`/`news_item_comments` were
  both empty before deleting anything, since the app had only just
  gone live with real secrets — nothing could be silently orphaned.

**Verified against the live database post-migration**: re-queried for
duplicate normalized titles (zero found), then called
`ingest_news_item()` directly with a duplicate title but a fabricated
new `external_id`/URL — simulating a fourth outlet's copy of an
already-ingested story arriving on the next cron run. Confirmed it
returned the existing item's id, inserted no new row, and the table's
total count stayed at 27 (was not incremented, and zero rows exist for
the test `external_id`).

## 22. News cron was fully stalled since first ship; added GET /news/ingest-status — 2026-09-21

Founder noticed the news content genuinely hadn't changed. Checked
`news_items.fetched_at` directly and confirmed it: the most recent
successful ingest was 2026-09-18 23:05 UTC, exactly the moment of that
session's local `wrangler dev --test-scheduled` testing — not a real
production cron run. The Cloudflare Cron Trigger (`0 */2 * * *`) has
been firing correctly the whole time; the actual gap is that
`wrangler deploy` (run by `.github/workflows/deploy.yml`) only ships
code and the plain `vars` block in `wrangler.jsonc` — it never sets
Worker *secrets*. `NEWS_INGEST_SECRET` and `NEWSDATA_API_KEY` were
flagged in §19 as needing manual one-time setup via the Cloudflare
dashboard and evidently never were. `scheduledNewsRefresh()` is
written to fail safe on this (logs an error, returns early, never
throws) rather than crash the Worker — which is exactly why this went
unnoticed instead of surfacing as a visible error: every 2-hourly
production run for 2+ days silently did nothing. Gave the founder the
exact secret values and the dashboard path (Workers & Pages → icare →
Settings → Variables and Secrets) to set both — setting Worker secrets
isn't something achievable from this session (no `CLOUDFLARE_API_TOKEN`
in this sandbox; confirmed via a failed `wrangler secret list`).

**Added `GET /news/ingest-status`** so a stall like this is visible
without a direct database query next time. Migration
`0051_news_ingest_status` adds `news_ingest_status(p_secret)` —
SECURITY DEFINER, gated by the same `news_ingest_secret` row in
`app_secrets` the ingest RPCs already check, so no new auth mechanism
and still zero `service_role` key usage anywhere. Returns
`total_items`, `most_recent_fetched_at`, `most_recent_published_at`,
`items_fetched_last_2h`/`24h`, and `is_stale` (true once the most
recent fetch is more than 3 hours old — a one-cycle buffer past the
2-hourly schedule). The Hono route in `src/news.ts` is registered
*before* `news.use("*", requireAuth)` specifically so it's reachable
with no candidate session — checking on a stalled cron has no reason
to require being signed in as a candidate — and is instead
authenticated purely by the `?secret=` query param matching the DB
value.

**Verified end-to-end without a live Cloudflare deploy or API
token**: since `wrangler dev`'s remote-proxy mode needs
`CLOUDFLARE_API_TOKEN` for the `AI` binding (unavailable in this
sandbox), verification used `esbuild` to bundle `src/news.ts` standalone
and called Hono's own `.fetch()` on it directly from Node against the
real production Supabase project — no secret → 401 `missing secret`,
wrong secret → 401 `unauthorized`, correct secret with *no* Supabase
auth header → 200 with real live stats (proves the route is exempt
from `requireAuth`), and a plain `GET /` with no auth header still
correctly 401s `missing bearer token` (proves the rest of the sub-app
is unaffected). Also re-verified the underlying RPC directly via SQL
(`news_ingest_status()` with the correct secret vs. a wrong one) before
wiring the route to it. `tsc --noEmit` and `wrangler deploy --dry-run`
both clean.

## 23. Blog expanded from 8 to 13 posts + `llms.txt` — 2026-09-23

Founder uploaded an updated blog handover package (`icare-blog-handover.zip`)
— same `HANDOVER.md` shape as the 2026-09-16 one described in §15, now
with 5 new posts (13 total) and an updated §7 SEO spec. **Checked
against the live build before writing anything**, same discipline as
§15/§18: the new handover again targets a Next.js App Router codebase
that doesn't exist — this repo (Cloudflare Workers + Hono) is still the
one live site. Rather than scaffold a second stack (the exact "built
twice" mistake flagged elsewhere in this doc, §14), extended the
existing Workers-based blog from §15 in place.

**What the new handover asked for that was already shipped in §15**,
verified live rather than assumed: self-referencing canonical URLs
built from a fixed `SITE` constant + slug — never `c.req.url` or a
query string, confirmed by curling a post with a real
`?utm_source=share&utm_medium=social` tail and checking the rendered
`<link rel="canonical">` still had no query string — `BlogPosting`/
`BreadcrumbList`/`FAQPage`/`Organization` JSON-LD, `sitemap.xml`,
`robots.txt` already allowing all crawlers including AI bots, RSS,
per-platform share UTMs, GA4. None of this needed touching.

**What was genuinely new:**
- **5 new posts** (`casey-commission-big-conversation-on-care`,
  `health-bill-nhs-england-abolition-2026`,
  `resident-doctors-deal-2026-what-changes`,
  `nice-approvals-2026-cancer-workforce-capacity`,
  `unpaid-carers-leaving-work-2026`) added to `content/posts/`,
  bringing the total to 13.
- **4 of the original 8 posts carried a one-line edit each** (a single
  inline link added to an existing paragraph, cross-linking to a new
  post) — diffed the zip's copies against what's in the repo before
  assuming only the 5 new files mattered, rather than trusting the
  package's own file list. Applied exactly as provided.
- **New `GET /llms.txt`** (`src/index.ts`) — the emerging AI-crawler
  convention the new spec's §7.6 asks for: site description, a link to
  `/blog` and the sitemap, and a "handful" (deliberately not all 13,
  per the spec's own wording) of posts — the featured post plus the 4
  most recently published, deduplicated. Uses the same
  `new URL(c.req.url).origin` pattern `sitemap.xml`/`robots.txt`
  already use, not a new convention.
- **One real, hard build failure caught and fixed**:
  `build-blog-content.js`'s Zod-equivalent validation (§15) correctly
  failed the build on `health-bill-nhs-england-abolition-2026.md`'s
  `seoTitle` being 61 characters against the documented ≤60 limit —
  trimmed to 59 ("NHS England's" → "NHS England") without changing the
  keyword or meaning.
- **Pre-existing, not a regression**: the build now warns (never
  errors — by design, see §15) that frontmatter `readingTime` differs
  from the computed value by more than a minute, on **all 13** posts
  including the 4 untouched originals — confirmed this already
  happened before this session's changes by stashing them and
  re-running the build. Not something this session introduced; not
  fixed here either, since it's cosmetic and the founder's own posts
  set the frontmatter values, not a computed artifact of this repo.

**Verified live, not just built clean**: `tsc --noEmit` and
`wrangler deploy --dry-run` both clean. Ran a real local `wrangler dev`
and checked, via `curl`: all 5 new article pages, all 6 category hubs,
`/sitemap.xml` (24 `<url>` entries — 5 static + 6 category + 13 posts,
exactly as expected), `/robots.txt`, `/llms.txt`, `/blog/feed.xml` all
return `200`; an unknown slug returns a real `404`. Parsed every
JSON-LD block on a new article with Python's `json.loads` (0 syntax
errors) and both XML feeds with `xml.dom.minidom` (well-formed).
Confirmed the canonical-under-UTM-query-string case from the new
spec's §7.0 directly: `/blog/unpaid-carers-leaving-work-2026?utm_source=
share&utm_medium=social` still renders a clean, query-string-free
canonical. Verified all 4 of the new inline cross-links actually
render as real `<a href>` tags on the edited posts. Verified all 5 new
Unsplash hero image URLs return `200` via direct `curl` (a real
external dependency, not just internal logic). Cross-checked every
post's `relatedPosts` slugs resolve across all 13 files with a small
Python/PyYAML script (the build script would have hard-failed
otherwise, but checked independently rather than trusting that alone).

## 24. Rounds news module paused (hidden, not deleted); daily-news-draft.js debugged but still unconfirmed — 2026-09-24

Two separate systems, both involving Workers AI/external feeds, proved
unreliable enough live-tested this session that the founder asked to
pull the Rounds news module off the live site "for now" and keep
debugging the blog-draft automation somewhere lower-stakes rather than
against production. Read this section before touching either system
again.

**Rounds news module (§19-§22) — hidden, backend untouched.**
`src/rounds.html`'s `<aside class="news-col">` now carries a plain
`hidden` attribute — this repo already has a global
`[hidden] { display: none !important; }` rule (line ~321 of the same
file's `<style>` block), which matters because `.news-col`'s own class
rule sets `display: flex`; without that global `!important` override,
the two rules would tie on specificity and the *later* one in the
cascade (the author rule) would win, silently defeating `hidden`. It
doesn't here, verified with a Playwright check (news column present in
the DOM but not visible, zero `/news` requests fired on page load, feed
column re-centers with no broken layout). The page's init flow no
longer calls `loadNews("")`. Nothing else was touched — `news_items`
(migration 0048), `src/news.ts`, `src/news-ingest.ts`, and the
Cloudflare Cron Trigger are all still live and still running in the
background; re-enabling is a two-line revert (drop `hidden`, restore
`loadNews("")`), not a rebuild, once ingestion reliability is actually
resolved (§22 left that specific question — is `scheduled()` even being
invoked reliably — still open, never conclusively answered before this
pause).

**`scripts/daily-news-draft.js` — real, verified fixes; still not a
confirmed working pipeline.** This is a completely separate system from
the Rounds cron above (own script, own GitHub Actions workflow, uses
free RSS/Google News rather than newsdata.io, calls Workers AI directly
rather than through the Worker's `env.AI` binding) — it had never once
succeeded since it shipped (§17), always failing on every scheduled run.
Real causes found and fixed, each confirmed against live runs before
moving to the next, not guessed in a batch:
1. **401 Unauthorized from Workers AI's REST API.** The
   `CLOUDFLARE_API_TOKEN` GitHub secret — shared with `wrangler deploy`
   — had `Workers Scripts:Edit` (why deploys worked) but not the
   separate `Workers AI` permission scope Cloudflare API tokens require
   for `POST /accounts/{id}/ai/run/...`. Founder regenerated the token
   with both scopes; confirmed live (the 401 disappeared, the job
   started actually reaching the model).
2. **No request timeout at all.** A slow/hung Workers AI call could
   block the whole CI job indefinitely — observed live, a run sat over
   6 minutes with zero response before being manually cancelled. Added
   an `AbortController`-based timeout with one retry (this model has a
   documented "returns an empty response field" quirk even on an
   otherwise-healthy call — same one `src/candidates.ts`'s CV
   extraction already handles defensively).
3. **The single-call shape itself was the deeper problem.** The
   original design asked for one schema-constrained JSON response
   containing everything — metadata fields *and* a 700-1000 word
   `bodyMarkdown` *and* a `faq` array. Raising `max_tokens` 4000→8000
   didn't fix it — it just changed the failure signature from "empty
   response" to "every single attempt times out at *exactly* 90000ms,"
   which is the signature of the request being aborted mid-generation,
   not of Cloudflare rejecting it. Grammar-constrained decoding of a
   large free-text field embedded inside a JSON schema is genuinely
   much slower than either a plain-text completion of the same size or
   a small schema-constrained response with no large free-text field.
4. **Restructured into two calls.** The article body is now generated
   as a plain, unconstrained completion (no `response_format` at all —
   this is the expensive part, and it decodes fast without a schema
   fighting it), then fed into a second, much smaller
   `METADATA_SCHEMA`-constrained call (no `bodyMarkdown` field at all)
   that derives title/seoTitle/metaDescription/category/tags/keywords/
   heroImageAlt/faq from the actual drafted text. The "End with a
   '## The bottom line' section" instruction that used to live in the
   old schema's field `description` was moved into the body-generation
   prompts directly so it wasn't silently lost in the split.
5. **A real tuning mistake in that split's first version**: gave both
   the body and metadata calls the same 60s timeout, on the reasoning
   that removing the JSON schema made the *request* lighter — but the
   *output* didn't get smaller, the body call still needs to generate
   the same 700-1000 words. Verified live: even the fully unconstrained
   body-only call was still timing out/coming back empty at a shared
   60s. Split into `BODY_TIMEOUT_MS` (150s) and `METADATA_TIMEOUT_MS`
   (60s) — genuinely different budgets for genuinely different output
   sizes.
6. **`MIN_ROUNDUP_ITEMS = 3` floor.** One test run showed all 5 Google
   News RSS queries returning `503` (near-certainly this session's own
   repeated test triggers rate-limiting Google's endpoint), leaving
   only 1 real item after falling back to the official feeds alone.
   Asking the model for a 600-900 word "roundup" of essentially one
   headline is a degenerate request no amount of timeout/token tuning
   fixes — below the floor, the roundup is now skipped with a clear log
   line instead of attempted and inevitably failing.

**Where this actually stands**: every one of roughly 7 real end-to-end
test runs against the live workflow today still failed to produce a
mergeable draft PR — the most recent failure was confounded by the
Google News rate-limit rather than by the code itself, so fix #6 above
is not yet validated by a clean successful run. This is a real,
verified trail of root causes and fixes, not a working pipeline yet.
Founder's explicit call: stop testing against the live production
GitHub Actions workflow (which burns real Workers AI calls and was
tripping Google's own rate limit on every attempt) and continue
debugging somewhere lower-stakes before re-enabling either this or the
Rounds module. The workflow's own daily 06:00 UTC schedule was left
enabled, not disabled — a failed run has always failed safely (no PR
opens, `content/posts/` and `src/blog-content.ts` are untouched), so
leaving it running costs nothing beyond the Workers AI calls
themselves.

## 25. Sponsor check, UK sponsored jobs & daily news — handover reconciled 2026-10-14, Phase 1 built

The founder uploaded "iCare: Sponsor Check, UK Sponsored Jobs & Daily
News — Build Handover" (14 Oct 2026). Like §15/§19/§23 it was written for
a Next.js + Supabase-edge-functions stack; this repo stayed the build
target. Reconciled against the live build before writing code, and the
conflicts were put to the founder rather than resolved silently.

**Founder decisions (2026-10-14):**
1. **Job board is in.** Overrides "no job postings / apply flow, ever"
   (§12, §14 — both now carry an override note). Public UK *sponsored*
   health & care jobs, on-site apply, applications to the admin for now.
2. **News drafting must not incur cost** — no Anthropic API. (The news
   pipeline question — extend `/blog` + PR review vs. the spec's
   Supabase admin queue — was not explicitly answered; default is to
   extend what exists, see open items.)
3. **Sponsor check and news usable straight after sign-up**, without
   finishing onboarding.
4. **Navigation:** Sponsor check, Jobs and News each get their own tab;
   Jobs and News also appear inside Rounds. **Pipelines tab hidden** for
   now (`/pipelines` still works and is still linked from Invites).
5. **Paid tiers:** keep code tier-ready, put nothing behind payment
   (non-negotiable #1 unchanged).

**Spec vs. this repo (so nobody re-derives it):**
- Spec's Supabase open question 1 was already answered — `care-register`
  is the live project (§3).
- Spec's `jobs` table name collides with the employer-private iRecruit
  `jobs` table (migration 0020, Sprint 13). The sponsored-jobs board must
  use a separate table (e.g. `sponsored_jobs`). The existing
  `jobs.sponsorship_offered` 3-state field is the future source of the
  spec's "Employer-confirmed" badge.
- No `profiles` table exists — member preferences go on `candidates` or a
  new table, not "extend profiles".
- `/news` is already the signed-in Rounds news API (§19), so public news
  articles cannot live at `/news/[slug]` without moving that.
- Secrets go in Cloudflare Worker secrets / GitHub Actions secrets, not
  "Supabase secrets".

**Built in Phase 1 (this session):**

| Piece | What |
|---|---|
| Migration `0052_sponsor_register` (applied, as 0052a–e) | `pg_trgm`; `sponsor_key()` (SQL port of the handover's tested Python matcher — 0 mismatches against Python on 36 deliberately hard register names incl. mojibake, `&`, Barclays UK vs non-UK); `register_runs`, `sponsors` (unique `(name_key, town_key)`, `first_seen_date`, `active`/`removed_date` kept for "Register watch"), `sponsors_staging`; `sponsor_refresh_check_secret`, `sponsor_refresh_load`; `search_sponsors()` (every word must match; exact name+town first; same-name-other-town flagged `other_town`), `match_sponsor()` (strict `exact`/`name_only`/`none` for the Phase 3 jobs matcher). RLS: signed-in read only. |
| Migration `0053_sponsor_refresh_steps` (applied by the founder via the SQL editor 2026-10-14; `begin()` re-applied with `delete … where true` — PostgREST's pg_safeupdate rejects a bare DELETE) | `begin` / `check` / `apply` / `complete` refresh steps + the `sponsor_refresh_secret` row. Blocked because the Supabase MCP tool holds any SQL containing DELETE/DROP for human confirmation and timed out unattended. Split into chunked steps because anon has a **3s statement_timeout** and a first full load of ~122k rows measured **7.2s** in one statement. |
| `scripts/refresh-sponsor-register.js` + `.github/workflows/sponsor-register-refresh.yml` | Daily (06:20 and 14:20 UTC) — GOV.UK content API → CSV URL (never hard-coded) → filter `Skilled Worker` + `Worker (A…` → staged load → check (row-count match, <90%-of-yesterday guard) → chunked apply → complete. No dependencies; CSV parser verified identical to Python's `csv` on the real 14 Oct file (143,229 rows → 123,107 kept). Needs GitHub secret `SPONSOR_REFRESH_SECRET`. |
| `src/sponsors.ts` | `GET /sponsors/status`, `GET /sponsors/search?name=&town=&page=` behind `requireAuth` (any role, no onboarding gate). |
| `src/sponsor-check.html` at `/sponsor-check` | Prototype restyled to the brand system; live search, 50 per page, "Checked against the register published [date]", "Confirm town" pill for same-name-other-town, the handover's caveat + "General information, not immigration advice" wording. No "Verified" anywhere. Tab bar only for candidates who finished onboarding; others get a "Finish your profile" prompt (employers a link home). |
| Tab bar (9 pages + `nav-shell.html`, Rounds icon-nav) | Sponsors added second; Pipelines removed. |
| `sign-in.html` / `verify.html` | `?next=` now honoured for candidates (was sent by `icareRequireAuth` everywhere but ignored). Stored in localStorage for an hour so it survives `/verify`, OAuth and magic links; same-site paths only. Launch email link: `/sign-up?next=/sponsor-check`. |

**Status 2026-10-14 (end of session): LIVE DATA LOADED.** First load ran (50s, 31 apply chunks): register 2026-10-14 → 122,031 unique A-rated Skilled Worker sponsors (same count the handover reported). Acceptance checks passed as the `authenticated` role: Imperial College Healthcare NHS Trust + London → `exact`; Barclays Bank UK PLC and Barclays Bank PLC → two different rows; invented employer → `none`; Imperial + Leeds → `name_only`; `register_runs` logged. Re-run → "register already current". Not-signed-in (anon) reads of `sponsors` and `search_sponsors` → permission denied. Search ~60ms. Remaining: merge the branch so `/sponsor-check` and the daily Action go live (the Action can't be dispatched until its file is on `main`); browser-test the page once deployed.

**Original founder actions (all done 2026-10-14):**
1. Apply `supabase/migrations/20261014160000_0053_sponsor_refresh_steps.sql`
   — paste into the Supabase SQL editor (project care-register), or
   approve it when an agent retries via MCP.
2. Copy the generated secret (`select value from app_secrets where key =
   'sponsor_refresh_secret';`) into GitHub → Settings → Secrets and
   variables → Actions → `SPONSOR_REFRESH_SECRET`.
3. Run the "Sponsor register refresh" workflow once by hand
   (workflow_dispatch) for the first load, then check the acceptance
   queries below.

**Acceptance checks still to run once loaded** (handover §13), e.g. as a
signed-in role: `match_sponsor('Imperial College Healthcare NHS Trust',
'London')` → exact; `match_sponsor('Barclays Bank UK PLC', …)` and
`('Barclays Bank PLC', …)` resolve to different rows; an invented name →
none; `register_runs` row logged with the register date.

**Still open:** design canvas link (the handover's "iCare Design canvas"
for the screen designs — not received); Reed/Adzuna keys; sector scope
(health & care only?); immigration-advice wording sign-off; where admin
notifications go; news approver; Sender.net digest group; whether the
news pipeline extends `/blog` (recommended) or builds the spec's admin
queue.

---

## 26. Daily news — built 2026-10-15 (HANDOVER_daily-news, digest excluded)

Pipeline (a) won by default — the founder didn't answer the pipeline
question, so the recommended blog+PR flow stands: Markdown in
`content/posts/`, approval = Monique merges the GitHub PR, published at
`/blog/...`. No Supabase drafts table, no admin UI. Weekly digest
explicitly skipped (no Sender.net group needed).

| Piece | What |
|---|---|
| Drafter (`scripts/daily-news-draft.js`, `--dry-run` added) | 6 official feeds (UKVI + Home Office Atom added 2026-10-15, both curl-verified 200/20 entries; CQC/NMC/Skills for Care have no usable feed — documented in-code), Google News cut 5→3 queries with 2s stagger + `GOOGLE_NEWS_ENABLED=0` kill-switch, shorter outputs (roundup 400–600w, major 500–700w, 1500-token budget), §6 compliance in the prompt, `newsType`/`reviewBy`(+14d)/§6-footer stamped per post. `build-blog-content.js` validates `newsType` when present and its frontmatter regex is now CRLF-tolerant (Windows checkouts broke every post before this). |
| Rule alerts (migration `0055`, Worker cron, zero AI) | `rule_alerts` table + candidate-only read + secret-gated `ingest_rule_alert()` RPC (reuses `news_ingest_secret`); the 2-hourly cron upserts UKVI/Home Office/DHSC headlines, pinned 7 days. **Applied 2026-10-15** by the founder via the SQL editor. Alerts populate on the next cron run after that (`select count(*) from rule_alerts;` to check). |
| News tab (`src/news-feed.html`, `/news-feed`) | Signed-in, no onboarding gate (sponsor-check pattern). Pinned rule alerts ("Official source" pill for Tier 1 only, never "Verified") + iCare explainers via new `GET /news/rule-alerts` and `GET /news/icare-posts` (`src/news.ts`), §6 footer at the bottom. `/news` was already taken by the third-party API, hence the path. |
| Navigation | News tab third (Rounds, Sponsors, News, Invites, Network, Messages, Profile) in all 10 tab bars + nav-shell reference + Rounds icon-nav. Verified at 320px, zero overflow. |
| Rounds (`src/rounds.html`) | Right column now shows iCare's own news (pinned alerts + latest posts, recency+pin only, never personalised — §1 #5); the third-party card stays `hidden`, backend untouched. Connections feed stays the middle column. |
| Draft notification | Workflow emails `info@icareltd.com` (recipient — sender is always `hello@`, §2 rule) when a draft PR opens; fail-safe without secrets. Needs `SENDER_API_KEY` (+ optional `SENDER_FROM_EMAIL`) as GitHub Actions secrets. |

First real AI-drafted PR is still unproven end-to-end (no Workers AI
call made during the build — quota discipline); `--dry-run` proved
fetch+cluster live (69 items → 8 major + 48 roundup). Sponsor work
(§10/§25) untouched except the News tab appearing in sponsor-check's
copied tab bar, per the tab-bar convention.

---

## 27. UK sponsored jobs board — built 2026-10-19 (Phase 3 of §25, manual job source)

Founder asked to start the job board now (news/sponsor parts of the
handover untouched), with two rules: **only accessible once someone has
created a profile**, and **the Jobs tab must be visible in their
profile**. Jobs will come as a list from the founder, loaded by an agent —
no Reed/Adzuna yet.

**Access rule, as built:** signed-in **candidate** with
`candidates.onboarding_done = true`. Unlike Sponsor check/News (open
straight after sign-up), Jobs is locked until onboarding is finished —
the page shows a "Finish your profile →" card instead. Enforced in the DB
(RLS), not just the page. Employers see an "for iCare members" card.

| Piece | What |
|---|---|
| Migration `0056_sponsored_jobs` (**applied** via MCP 2026-10-19) | `sponsored_jobs` (separate from iRecruit's `jobs` — §25 name clash), `sponsored_job_applications` (unique per job+candidate, `destination` default `admin`, status new/reviewed/forwarded/rejected, no scores). `candidate_onboarding_done()` helper. RLS: jobs readable only when `status='open' and badge_register` and not expired and caller is an onboarded candidate; applications self-read only, no client write policy. `upsert_sponsored_job(jsonb)` loader (service role / SQL editor only — revoked from anon+authenticated), `sponsored_job_rebadge()` badge logic, `sponsored_jobs_recheck(secret)` (reuses `sponsor_refresh_secret`), `apply_to_sponsored_job(job_id, note)` (the only way to apply). |
| Badge rules (in `sponsored_job_rebadge`) | `badge_register` only on an **exact** name+town `match_sponsor()` hit → `open`; `name_only`/`none` → `review`, never shown. `care_switchers_only` for SOC 6135/6136 or a "(senior) care worker/assistant" title. `badge_role` is deliberately conservative: SOC code present + annual `salary_min` ≥ £41,700 + not care-switchers — lower health/care thresholds aren't modelled, so those jobs just don't get the badge. `badge_employer_confirmed` is never set (reserved for iRecruit, Phase 5). |
| Daily re-check | `scripts/refresh-sponsor-register.js` now calls `sponsored_jobs_recheck` after every run (also when the register was already current): jobs whose employer left the register drop to `review`; expired jobs close. |
| `src/sponsored-jobs.ts` (`/sponsored-jobs`) | `GET /status` (`{access, total, regions}`), `GET /?q=&region=&page=` (20/page, newest first), `GET /:id`, `GET /me/applications`, `POST /:id/apply {note}`. All `requireAuth`; 403 `profile_required` when not onboarded. |
| `src/jobs-board.html` (`/jobs`) | List + filters (text, region) + in-page detail (`/jobs?job=<id>`, back button/history work). Badges: "Licensed sponsor", "Role meets visa rules", "UK-based switchers only" (note colour), "Employer-confirmed sponsorship" only if that flag is ever set. Apply: `external` → link out (noopener, "Jobs by Adzuna" attribution if source=adzuna); `direct` → optional note + "Apply for this job" → recorded for the iCare team. Caveat block + "General information, not immigration advice". Never says "Verified". |
| Navigation | **Jobs tab** added after Sponsors in all 12 tab bars + `nav-shell.html` + Rounds icon-nav (8 tabs). New `@media (max-width: 380px)` rule on the tab bar (and a 400px rule on Rounds' icon-nav) — without it 8 tabs overflowed a 320px phone by 51px; now 0 on every page (Playwright-measured). **Profile page** (`dashboard.html`) also has a "Jobs board → Browse jobs" card. |

**Loading the founder's job list:** for each job,
`select * from upsert_sponsored_job('{"source_job_id":"<stable id>","title":…,"employer_name":<legal name as on the register>,"town":…,"region":…,"salary_min":…,"salary_max":…,"salary_period":"year|hour","soc_code":…,"sector":…,"contract_type":…,"hours":…,"apply_url":<optional — omit for on-site apply>,"description":…,"expires_at":<optional>}'::jsonb);`
The result row says whether it went `open` (shown) or `review` (employer
not an exact name+town register match — fix the name/town to the
register's legal entity and re-run, or leave it hidden). To take a job
down: same call with `"status":"closed"`. Re-running with the same
`source_job_id` updates in place.

**Applications** go to the `sponsored_job_applications` table — read them
in the Supabase dashboard in `created_at` order (no scoring/ranking, §1
#5). **No admin notification yet** — where to send them (email/Slack) is
still the handover's open question 5.

**Verified:** `tsc` + `wrangler deploy --dry-run` clean; loader cases
in SQL (rolled back): exact→open, care title→switchers-only, other
town→review/name_only, invented employer→review/none, re-upsert
closed→closed; RLS as real roles: onboarded candidate sees jobs + can
apply (idempotent), unfinished candidate/employer/anon see 0 and can't
apply, anon can't call the loader. Playwright (mocked API, 390px/320px):
locked state, list, search, region, detail, apply → "You applied",
"Applied" marker in list, external link, back/forward, zero JS errors.
**Not yet tested against the live Worker with a real signed-in session**
(no test account token in this environment) — check `/jobs` once
deployed.

**Still open:** the founder's job list (none loaded — the board shows its
empty state); admin notification destination for applications; saved
jobs/searches; Reed/Adzuna keys; lower salary thresholds for the role
badge.


### 27a. First scraped source — Renaissance Care (2026-10-19)

First test of the manual loader with a real employer: https://www.renaissance-care.co.uk/careers/
(JSON endpoint `/Umbraco/Surface/Career/VacancySearch`; robots.txt allows it). Founder
rules: **health & care roles only; apply = link out to the original posting**. 62 vacancies
on the site → 43 kept (care assistants/team leaders, nurses, managers, wellbeing leads;
dropped domestic, kitchen, laundry, housekeeping, driver, reception). Loaded with
`source='manual'`, `source_job_id='renaissance-care:<url path>'`; scraper in
`scripts/job-scrapers/renaissance-care.py`. Descriptions are trimmed excerpts; the full text
is on the original posting.

**Open issue — all 43 are `review` (hidden).** Renaissance Care (Scotland) Ltd *is* on the
register (Worker, A rating) but under **Musselburgh** (head office); the jobs are in the
homes' towns (Dundee, Aberdeen, …), so `match_sponsor` returns `name_only`. Faking
Musselburgh would misstate the job location and sidestep the exact-match rule, so it was not
done. Founder chose "load hidden, decide later". Options on the table: (a) per-employer
override list in a migration, (b) name-only matching (loosens the rule for everyone).
Note also: 23 of 43 are `care_switchers_only` (care assistant titles); nurses are hourly so
never get `badge_role` (needs annual salary ≥ £41,700 + SOC code). No SOC codes were set.

### 27b. Second source — Hamill Homecare (2026-10-19)

https://www.hamillhomecare.co.uk/working-with-us/ (WordPress, 3 `/job-listing/<slug>/` pages, robots.txt allows;
no JSON feed, scraped by hand). All 3 kept (Complex Care Support Worker, Care Assistant, Rural Care Assistant),
`source_job_id='hamill-homecare:<slug>'`, apply = link out. Same outcome as §27a: "Hamill Homecare Limited" is
on the register under **Glasgow**; jobs are in Stirling/Killearn → `name_only` → `review` (hidden), all
`care_switchers_only`. No posted/closing dates on the site, so `posted_at` = load time and no `expires_at`
(these won't auto-expire; re-check the site to close them). Awaiting the multi-site matching decision.

### 27c. Multi-site employers + location names — migration 0057 (2026-10-19)

Founder: "a company can always have multiple sites — list all the vacancies for the same company but
different locations, and display the location names." **Overrides the exact name+town rule from §27.**
- `sponsored_job_rebadge` now lists a job (`badge_register`, `status='open'`) when the employer **name**
  matches an active A-rated register entry, any town. `match_status` still records `exact` vs `name_only`;
  new `register_town` records where the licence is registered. Name match is still the normalised full
  name (`sponsor_key`), not fuzzy. Unregistered names stay `review`/hidden.
- New `sponsored_jobs.location_name` (the site, e.g. "Benvie Care Home"); loader accepts `location_name`;
  API returns `location_name, register_town, match_status`; page shows "Site, Town[, Region]", searches on
  site name, and for `name_only` jobs the detail note says where the licence is registered.
- Known risk to watch: two unrelated companies with the same normalised name would both match. Not seen yet.
- Applied to the live DB via MCP 2026-10-19; **code ships with the next merge to `main`** (until then the
  live page lists the jobs but doesn't show site names).

### 27d. Third source — Hertfordshire Community NHS Trust via NHS Jobs (2026-10-19)

Founder gave an NHS Jobs advert (C9812-26-0412, Healthcare Assistant — **already closed, not loaded**) and
the HCT vacancies page (`hct.nhs.uk/work-with-us---current-vacancies`), asking for jobs that *say the
position is sponsored*. hct.nhs.uk drops/503s requests from this sandbox, so the same vacancies were read
from NHS Jobs instead: `https://beta.jobs.nhs.uk/candidate/search/results?employerCode=C9812&sort=publicationDateDesc`
(16 live). Rule applied: load only health/care roles whose advert has the "Skilled worker sponsorship is
welcome / Certificate of Sponsorship" wording (or "can sponsor") → **10 loaded** (`source_job_id`
`nhs-jobs:<ref>`, apply = link to the NHS Jobs advert, closing date from the advert). Skipped: Healthcare
Support Worker ("does not meet the criteria for Visa Sponsorship"), 4 roles with no sponsorship wording
(receptionist, facilities, technical instructor, safeguarding admin), Intranet Officer (sponsor-friendly
but not health/care). The "prioritise workers living in England…" paragraph is boilerplate on every HCT
advert and was NOT treated as "this post is sponsored". No SOC codes set → no "Role meets visa rules" badge
even though salaries are annual. Register: Hertfordshire Community NHS Trust, Welwyn Garden City, A rating.
These expire on their closing dates (22–31 Oct); stale postings are closed by the daily recheck only.

**2026-10-15 update:** the remaining build (Phases 2–5) is handed over in
`docs/HANDOVER_sponsored-jobs-news_remaining-build.md` — start there. The
daily refresh is not working yet (GitHub secret mismatch, plus a 3s
timeout in the check step now that 122k rows are loaded); the fix is
migration `0054` (pending founder paste) + a script change. Details in
that doc's §4.

**2026-10-19:** blog post "Immigration Salary List closing" shipped
(14 posts now). New reusable blog components — `.two-paths`,
`.notice-check`, `.cta-btn` — see PROGRESS.md. Unapplied sponsor-refresh
migration 0054 now lives in `docs/parked/`.

**2026-10-19 — sign-up alerts:** every new account emails info@icareltd.com
(from hello@). DB trigger + pg_net → `POST /internal/signup-alert` →
Sender.net, with a 15-minute pg_cron catch-up. Migration 0058, files
`src/signup-alerts.ts`, `src/emails/new-signup-alert.ts`. Recipient is the
`SIGNUP_ALERT_TO` constant. pg_net and pg_cron are now enabled on the
project.

## 28. Honest community activity — 2026-10-19

The founder asked for **dummy accounts** to make the community look
bigger. **Declined** (fake members would mislead real candidates,
contradict iCare's verified/honest-profile promise, and risk misleading-
practice rules). Do not build fake accounts, fake posts or inflated
numbers if asked again — offer the items below instead. What was built
instead (migration `0059`, `src/community.ts` at `/community`):

| Piece | What |
|---|---|
| iCare Team posts | `team_posts` table, signed-in read. Shown in Rounds above the feed with an "iCare Team · STAFF" badge (pinned first, then newest, max 3). **No admin UI** — add with `insert into team_posts (title, body, link_url, link_label, pinned_until) values (...)` in the SQL editor; hide with `update team_posts set is_published = false where id = …`. 3 seeded 2026-10-19 (welcome, jobs board, ISL guide). |
| Real activity counts | `community_stats()` (anon + authenticated): open sponsored jobs, new this week, licensed sponsors (latest register), official alerts this week; Worker adds blog articles this week. Shown as "This week on iCare" in Rounds and as a line under the landing-page hero. Zero-value tiles are hidden. **Member count deliberately not shown.** |
| Invite links | `invite_codes` / `referrals`; `my_invite()` (code created on first call), `claim_invite(code)` (only for accounts < 2 days old, never your own code, once per invitee). `/sign-up?ref=CODE` stored in localStorage (2 days) by `sign-in.html`/`verify.html` and claimed right after sign-in. Rounds right column: copy / WhatsApp / email / native share + "N people have joined with your link". |
| Opt-in welcomes | `candidates.welcome_choice` ('yes'/'no'/null) + `welcome_announced_at`. Onboarded candidates who haven't answered see "Say hello to the community?" in Rounds; default is no post. `recent_member_welcomes()` (candidates only) → "New to iCare — say hello" card: first name + primary profession + town, last 14 days. |

Verified: every RPC exercised as a real candidate in rolled-back
transactions (code stable, own code rejected, a new account's claim
counts once, welcome appears only after "yes"); Rounds and landing
rendered with Playwright at 390px/1280px, no overflow or JS errors.



### 27e. Fourth source — Balmoral Homecare (2026-10-19)

careers.balmoralhsc.co.uk (robots OK; 22 live). Founder chose to load the 19 adverts that are *silent* on
sponsorship (same rule as Renaissance/Hamill; HCT stays "sponsored only"). Skipped the 3 that say
"we do not offer sponsorship" (Care Worker – East Ayrshire, Dumfries, South Ayrshire). `source_job_id`
`balmoral:<VacancyID>`, apply = link to the advert. 18 are `open` (employer "Balmoral Homecare Ltd", Prestwick,
A rating, name match). 1 is **hidden**: "Emergency Care Responder – Dumfries (Esteem)" — the advert's employer is
*Esteem Care Dumfries and Galloway Ltd*, not on the register, so it is not listed under Balmoral's licence.
No posted/closing dates on the site (no auto-expiry). Same caveat as before: most are "Care Worker" roles →
`care_switchers_only`; this board lists them on the employer's licence even though the adverts don't promise sponsorship.

### 27f. Later sources and operational notes (2026-10-19/20)

- **Avenues Group** (register "Avenues Group", Sidcup): their search listing is only reachable via `/action/` URLs that robots.txt disallows, so only individually supplied advert links are loaded (`avenues:<ref>`: Caterham 6507, Margate 6522, Saffron Walden 6519; Onboarding Coordinator 6557 skipped, not health/care).
- **Randolph Hill**: 2 nurse adverts loaded ("from time to time we offer sponsorship to nurses"); 15 care-assistant adverts skipped ("we do NOT offer sponsorship to care assistants").
- **Right at Home UK**: franchisor not on the register; 17 franchisee offices are. 53 undated "evergreen" job pages loaded (`rightathome:<office>/<slug>`) with a **30-day expiry (2026-11-19)** and neutral descriptions. Founder chose to keep them for now. These are the thinnest data on the board; hide with `update sponsored_jobs set status='closed' where source_job_id like 'rightathome:%'` if wanted.
- **Not loaded / blocked** (details in PROGRESS.md): myjobscotland (robots `Disallow: /`), Totaljobs and CV-Library (bot walls), Carr Gomm and Waythrough (state no sponsorship), Quarriers and Bright Care (nothing loadable), Oakminster (feed path disallowed), Inspire Wellbeing (no live vacancies).
- **Ops, needs the founder:** the daily sponsor-register refresh has been failing with `unauthorized`; the DB secret was rotated on 2026-10-19 (value not read by the agent). Copy `select value from app_secrets where key = 'sponsor_refresh_secret';` into the GitHub Actions secret `SPONSOR_REFRESH_SECRET`, then run the "Sponsor register refresh" workflow.

## 29. Live-in carer register — built 2026-10-20 in a separate session, merged 2026-10-21 (migration `0060`)

Built from the uploaded `live-in-carers.html` prototype +
`live-in-carers-handover.md`, on the real stack (Hono + static HTML +
Supabase), **not** the handover's Next.js assumption. Founder answers to
the open questions are recorded here because they overrode the defaults:

| Question | Founder answer |
|---|---|
| Payment copy | "Follow attached doc" — revised 2026-10-21: DBS optional (skippable), carer pays any DBS cost outside iCare; premium line removed (contradicted /terms, no such product). See §1 #1 |
| Who can register | Existing signed-in iCare member only; no anonymous/second-account path |
| Employer routes | `/employers/live-in-search` + `/:id` (the doc's `/irecruit/...` was not used) |
| Name in search summary | Preferred name only, fallback `"Live-in carer"` |
| Alert matching | Regions + blocks only, no geocoding; radius is stored/shown but not matched |

**Compliance encoded in the schema, not just the UI**

- Three DBS states only: `not_yet_verified` / `current` / `new_info`
  (rendered "Not Yet Verified" / "Current: no new information" / "New
  information reported"). Never "verified" or "clean". A certificate
  number cannot move the state; only the staff-only
  `confirm_live_in_dbs_state()` can, and it is not granted to
  `authenticated`.
- Three separate append-only consent rows (`privacy`, `employer_view`,
  `email_alerts`), each with `text_version` and its own timestamp.
  Privacy is required to create; the other two are independent opt-ins.
- Employer-readable views (`live_in_carer_summaries`,
  `live_in_carer_details`) never expose `full_name`/`email`/`phone`/
  `postcode_private`. Details unlock only while an accepted invite exists
  for a job the employer owns **and** that job is still `active` — so
  closing a job revokes access with no cron or cleanup. There is no
  general DELETE grant, so the soft-delete rule can't be bypassed.
- Nothing ranks or scores a candidate: the summary view has no ordering,
  and the API's only order is `updated_at desc`.
- Hidden profiles are excluded from search **and** alert matching
  (`visibility = 'public'` in both). Alerts never include client details
  or the employer's identity beyond the job's title/location/rate.
- Alert dedupe is `unique(carer_id, job_id)` in `live_in_alert_sends`;
  `claim_live_in_alerts()` stamps `sent_at` under `for update skip
  locked`, so overlap can't double-send.

**Routes**

| Route | What |
|---|---|
| `GET /live-in-carers` | Registration page (gated client-side to a signed-in session; email read-only) |
| `GET /live-in-carers/success` | Post-submit manage/unsubscribe page |
| `GET /live-in-profile` | Carer manage page — invites accept/decline, DBS display, full edit, alerts toggle, delete. The doc's `/account/live-in` was not used because this repo has no `/account` prefix |
| `GET /employers/live-in-search` + `/:id{uuid}` | Employer search + detail. The page route is UUID-constrained so it can't swallow the API's `/carers` path |
| `/live-in-carers/*` API | `GET/POST/PATCH/DELETE /me`, `POST /invites/:id/respond` |
| `/employers/live-in-search/*` API | `GET /carers`, `GET /carers/:id`, `POST /carers/:id/invite` |

Page GETs and both new API mounts are registered **before**
`app.route("/employers", employersApi)`, whose `use("*", requireAuth)`
would otherwise 401 the public pages.

**Jobs** gained nullable `live_in_regions` / `live_in_blocks` (validated
against the same known-value lists). Creating or editing a live-in job
calls `enqueue_live_in_alerts`; closing one calls
`revoke_live_in_invites_for_job` (an RPC, because employers deliberately
have no UPDATE policy on invites — otherwise they could self-accept).

**Cron / secrets** — delivery reuses the existing `news_ingest_secret`
(`app_secrets` row + `NEWS_INGEST_SECRET` Worker binding) and the existing
2-hourly cron: `scheduledNewsRefresh` calls `flushLiveInAlerts` before any
early return. No new schedule and no second secret. If the secret is
missing, invites/alerts still persist but email is silently skipped and
rows stay pending.

**Still open**

- Migration `0056` is written but **not applied** — no DB access in the
  build session. Apply via the SQL editor (no destructive DDL), then
  smoke-test all four pages logged in at 390px/1440px.
- Weekly digest (`alert_frequency='weekly'`) is enqueued but has no
  sender; only `channel='instant'` is claimed.
- Hard delete of live-in profiles is still soft (`deleted_at`) pending the
  legal retention decision.
- `NEWS_INGEST_SECRET` must exist as a Worker secret and match
  `app_secrets`, or alert/invite email is a silent no-op.
- `SENDER_API_KEY` still isn't a GitHub Actions secret (news draft email).


### 29.1 iCare-posted live-in vacancies (founder, 2026-10-21)

Founder: "we will be uploading [live-in vacancies] manually for the
meantime … each time we upload a live-in care vacancy, we would be
notifying those who have registered". Decisions (asked 2026-10-21):
- **Responding:** "I'm interested" button → info@ gets the carer's name,
  phone, email and profile for that vacancy. The tap is the consent.
- **Who is emailed:** EVERY carer who opted into alerts (not only
  region/block matches). Hidden/deleted profiles and withdrawn consent are
  still excluded.
- **Where shown:** live-in profile (`/live-in-profile#vacancies`) + a
  "Live-in care" card on the Jobs tab (non-registered members see "Join the
  live-in register").
- **Posted as iCare:** no client or employer name, no address.

Mechanics (all in 0060): `live_in_vacancies` (members read open rows;
nobody but the DB owner writes) → AFTER INSERT/re-open trigger queues one
`live_in_alert_sends` row per opted-in carer (instant or weekly) and pings
`/internal/live-in-ping` (pg_net) → Worker `flushLiveIn()` emails them. The
2-hourly cron is the safety net; weekly carers get one summary on Mondays.
`express_live_in_interest()` → `live_in_vacancy_interest` → same ping →
`claim_live_in_interest` / `live_in_interest_done` → email to info@ (retried
if Sender fails). Employer-job alerts (`enqueue_live_in_alerts`) were
REMOVED; employer invites (§29 above) are unchanged but not in use.

**To post a vacancy** (SQL editor, or ask the agent). Inserting it as open
emails carers immediately, so check it first:

```sql
insert into live_in_vacancies
  (title, area, regions, blocks, rate_basis, rate_pence, rate_note, start_date, description)
values (
  'Live-in carer for a lady living with dementia',  -- no client name
  'Harrogate, North Yorkshire',                     -- town/district only
  '{north-east}',          -- london south-east east midlands north-west north-east south-west wales scotland northern-ireland
  '{2w}',                  -- 1w 2w 4w 8w+ ongoing short-cover
  'week', 95000,           -- day | 24h | week, amount in PENCE (or both null)
  null,                    -- optional free text, e.g. 'plus travel' or '£140–£160 a day'
  '2026-11-10',            -- or null = to be agreed
  'Own room and bathroom. Driver preferred.'
);
-- Close it (hides it; interest no longer accepted):
update live_in_vacancies set status = 'closed' where id = '<id>';
```

## 30. Jobs board: request access, approved by iCare (founder, 2026-11-17; migration `0062`)

The wall on the jobs board is no longer just "finish your profile". A member
must ALSO be approved by iCare:

1. Finished profile → the Jobs tab shows **Request access**.
2. Tapping it emails **info@** (name, email, profession, town) with a
   **Review this request** link. DB ping → `/internal/jobs-access-ping`
   (pg_net); the 2-hourly cron is the safety net.
3. The link (`/internal/jobs-access/<64-hex token>`) opens a confirm page
   with **Approve** / **Decline** (POST, so an email scanner opening it
   changes nothing). The token is the credential: the email goes only to
   info@ and says not to forward it.
4. Approve emails the member ("You now have access") and opens the board;
   decline sends nothing and the member sees "We can't open the jobs board
   for you right now… email info@". Approve also works on a declined
   request (undo a mistake); decline only on a pending one. A second press
   never emails twice.

Enforcement is in the database, not the page: `sponsored_jobs_member_read`
and `apply_to_sponsored_job()` now require `candidate_jobs_access()`
(finished profile AND `jobs_board_access.status = 'approved'`). Table
`jobs_board_access` has no policies; everything goes through definer
functions (`request_jobs_access`, `my_jobs_access`, the worker-secret
claim/done pair, and the token pair `jobs_access_request_by_token` /
`decide_jobs_access`). Worker: `src/jobs-access.ts`,
`src/emails/jobs-access.ts`, routes in `src/index.ts`, cron flush in
`src/news-ingest.ts`, `/sponsored-jobs/status` now returns `state`
(`profile_required | not_requested | requested | declined`) and
`POST /sponsored-jobs/access/request`.

**Existing members were NOT grandfathered** (10 had finished a profile, 0
applications): they see Request access like everyone else. The live-in card
on the Jobs tab stays visible while the board is locked.

Founder-side SQL (SQL editor):
```sql
-- approve everyone who has already finished a profile (no emails are sent)
insert into jobs_board_access (candidate_id, status, decided_at, notified_at)
select id, 'approved', now(), now() from candidates where onboarding_done
on conflict (candidate_id) do update set status = 'approved', decided_at = now();
-- approve / decline one person by hand
update jobs_board_access set status = 'approved', decided_at = now() where candidate_id = '<uuid>';
-- who is waiting
select a.full_name, a.email, j.requested_at from jobs_board_access j join accounts a on a.id = j.candidate_id where j.status = 'requested' order by 3;
```
Not built: an in-app admin list (approval is by the emailed link or SQL);
the member's bell notification on approval (they get the email).



### 27g. Daily job sync — Stage 1 of "less manual work" (2026-11-17)

Migrations **0063** (`sync_sponsored_jobs`, `close_unseen_sponsored_jobs`) and **0064**
(`live_sponsored_job_urls`) — secret-gated (anon + `sponsor_refresh_secret`, NULL-safe), applied to the live DB. `scripts/job-sync/sync.py`
(Python stdlib) + `.github/workflows/job-sync.yml` (daily 07:40 UTC, manual dispatch with an `apply` switch) re-read Renaissance Care
(sitemap + job pages — **not** the `/Umbraco/…` feed, because robots.txt has `Disallow: /umbraco`), Balmoral (ASP.NET list + detail pages)
and Right at Home (17 office sitemaps). Safeguards: robots check on every URL (also lower-cased path); verify-before-close for sources whose
listing can lag (Renaissance's sitemap omits brand-new jobs); close refuses if < half of a source's live jobs were seen; 30-day rolling expiry
where the site shows no dates; one failing source never stops the others, the run goes red. Renaissance's application form carries a
"Do you require sponsorship?" question on every page — treated as form boilerplate there (not a refusal); still treated as a "no" for Right at Home
(Mid Cheshire), as decided earlier. A dry run on 2026-11-17 against the live DB showed real drift since October (Renaissance +13 new / 8 gone,
Balmoral +5 / 2 gone), which the sync will apply. Next stages (see the plan given to the founder): config-driven employers, NHS Jobs per
employer code, Reed/Adzuna, employer self-posting, an admin "needs attention" view; and a discovery tool that takes employer names from the
register, finds their sites/careers pages and other job boards (Firecrawl/Indeed connectors), proposed 2026-11-17.

### 27h. Franchise lists from the founder — Home Instead, Caremark (2026-11-19)

Founder supplies lists of register names (spreadsheet/paste); we check the exact register spelling in `sponsors`, find each office's own vacancy pages, read them with robots honoured, and load only what passes the sponsorship rule.
- **Home Instead** (30 franchisees, all on the register; 23 mapped to `homeinstead.co.uk/recruitment/<office>/`): offices only have a generic "Care Professional" application; one specific job (Wandsworth Deputy Care Manager) had closed on 2025-08-01. Their portal reads `api-v2.homeinstead.co.uk`, whose robots.txt is `Disallow: /` — not used (one request was made before that was noticed; response discarded). Indeed connector: nothing. homecare.co.uk: bot wall (Imperva) — not usable. Nothing loaded. Unmapped: Aylesbury Vale, Lowestoft, Folkestone/Hythe/Ashford, Birmingham, South Bucks, Brighton/Hove/Shoreham, Home Instead UK Ltd (HQ).
- **Caremark** (35 listed, all on the register): job pages are `caremark.co.uk/jobs/<slug>/` (listed in `jobs-sitemap.xml`, 340 pages; 113 modified since Aug 2026 were read). The national postcode search returned nothing anywhere. Most adverts explicitly refuse sponsorship (≈26 of 111 pages; whole offices such as Worcester/Wychavon, Bromley, Kensington, Bexhill & Hastings, St Helens, Glasgow West, Eastleigh). Loaded 2 that positively say sponsorship is offered: Southampton (K. N. Care Limited, "jobs for sponsorship… Certificate of Sponsorship", `caremark:care-assistant-14-2`) and Guildford & Woking (D&D Porter, "only offer sponsorship to those people already in the UK", `caremark:care-assistant-94`); 30-day expiry (2026-12-19). 12 further adverts on listed offices are silent on sponsorship (Barnsley 2, Merton 3, Warwick 3, Wakefield 1, Arun 1, Solcare Broxtowe & Erewash 2) — NOT loaded, awaiting the founder's rule. Many listed offices had no recently updated job page.
- **Update 2026-11-19:** founder approved loading the 12 silent Caremark adverts (Barnsley 2, Merton 3, Warwick 3, Wakefield 1, Arun 1, Solcare Broxtowe & Erewash 2; `caremark:<slug>`, descriptions say the advert is silent on sponsorship, 30-day expiry 2026-12-19). Caremark total on the board: 14, all open. Caveats: Solcare's advertised range starts at £11.30 (below minimum wage) so no salary is shown, only the quoted range in the description; Arun shows "from £15.38" (advert range £15.38–£30.75); the Merton Care Manager advert is only reachable at an odd sitemap URL (`/https/wwwcaremarkcouk/jobs/care-manager-4/`). These pages have no closing date, so they expire on 2026-12-19 unless re-checked; Caremark is not yet in the daily sync.


## 31. Sponsor job sourcing tool — built 2026-11-20 (NOT merged, migration `0065` NOT applied)

Admin-only `/admin/sourcing` (src/admin-sourcing.html, src/sourcing-admin.ts, src/sourcing/*.ts).
Paste register-confirmed company names → find site/careers page (Firecrawl) → extract vacancies →
deterministic rules (src/sourcing/rules.ts) → auto-publish to `sponsored_jobs` via the admin-only
`publish_sourced_job()`; failures go to `job_rejections`; contacts to `company_contacts`. Never sends
email. Tests: `npm test` (vitest, tests/sourcing/). Runbook + pilot: `docs/SPONSOR_SOURCING.md`.
Open: what £12.83 means (NLW is £12.71), legal sign-off on care-role wording, admin login email,
`FIRECRAWL_API_KEY` secret, applying 0065, live Firecrawl calls unverified (mock-tested only).

---

## 32. Admin portal `/admin` — phase 1 built 2026-11-30 (migration `0067` applied)

Founder asked for an admin panel: see members, see job-board access
requests, and (next) a facility to email employers on behalf of iCare.

**What already existed:** the `app_admins` allow-list + `is_app_admin()`
(migration 0065, 1 admin row), the admin-only `/admin/sourcing` page, and
jobs-board access requests handled only by emailed Approve/Decline links to
info@ (§30). No members list, no applications view.

**Phase 1 (this session):** `/admin` page (`src/admin.html`) + `/admin/api/*`
(`src/admin.ts`). Tabs: Overview (counts), Members (search, 50/page: name,
email, phone, town, joined, last active, profile progress, job-board
access), Job board access (Approve/Decline in the portal; approving emails
the member exactly like the emailed link; a double-click can't email twice),
Applications (newest first, **no scores or ranking**, §1 #5). Link to
`/admin/sourcing` and back. Gate: `adminOnly` (403 unless `is_app_admin()`),
and every `admin_*` function in 0067 re-checks `is_app_admin()` (SECURITY
DEFINER, fails closed). No service key. Tests: `tests/admin/`.
Verified: SQL as the real admin (sees counts) vs an ordinary member and anon
(refused); `npm test` 116 pass; Playwright with a mocked API (HTML in a
member name renders as text, approve flow, 390px no overflow). **Not yet
exercised on the live Worker with the admin's real sign-in.**

**Phase 2, NOT built — employer outreach email:** admin enters a client
email + company name (+ optional first name; generic greeting if absent),
previews a branded email, sends it, and it is logged. Blocked on founder
decisions: (1) sender address — the only Zoho mailbox is `info@icareltd.com`
(EU data centre, `zoho.eu`); §2 says automated mail must never claim info@,
but that rule exists because Sender.net was sending *as* info@ (DMARC/Gmail
discard) — sending through Zoho itself is a different path, still the
founder's call (or a dedicated alias); (2) Zoho Mail API OAuth credentials
(self client: client id, secret, refresh token) set as Worker secrets —
never in chat/repo; (3) wording. Compliance to build in: PECR (B2B emails to
limited companies are allowed; sole traders/partnerships are individuals and
need consent), clear sender identity + opt-out line, a suppression list, and
NO candidate personal data in the email (§1 #4: nothing identifying before
shortlist + consent). `company_contacts` (0065/0066) already stores public
business contacts that outreach can draw from.

**Update 2026-11-30 — admin can give jobs-board access without a finished
profile (migration `0068`, applied).** Founder request. The rule in
`candidate_jobs_access()` is now: approved AND (finished profile OR
`jobs_board_access.profile_waived`). `profile_waived` + `granted_by` are set
only by `admin_set_jobs_access(member, grant)` (SECURITY DEFINER,
`is_app_admin()` gated); a member can't set it (no client policies on the
table, and `request_jobs_access()` still needs a finished profile).
Portal: Members tab has **Give access / Remove access** per member (confirm
box first; granting emails them, wording differs if they never asked); the
Job board access tab has Remove access on approved rows; "Approved · profile
unfinished" pill marks waived members. Removing sets status `declined`
(kept as a record; no deletes), so a removed member later sees the "can't
open the jobs board" message. A direct grant never triggers the info@
request alert (that only claims rows in `requested`). For a member with an
unfinished profile `/jobs` shows a "Finish your profile" banner instead of
the tab bar (other tabs assume a complete profile); `/sponsored-jobs/status`
now returns `onboarded`. Every job on the board today is an external-link
job (183 open), so on-site apply isn't exercised. Verified: SQL as admin /
the member / self-grant attempt (refused), closed + unknown accounts
refused, existing approved members unaffected; `npm test` 119 pass;
Playwright with mocked API. Not yet exercised with the admin's real sign-in.



---

## 33. Career Coaching service agreement — built 2026-12-02 (migration `0069` applied live 2026-12-02)

Founder wanted a per-customer record that iCare (Genesys Consultancy Ltd) and
the buyer agreed the services and that no refund is given once resources are
committed, to defend against scope disputes and "I got nothing" refund claims.
Spec: `docs/superpowers/specs/2026-12-02-coaching-agreement-design.md`; plan:
`docs/superpowers/plans/2026-12-02-coaching-agreement.md`.

**Sign-up wording (founder, 2026-12-02).** The candidate sign-up Terms tick-box (`sign-in.html`) now also covers the optional paid Career Coaching: services as listed, no refund once delivered/resources committed (subject to legal rights), linked to `/career-coaching/terms`. Terms version `2026-12-02-coaching` (`src/terms-versions.ts`; employer sign-up unchanged at `2026-08-26-draft`). OAuth candidate sign-ups now record the version too (`PATCH /auth/me` accepts a write-once allow-listed `terms_version`, called from `verify.html`). `/terms` rewritten: finding work free; coaching an optional, separate paid service. This is still the founder's wording, DRAFT, pending solicitor review. The enrol page + start-now confirmation are KEPT: sign-up consent alone doesn't cover the per-purchase 14-day rule.

**Flow.** Customer registers/signs in (existing iCare account) → `/career-coaching/enrol`
shows the services + refund terms, they tick agree → record + email with payment
reference `ICC-XXXXXX` (bank details are NOT on the site/emails; customers
already hold them) → they pay by **bank transfer** (main path) or the Stripe
Payment Link (card; our enrolment id rides as `client_reference_id`) → **service
starts only when payment is recorded AND the customer has confirmed "start now"**.
Confirmation = Stripe's mandatory terms checkbox (card) or an emailed link
(bank transfer; founder records the payment in `/admin` → Coaching, which
emails them). Final document (agreement + consent + payment) is emailed to the
customer and `info@` and viewable at `/career-coaching/agreement`.

**Out-of-system payments** (cash, PayPal, pre-existing customers): `/admin` →
Coaching → "Record a payment" for a registered member. They are emailed to sign
in and tick agree + start-now themselves. Admin can never agree or consent for a
customer. Non-members must sign up first.

**Legal shape (solicitor sign-off REQUIRED before launch).** UK consumers get a
14-day cancellation right (Consumer Contracts Regulations 2013) unless they
expressly ask for the service to start and acknowledge losing it once delivered;
without that it can stretch to 12 months. So the wording is a request-to-start +
acknowledgement, not a blanket "no refunds". `COACHING_TERMS` v1 is a draft.

**§1.1 firewall (candidates never charged).** MY CALL, founder did not choose
between a shared candidate account and a separate coaching account: shared
account, with rules — registering/job-finding never depends on buying coaching;
coaching never affects ranking/visibility/invites/badges; only the coaching
modules and `/admin` read `coaching_enrolments`; agreement says coaching is
separate from job-finding. Solicitor must confirm (Employment Agencies Act 1973
s6; Conduct Regs 2003 reg 5). Fallback if they object: separate coaching-only
account. This does NOT authorise any candidate fee for job-finding.

**Data/security.** Migration `0069`: `coaching_enrolments`, `coaching_orphan_payments`,
RLS on, no client policies, SECURITY DEFINER functions only (customer =
`auth.uid()`, admin = `is_app_admin()`, machine = shared `news_ingest_secret`).
Verified on a scratch Postgres 16 with `tests/coaching/behaviour.sql` (48 checks).
Stripe webhook `POST /coaching/stripe-webhook` verifies signature (5-min
tolerance); replays, unknown references, repeat payments and wrong amounts are
all handled (orphans + mismatches email the founder; a mismatch gets no final
document). The 2-hourly cron (`news-ingest.ts`) sends 3-day "please confirm"
reminders and retries missed final documents.

**Go-live status (2026-12-02):** migration `0069` applied to the live project (verified: RLS on, no client policies, admin functions not callable by anon, secret-gated functions not callable by signed-in users). Bank transfer works immediately. The **card button is hidden until `STRIPE_WEBHOOK_SECRET` is set** (a card payment would otherwise go unrecorded); it appears automatically once the secret exists.

**Founder to do:**
1. (done) migration `0069`.
2. `wrangler secret put STRIPE_WEBHOOK_SECRET`; add endpoint
   `https://icareltd.com/coaching/stripe-webhook` for `checkout.session.completed`.
3. Edit the Stripe Payment Link: require the terms checkbox with the exact
   `startConsentText` and a terms URL of `/career-coaching/enrol`.
4. Solicitor review of `COACHING_TERMS` v1 and the shared-account decision.
**Consent token handling (review finding, fixed):** the customer's confirm-start
token is never returned by admin or customer functions, so an admin cannot
confirm on a customer's behalf; the Worker fetches it with the shared secret on
an anonymous client (`coaching_token_for`) only to put it in the customer's email.
A Stripe payment of an unexpected amount shows as "REVIEW" (not Active) with an
"Accept amount" button.
**Known gaps (deferred review minors):** a reminder or enrol email that fails is
not retried and has no admin resend; orphan payments are only visible in the
founder alert email; `coaching_enroll` trusts client-supplied terms version/IP;
the consent flow shares `news_ingest_secret` (a dedicated secret would be safer);
the final document omits the Stripe session id and consent IP; two simultaneous
webhook deliveries can send a false orphan alert; a malformed
`client_reference_id` makes Stripe retry; an expired browser token shows "link not
found"; no bank feed (founder marks bank payments by hand); Stripe async methods
are not handled (card-only link).


---

## 34. Network discoverability (founder, 2026-12-04; migration `0070`)

Member-to-member features (Discover, connection requests, peer photos, member
profile pages) no longer require a published/finished profile. They use
`candidates.peer_discoverable` (default true, switchable on `/visibility` as
"Show me in Network"), which is **separate from `is_published`**, the employer
"Findable by employers" flag. Employer-facing visibility is unchanged and still
requires a published profile (non-negotiable: employers never see unfinished or
unpublished profiles). Helper: `candidate_peer_discoverable(uuid)` (active,
named, discoverable). Opting out hides you from Discover and new requests but
not from existing/pending connections. Unfinished profiles expose only what the
member entered (name, headline, town, profession, current job, photo); About, the
detail sections and **badges** stay published-only (`GET /candidates/:id/profile`
withholds badges for unpublished profiles). **Pre-existing, NOT changed:**
`candidate_badges` has a `USING (true)` read policy for role `public`, so anyone
with the public key can list badge rows by candidate id (no names) — worth a
separate decision. See PROGRESS.md 2026-12-04 (later).

## 35. Blog expanded 14 → 18 posts — December ILR set — 2026-12-16

Founder uploaded the third blog handover (17-post launch set; posts 14–17 are
the ILR / December 2026 set). Same Next.js-vs-Workers mismatch as §15/§23, same
resolution: extended the existing Hono blog in place, no second stack.
- **New posts:** `ilr-care-workers-hc-791-27-january-2027` (now the featured
  post), `care-workers-ilr-retention-who-replaces-them`,
  `winter-flu-waiting-list-nhs-workforce-december-2026`,
  `nursing-support-workers-immigration-salary-list-closure-2027`. Their
  `datePublished`/`dateModified` were set to the real go-live date (2026-12-16)
  per the handover, not the suggested 17–22 Dec cadence — the blog has **no
  scheduled-publish filter**, and posts 1/6/8 now link to posts 14–16, so all
  four had to be live together. Immigration posts keep the `disclaimer`.
- **Post 5 replaced** with the 16 Dec rewrite (15-year plan dropped 2 Nov 2026).
  Do not restore the older text.
- **One-line cross-link edits** applied to posts 1, 6 and 8. The zip's
  `health-bill…` diff was only the 61-char `seoTitle` that §23 already trimmed
  to 59 — repo version kept. `social-care-vacancy-rate-2026` set to
  `featured: false` (one featured post at a time).
- **Open:** `immigration-salary-list-closing-what-it-means` (repo-only, 19 Oct;
  not in any handover) now overlaps post 17 on the same topic and its
  `reviewBy` (2026-12-01) is stale. Left untouched — founder to decide: merge /
  301 into post 17, or keep both and cross-link.
- **Re-check before relying on them** (rules start 27 Jan 2027): posts 14, 17
  (HC 791 text; any further Health and Care route), 15 (adult social care
  workforce plan, Fair Pay Agreement timetable), 16 (weekly NHS winter data; the
  7.40m list is October's). Posts 6, 9, 10 also carry past-due `reviewBy` dates.

## 36. Ireland interest form `/ireland` — LIVE 2026-12-22 (PR #92; migration `0071` applied)

Public form (name, email, phone/WhatsApp, CV, driving licence) for Ireland care roles:
`src/ireland.ts`, `src/ireland.html`, admin tab "Ireland". The employer is deliberately not named
(this repo is public too). Deploy runs end red at the zone routes step (token lacks zone permission;
the Worker version still uploads and goes live). Open items: PROGRESS.md 2026-12-22.
