# Project History — EcoVila

Reconstructed from git history (`git log`, 2026-05-07 → 2026-06-01), the
implementation roadmap in `docs/ECOVILA_PROJECT_BRIEF.md`, and the per-step records in
`docs/superpowers/plans|specs/`. Dates are commit `author-date` (YYYY-MM-DD). Future
sessions append to the running log at the bottom.

## Timeline of major phases

### Phase 1 — Landing & project setup (2026-05-07)
- `6b5c3b1 Initial commit`
- `7f966d1 Refresh landing page and project brief` — established the vanilla
  HTML/CSS/JS landing and the authoritative project brief.
- Corresponds to brief **Step 1 (landing)**; design recorded in
  `docs/superpowers/specs/2026-05-06-landing-page-design.md`.

### Phase 2 — Booking core & checkout (2026-05-08)
- `b58c7db Add checkout flow and booking availability updates`
- `5982104 Add CRM step 9 design spec` — CRM design captured early.
- Covers brief **Steps 3–5** (booking core, booking page, checkout) and the Supabase
  **foundation** (Step 2) migrations dated 2026-05-06..08.

### Phase 3 — Backup sync, confirmation/cancellation, hero revamp (2026-05-11 → 05-12)
- `51d404b Sync latest codebase from ecovila2 backup` — a bulk import from a separate
  "ecovila2" working copy. (inferred: parallel development was consolidated here.)
- `f62822a Update footer layout and add social links; add confirmation/cancellation pages`
  — brief **Step 6** (`confirmare.html`, `anulare.html`).
- `3606b44 Revamp landing page hero video…` then `88a3314 Switch hero video to H.264 for
  iOS compatibility` — hero media iteration.

### Phase 4 — Legal pages & refund policy (2026-05-16)
- `7d6dab2 / 3e7c205` design + plan, `bd56ba0` contract test, `ca4dfc5 Fix test harness
  paths after docs reorg` (tests moved under `docs/`), `5784fb9 / b4695d6` legal pages,
  `6b7cd29 Align cancellation flow with 7-day refund policy`.
- Brief **Step 8** (legal) plus the cancellation/refund policy migration
  (`20260516120000_cancellation_refund_policy.sql`).

### Phase 5 — Production notifications & delivery tracking (2026-05-17)
- Step-10 design/plan (`7453466`, `23ae1bf`, `08af31f`) then a sequence hardening the
  notification pipeline: `252c2fd track delivery lifecycle`, `3540f8c honest sent
  timestamps`, `f23ee1c reserve events before dispatch`, `2b56ec4 / aa87076` dispatch
  separation/hardening, `6791240 retry policy`, `9d04d8b / 026f4b7` atomic retry claims.
- Also `9a7279f Publish current project state` and `cf9c581` favicon refresh.
- Backed by migrations `…step10_notification_delivery_tracking`, `…office_reservations`.

### Phase 6 — Payments module & rail routing (2026-05-18)
- `6627e6f define payments module boundary`, `046f3ae Add live payments module for Maib
  integration`, `4da4252 / cee69a2 route online payments by phone country`,
  `e904708 payments owner checklist`.
- Establishes Maib integration and the MIA(`+373`)-vs-card rail decision.

### Phase 7 — CRM reception/finance/towels & international guests (2026-05-23 → 05-24)
- `cfbf426 add crm towel and reception workflows`, `e9f259c / eb306e8 crm finance
  reporting tab`.
- Migrations add towel/daily guest counts, `reservation_paid_at` (+ trigger),
  international guest phones, and guest language.

### Phase 8 — Maib hosted Checkout & reservation management (2026-05-26 → 05-31)
- A run of migrations wiring Maib Checkout payments, session-expiry cron, payment
  indexes/policies, unstarted-payment cleanup, and reservation-lookup refunds.
- `4f01517 feat: add maib checkout and reservation management` (HEAD on `main`) — adds
  the `maib-create-payment/-callback/-refund` and `reservation-lookup-*/-manage/-cancel`
  Edge Functions and their tests.

## Current state (2026-06-01)

- Brief Steps 1–11 are implemented in code. Step 12 (tophost deployment) and live
  provider/secret wiring are operational, not verifiable from the repo.
- Branches present: `main` (default working branch here), `codex/crm-step-9`
  (the repo's configured base for PRs), `codex/crm-towels-daily-cards`. No tags.
- Tests green: 176 Node contract tests + 37 Deno tests.
- The public homepage is a maintenance holding page (`index.html`); full landing at
  `site.html`.
- The backend workspace (`supabase/`) and Node tests (`tests/`) now live at the repo
  root. They previously lived under `docs/` after the 2026-05-16 "docs reorg"
  (`ca4dfc5`), and Step 14 moved them back to conventional locations.
- The 2026-06-01 production-readiness audit found green automated checks but open
  production blockers: public security-definer RPC review, plaintext legacy cancellation
  tokens, server-side child-age validation drift, and the Maib `pg_cron` migration
  assumption. The CRM stored-XSS blocker was fixed in Step 15, and the legacy UUID-only
  confirmation-actions blocker was fixed in Step 16.

## Notable decisions reconstructed from history

- **No framework / no build step** — deliberate, dictated by tophost.md static hosting
  (brief "Critical note on hosting").
- **All server logic in Supabase Edge Functions** — same hosting constraint.
- **Notification pipeline hardened for idempotency** — the 2026-05-17 sequence
  introduced event reservation, atomic retry claims, and lifecycle tracking to avoid
  duplicate/lost SMS/email.
- **Payment rail by phone country** — MIA for Moldovan (`+373`) numbers, hosted card
  Checkout otherwise.

---

## Running session log (append below; newest last)

- 2026-05-31 — Phase 0 audit. No application code changed. Created the documentation
  set under `docs/` (AGENTS, README, project-overview, project-structure,
  project-history, security, bugs, plan, decisions, conventions). Verified: 164 Node
  tests pass, 32 Deno tests pass, `deno check` passes, `deno lint` reports 93 problems.
  Next: execute `docs/plan.md` STEP 1.
- 2026-05-31 — OFF-PLAN cancellation policy fix. Changed guest online cancellation to
  require at least 7 calendar days before arrival or the first 2 hours after creation,
  blocked cash online cancellation with office-only reimbursement copy, and routed paid
  Maib CRM cancellations through the Diana-only refund function. No planned cleanup step
  was advanced.
- 2026-05-31 — STEP 1 cleanup. Added the root `.env.example` with blank Supabase,
  cron/site, SMS.md, Resend, and Maib environment-variable names, updated the developer
  README to point deployers at it, and marked security finding S-4 fixed.
- 2026-05-31 — STEP 2 cleanup. Renamed the Deno Edge Function tests from `*-test.ts`
  to `*.test.ts`, updated the Node file-existence contract, and documented that
  `deno task test` now discovers and runs all 32 backend tests.
- 2026-05-31 — STEP 3 cleanup. Added a dependency-free root `package.json` with
  `npm test` / `test:node` / `test:deno`, added a Node contract test for the test
  runner, documented the canonical command, and recorded ADR-009.
- 2026-05-31 — STEP 4 cleanup. Removed unnecessary `async` from the SMS/email provider
  wrappers and reservation hash wrappers so `deno lint` no longer reports
  `require-await`; remaining lint debt is 87 `no-explicit-any` plus 1 import-prefix
  issue.
- 2026-05-31 — STEP 5 cleanup. Added a `std/assert` Deno import-map alias in
  `supabase/functions/deno.json` and `import_map.json`, updated
  `maib.test.ts` to use the bare specifier, and reduced lint debt to 87
  `no-explicit-any` findings.
- 2026-05-31 — STEP 6 cleanup. Reconfirmed that the two root `ecovilavideo*.mp4`
  files and `assets/logo_small.png` have no scoped frontend references, then recorded
  the owner decision to keep them.
- 2026-05-31 — STEP 7 cleanup. Removed fabricated phone defaults from checkout and CRM
  add-reservation flows, kept `+373` only as placeholder copy, and added contract tests
  for empty-phone rejection.
- 2026-05-31 — STEP 8 cleanup. Removed all `_shared/` explicit `any` usage by adding
  shared Supabase client/result aliases plus typed notification, reservation, Maib, and
  reservation-management helper payloads; remaining Deno lint debt is 70
  `no-explicit-any` findings outside `_shared/`.
- 2026-05-31 — STEP 9 cleanup. Removed all explicit `any` usage from the reservation
  lookup, manage-details, and guest cancellation Edge Function entrypoints; remaining
  Deno lint debt is 49 `no-explicit-any` findings outside those files.
- 2026-05-31 — STEP 10 cleanup. Removed all explicit `any` usage from the Maib callback
  and payment-creation Edge Function entrypoints with local payment, reservation,
  session, and query-builder types; remaining Deno lint debt is 21 `no-explicit-any`
  findings in the Step 11 entrypoints.
- 2026-05-31 — STEP 11 cleanup. Removed the final explicit `any` usage from
  `confirm-reservation-payment`, `expire-cash-reservations`, `send-reminders`, and
  `create-reservation`; `deno lint` now passes cleanly across all Edge Function source
  and tests.
- 2026-05-31 — STEP 10/11 plan-status reconciliation. Re-read the Maib and remaining
  type-cleanup files, re-ran the typecheck/lint/Deno tests plus the full `npm test`
  suite, and corrected stale `docs/plan.md` step-block statuses so the next actionable
  cleanup step is Step 12.
- 2026-05-31 — STEP 12 cleanup. Centralized Edge Function CORS in `_shared/cors.ts`,
  added the optional `ECOVILA_ALLOWED_ORIGINS` override, threaded request-aware CORS
  headers through JSON/error responses, and added Deno coverage for allowed, unknown, and
  env-configured origins.
- 2026-06-01 — STEP 13 cleanup. Changed staff-role authorization to validate bearer
  tokens through Supabase Auth before reading `app_metadata.role`, updated staff
  functions to await the async guard, added Deno coverage for forged role-claim
  rejection, and added `SUPABASE_ANON_KEY` to the Edge Function secret template/docs.
- 2026-06-01 — STEP 14 cleanup. Relocated the Supabase workspace and Node contract tests
  to root-level `supabase/` and `tests/`, updated path-sensitive docs/tests/scripts, and
  verified 171 Node tests, 36 Deno tests, `deno check`, `deno lint`, and no stale
  `docs/(tests|supabase)` references.
- 2026-06-01 — Production readiness audit. Performed a docs-only pre-production scan
  after Step 14: verified `npm test`, `deno lint`, `deno check`, `deno fmt --check`,
  local HTML references, local static HEAD checks, a secret-pattern scan, and
  `deno outdated`; `npm audit` could not run without a lockfile. Added
  `docs/production-readiness-audit.md`, opened B-8 through B-13 and S-7 through S-11,
  and extended `docs/plan.md` with Steps 15-18 for the remaining launch blockers.
- 2026-06-01 — STEP 15 cleanup. Added shared CRM HTML escaping via
  `EcoVilaCrmCalendar.escapeHtml`, escaped reservation names/phones/labels in calendar,
  pending-cash, sidebar search, and daily reception cards, rejected public guest names
  containing `<` or `>`, and added XSS regression coverage. Verified 173 Node tests, 36
  Deno tests, `deno check`, and `deno lint`.
- 2026-06-01 — STEP 16 cleanup. Replaced UUID-only confirmation status/extend/cancel
  actions with `id` + `manage` token links, added the `reservation-extend-cash` Edge
  Function, dropped the old anonymous confirmation RPC signatures in a new migration,
  and added regression coverage for bare-ID rejection and manage-token storage.
  Verified 175 Node tests, 37 Deno tests, `deno check`, and `deno lint`.
- 2026-06-02 — OFF-PLAN daily confirmed-only bug documentation (commit: 1a24c8a).
  Investigated `Situația zilnică`, reproduced that `loadDaily` renders paid, pending,
  and cancelled selected-date rows, documented B-14 plus future owner-gated Step 19, and
  updated production-readiness/project-overview status. No application code was changed.
- 2026-06-02 — OFF-PLAN B-14 daily confirmed-only fix (commit: fc5c3d6). Added a
  RED/GREEN daily reception regression for paid, pending, and cancelled selected-date
  rows; filtered `crm-daily.js` arrivals/departures to paid, non-cancelled reservations;
  marked B-14 and Step 19 fixed; verified 176 Node tests, 37 Deno tests, Deno lint, and
  Deno type-check.
- 2026-06-03 — OFF-PLAN SEO/AEO + conversion tracking implementation. Replaced the root
  maintenance homepage with the full Romanian landing page, added static `/ru/` and
  `/en/` homepages with self canonicals and reciprocal hreflang, inventoried the old
  PHP/DB ranking source, added `robots.txt`, `sitemap.xml`, `llms.txt`, `.htaccess`,
  and a Tophost upload-prep script, and drafted the full legacy PHP/query-string
  redirect map for owner confirmation before deployment.
  Upgraded cookie consent to category state, added public tracking config/browser
  tracking, added the JWT-protected `track-event` Edge Function and shared server-side
  tracking helper, stored shared event IDs/match parameters on reservations, and emitted
  server-side Purchase from Maib and staff cash confirmation flows. Also documented the
  out-of-scope SMS URL-query PII issue as B-15/S-12/Step 20. Verified 187 Node tests,
  38 Deno tests, `deno lint`, and Deno type-check.
- 2026-06-03 — OFF-PLAN SEO follow-up and publish prep. Restored the compact native
  language selector on `/`, `/ru/`, and `/en/`; removed public legacy pricing/access
  sections with dated hardcoded prices; kept approved 301 targets valid by moving
  `#despre` to the current intro section and adding a footer `#contact` anchor; added
  regression coverage that every approved redirect target resolves to a shipped page or
  root anchor. Added `docs/old-content-inventory.md`, ignored `Archive.zip` and the raw
  `docs/old php/` hosting backup because the backup contains retired credentials/server
  artifacts, and updated docs to match the owner-approved public content decision.
  Verified 188 Node tests, 38 Deno tests, and Tophost upload packaging.
- 2026-06-03 — OFF-PLAN four owner-reported fixes (no plan step advanced). (1) B-16:
  gated arrival reminders to 10:00 Europe/Chisinau via new `_shared/reminders.ts`
  (`shouldSendArrivalReminders`/`arrivalReminderTargetDate`) so the "see you tomorrow"
  SMS no longer fires at the UTC-midnight rollover (03:00 EEST); cron cadence unchanged.
  (2) B-17: `confirmare.js` now recovers `id`/`manage` from the
  `ecovila_pending_reservation` localStorage record after the Maib redirect, fixing the
  post-card-payment "Rezervarea nu a fost găsită" page without weakening the
  manage-token requirement. (3) B-18: the managed confirmation view shows the cash hold
  panel/timer only while pending, the card/success box only for card, and the cash
  office-only refund note (no MAIB policy or online-cancel) for cash. (4) B-19: wrapped
  the right-column panels in `.cf-panels` to remove the large desktop gap between the
  confirmed and manage panels. Added `_shared/reminders.ts` + `tests/reminders.test.ts`;
  logged ADR-019 (reminder gate) and ADR-020 (redirect recovery). Verified 188 Node +
  41 Deno tests, `deno lint`, `deno check`, `deno fmt --check`, and a live two-column
  preview of the confirmation page.
- 2026-06-03 — OFF-PLAN cookie banner redesign (no plan step advanced). Redesigned the
  consent banner across all 10 public pages (ro/ru/en) as a card with a cookie icon,
  title/subtitle, a full-width "Accept toate" action, and a "Setări cookie-uri | Doar
  esențiale" row; the necessary/analytics/marketing checkboxes + "Salvează opțiunile"
  now sit behind the settings toggle. Consent logic in `main.js` is unchanged — added
  only a `[data-cookie-settings]` reveal handler; rewrote `.cookie-banner*` styles in
  `css/main.css`; added `cookie.title`/`cookie.settings`/`cookie.necessary` keys and
  shortened `cookie.text` in `js/translations.js`. Logged ADR-021. Verified 188 Node +
  41 Deno tests and a live browser preview (collapsed + expanded, ro/ru, desktop +
  mobile) confirming Accept-all/Essential-only/custom save all still work.
- 2026-06-03 — OFF-PLAN footer payment logos (no plan step advanced). Added the
  accepted-payment logos (`assets/maib.png`, `mastercard.png`, `visa.png`) on white
  chips under the footer brand tagline across all 10 public footers, and shortened the
  `footer.tagline` copy from "...Orheiul Vechi, Moldova." to "...Orheiul Vechi." (ro/ru/en
  static defaults + translations). White chips keep each brand logo in its native colours
  and legible on the dark espresso footer; the EcoVila footer logo is unchanged. Added
  `.site-footer__payments`/`.site-footer__payment` CSS. Verified 188 Node + 41 Deno tests
  and a live footer preview (desktop + mobile).
- 2026-06-04 — OFF-PLAN stay-date pricing fix (no plan step advanced). Scheduled prices
  now apply by the night being booked instead of by the booking date. Previously
  `findPricingRow` in `js/pricing.js` selected the tier with `effective_from <= createdOn`
  (today), so a price scheduled for e.g. 2026-10-01 stayed dormant until the calendar
  reached that date — a guest booking in June for an October stay got the old rate.
  Reworked `findPricingRow` to choose the latest tier with `effective_from <= stayDate`
  (the night's own date), falling back to the earliest published tier for nights before
  any schedule (so early stays never error). `calculateStayPrice` now passes each night's
  date as `stayDate`; `admin/js/crm-sidebar.js` `calculateStaffTotal` does the same, so
  staff bookings and stay-extension supplements price per night too. A straddling stay is
  priced night-by-night (September nights old rate, October nights new rate). No DB/schema
  change — existing scheduled price rows apply as soon as the JS is deployed. Updated the
  scheduled-price test and added cases for the June-books-October scenario and the
  pre-schedule fallback in `tests/booking-core.test.mjs`. Verified 194 Node tests pass.
- 2026-06-08 — OFF-PLAN Finance one-day booked-villas detail (no plan step advanced).
  Added a Finance-only created-bookings detail for the case where exactly one day is
  selected and mode is `Încasări`: the revenue metrics still use `paid_at`, while a new
  list shows non-cancelled villas whose reservation rows were created on that selected
  day, including villa number, accommodation type, adult/child party, nights, stay
  dates, total, booked timestamp, and payment state. Added the
  `fetchFinanceBookedReservations` browser helper, kept rendering via DOM
  `textContent`, and added RED/GREEN Node coverage for the hooks and normalization
  behavior. Reviewed README, production-readiness, security, bugs, decisions, and
  conventions with no changes needed; updated overview, structure, the historical
  Finance spec/plan, history, and plan. Verified focused CRM tests, full `npm test`
  (194 Node + 41 Deno), `git diff --check`, and a localhost browser preview of the
  one-day `Încasări` layout.
- 2026-06-08 — OFF-PLAN CRM auth persistence included in publish scope. The same
  working tree also contained CRM auth-storage changes that pass a cookie-backed storage
  adapter into the Supabase browser client for `/admin` sessions, clear CRM auth cookies
  on invalid sessions/sign-out, and add Node coverage for the custom auth storage
  adapter. Included per owner instruction to commit unrelated modified files together.
- 2026-06-08 — OFF-PLAN Finance calendar Apply button fix. Fixed B-21: the Finance range
  calendar now applies a single clicked day by treating the missing draft end as the same
  selected day, so one-day `Încasări` reloads metrics and the booked-villas detail for
  that selected date. Added a click-path CRM regression test for the paid one-day flow.
  Also ran a repo-wide button/data-selector scan: static buttons all had handlers or
  native form/dialog behavior; scanner misses were dynamic controls wired at render time.
- 2026-06-08 — OFF-PLAN CRM delete confirmation and rolling calendar fix (no plan step
  advanced). Replaced the dashboard reservation delete typed-word gate (`sterge`) with
  two Romanian native confirmations. Kept paid card/MAIB CRM cancellation on the
  staff-only refund-first path before cancelling the booking group. Reworked the
  dashboard calendar to render a previous/current/next-month rolling window, extend that
  window near either horizontal scroll edge, update the month/year label from the visible
  scroll position, and restore horizontal scroll after reloads such as deletion. Added
  RED/GREEN CRM regression coverage for double confirmation, MAIB refund-before-cancel,
  second-confirmation abort, buffered calendar dates, visible-month labeling, and scroll
  restoration. Updated project-overview, project-structure, production-readiness, bugs,
  history, and plan; reviewed README, security, decisions, and conventions with no
  changes needed. Verified focused CRM tests, full `npm test` (200 Node + 41 Deno),
  `deno check`, `deno lint`, stale-hook grep, and localhost admin auth-gate browser
  smoke.
- 2026-06-11 — OFF-PLAN pre-launch payment-flow audit, fixes, and production deploy.
  Full-codebase read found three Criticals: B-23 client-controlled reservation price
  (no server recomputation), B-24 direct anon INSERT into `reservations` via RLS
  policy + grant, B-25 MAIB callback confirming bookings without amount
  reconciliation. Added the server-side pricing guard (`_shared/pricingGuard.ts` +
  `_shared/pricing.js`, byte-identical copy of `js/pricing.js` enforced by
  `tests/pricing-guard.test.mjs`), migration
  `20260611120000_revoke_public_reservation_insert.sql`, and callback amount
  verification (`getMaibCallbackAmount`; mismatches stay pending). Also fixed B-26
  (removed `TEST_SOLD_OUT_RANGES` scaffolding from `booking.js`), B-27 (holidays are
  recurring month-day rules — removed the date-range filter from the booking-page
  fetch), B-28 (pricing-load failure now blocks checkout instead of falling back to
  hardcoded prices), B-29 (MAIB session reuse now requires an exact amount match),
  B-30 (`.or()` filter injection in `maib-refund` → sequential `.eq()` lookups), and
  B-31 (CRM auth cookie gains `Secure`). Deployed to production via the Supabase CLI +
  management API: migration applied individually because the local/remote migration
  histories are drifted (ADR-023 — plain `db push` would re-run seed upserts and
  overwrite live prices); `create-reservation`, `maib-callback`, `maib-create-payment`,
  and `maib-refund` redeployed. Verified live: tampered total → 409, direct anon
  insert → 42501, correct total → created (test row deleted), callback rejects unsigned
  payloads. `npm test` → 205 Node + 48 Deno. Updated README, production-readiness,
  security, bugs, decisions, conventions, project-structure, plan, and the root
  `bugs.md` fix log; `dist/tophost/` rebuilt and awaiting upload. Owner still needs to
  rotate the Supabase access token shared during the deploy.
- 2026-06-12 — OFF-PLAN content move: location section landing → FAQ, multilingual FAQ
  schema. Removed the "Unde ne aflăm" (`#locatie`) section from all three landing pages
  (`index.html`, `en/index.html`, `ru/index.html`) at the owner's request — the landing
  retains its core location SEO via the LodgingBusiness schema (address/geo/areaServed),
  title/meta/OG, `intro.title`, `hero.place`, and footer, so impact is low. The unique
  nearby-attractions copy (`location.body2`) was relocated to `intrebari-frecvente.html`
  as a new Q&A `faq.q11`/`faq.a11` (RO/RU/EN added to `js/translations.js`), in both the
  visible `.faq-list` (now 11 items) and the FAQPage JSON-LD. Converted that JSON-LD from
  a single RO `FAQPage` into an `@graph` of three nodes (`#faq-ro`, `#faq-ru`, `#faq-en`),
  each `inLanguage`-tagged with the full 11-question set (ADR-024 — interim on a single
  URL; ideal is a per-language URL split per ADR-016). Removed the now-orphaned
  `location.*` keys (kicker/title/body1/body2/faq) from all three locales. Verified on the
  local static server: landing section order is hero→despre→spa→… with no `#locatie`,
  the new FAQ item renders and translates across RO/EN/RU, the JSON-LD parses to 3
  FAQPage nodes × 11 Q&As, `node --check js/translations.js` passes, and no console
  errors on either page. `dist/tophost/` not yet rebuilt; change still awaits the tophost
  upload to go live. Updated decisions (ADR-024 + open question) and history.
- 2026-06-12 — Responsive/UI fixes: desktop breakpoint, mobile footer, villa-modal CTA.
  Three CSS-only fixes (`css/main.css`, `css/booking.css`), no markup or JS changes.
  (1) Lowered the desktop→mobile collapse breakpoint from `max-width: 1120px` to
  `900px` in `main.css` — 11" laptops (often <1120 CSS px) were dropping to the
  single-column "mobile" layout; verified the intro/showcase/footer grids stay
  two-column at 1024px and still collapse at 880px. (2) Fixed the footer rendering
  off-centre on mobile: `.site-footer__grid` is a `.section-inner` (centred via
  `margin: 0 auto`), but the ≤900px override forced `margin-inline: 0`, left-aligning
  the 343px grid and leaving a ~32px dead gap on the right — changed it to
  `margin-inline: auto` so the footer centres (16px each side) across the 700–900px
  range. (3) Made the villa-details modal "Rezervă acum →" CTA visible: the button
  (already wired to navigate to `rezervari.html` and `position: sticky`) used
  `var(--booking-green)` for background/border, but that custom property is defined only
  under `.booking-page` (the reservations page), not on the landing pages — so on the
  landing modal the declaration was invalid and the button rendered transparent with
  white text (invisible on the white modal). Added a literal fallback
  `var(--booking-green, #5F7A3A)` so it renders solid green everywhere; applies to all
  three landing pages (RO/EN/RU) since they share the markup and load `booking.css`.
  Verified all three fixes in the browser preview at desktop and mobile widths.
  `dist/tophost/` not yet rebuilt; awaits the tophost upload to go live.
- 2026-06-12 — Included-facilities section + reusable detail modal + landing CTAs.
  Added a new "Totul este inclus" section below the villa cards on `rezervari.html`:
  four long, alternating editorial cards — SPA, Mese All-Inclusive, Locație & Natură,
  Distracție pentru copii — each with title/short summary/"Vezi mai mult" CTA and a
  media strip (2 photos on desktop, 1 on mobile). Cards pull published photos from the
  DB by section slug (`spa`, `restaurant-food`, `territory`, `playground`) with local SVG
  fallbacks; added `assets/photos/playground/{slide,swings,sandbox}.svg` placeholders
  since that section had no local art. The "Vezi mai mult" CTA opens a detail modal that
  reuses the existing `booking-modal`/`booking-details-gallery`/`booking-check-list`
  styles (gallery + description + highlights). New module `js/facilities.js` owns the
  cards, modal, i18n and language/photo reactivity; `js/booking.js` now publishes the
  fetched photo library via `window.EcoVilaPhotoLibrary` + a `ecovila:photolibrary`
  event so facilities reuse it with no second fetch. Added `facilities.*` strings
  (RO/RU/EN) to `js/translations.js`. Also on `rezervari.html`: removed the old
  accommodation lead line and changed the no-dates stay-summary to
  "Vezi mai jos facilitățile incluse ↓".
  SPA card carries a warm "all pools heated · min. 30°C*" trust cue in two forms — a
  floating chip on the card media and a compact banner in the detail modal — with the
  asterisk tying to the `*Piscină rece (12°C)` highlight (the deliberate cold-plunge
  exception). Copy for the Locație card (now "10 minutes from Orheiul Vechi", forest,
  wine, all-inclusive/SPA highlights) and the Distracție-copii card (now honest to the
  real offer: a big outdoor playground, an indoor playground, and free play on the
  grounds — dropped the invented kids' menu / activities) was rewritten in all three
  locales. Refactored `js/facilities.js` so the detail modal works standalone (the cards
  list is optional, modal required), exposing `window.EcoVilaFacilities.open(id)` and
  binding any `[data-facility-open]` trigger. Wired the same detail view into the
  landing: `index.html` `#spa` and `#restaurant` sections got CTAs ("Descoperă zona SPA",
  "Vezi ce este inclus") plus the facility modal markup and the `facilities.js` include;
  `js/main.js` now also publishes the photo library + event; `css/main.css` adds CTA
  spacing and a light button treatment scoped to the dark restaurant hero
  (`.image-hero__cta .editorial-button`); `showcase.spa.cta`/`showcase.restaurant.cta`
  added (RO/RU/EN). Hero title tweak: RO dropped "din Moldova" → "Un refugiu
  all-inclusive în inima pădurii"; RU rewritten to "All-Inclusive отдых в глубинке леса";
  EN left untouched. All facility-card layouts, both modals, the heat cue, the landing
  CTAs, and the hero/copy changes were verified in the browser preview across desktop,
  mobile, and RO/RU/EN. Note: the four facility photo sections must be published in the
  CRM (uploads default to `draft`) before real photos replace the placeholders.
  `dist/tophost/` not yet rebuilt; change awaits the tophost upload to go live.
- 2026-06-12 — Pop-up photo carousel rebuild (ADR-025). Replaced the three duplicated
  modal-gallery implementations (`main.js`, `booking.js`, `facilities.js`) with one
  shared module, `js/gallery.js`: a scroll-snap track with native touch swipe + mouse
  drag, arrows that clamp/disable at the ends, a "n / N" counter chip (dots removed),
  a synced thumbnail strip, and document-level arrow-key paging while the pop-up is
  visible. Photos render `object-fit: contain` in a 3:2 stage (4:3 mobile) over a
  blurred cover backdrop, and clicking a photo (or the expand button) opens a shared
  photo-only fullscreen lightbox (swipe, counter, arrows, Escape closes only the
  lightbox, index syncs back to the carousel). Gallery markup in `index.html`,
  `en/index.html`, `ru/index.html`, `rezervari.html`, and `site.html` collapsed to a
  single mount `<div>`; all five pages include `js/gallery.js`; `gallery.*` i18n keys
  added (RO/RU/EN). Root cause of the "cropped/zoomed, especially portrait" photos was
  server-side, not CSS: the Supabase `full` variant used `resize:'cover'` 1800×1200, so
  portraits arrived pre-cropped to landscape — changed to `1800×1800 resize:'contain'`
  in `js/supabase.js` (other variants keep `cover` for fixed-crop boxes). Verified live
  in the preview: portraits now arrive 1200×1800 and render uncropped in both carousel
  and lightbox; desktop + 375px mobile, RO/EN, both modals, `rezervari.html` flow.
  Tests asserting the old markup/transforms updated (`booking-page`, `landing`,
  `supabase-wiring`); only the pre-existing availability-lead failure remains (flagged
  as a separate task). `dist/tophost/` regenerated; still awaits the tophost upload.
- 2026-08-27 — OFF-PLAN standalone payment links in CRM (ADR-106). Implemented standalone,
  single-use payment links independent of reservations (for deposits, event advances, and
  off-platform charges; no booking/room inventory, no guest booking notifications, no `Purchase`
  tracking event). Diana mints links from a new Diana-only CRM tab ("Linkuri de plată") with
  amount in integer MDL, rail (MIA or card MAIB, immutable per link), optional 120-char label,
  and optional expiry (`Fără expirare` / 1h / 3h / 8h), then shares `https://ecovila.md/plata.html?p=<uuid>`.
  Provider sessions are minted lazily on "Plătește" (`payment-link-public` action `start`) with
  claim-before-mint attempt rows (`claim_payment_link_attempt`) keyed to MAIB `orderId`. Callbacks
  and client polling re-read MAIB authoritatively (`GET /v2/checkouts/{id}` for card,
  `GET /v2/mia/payments?orderId=` for MIA) and settle atomically via `settle_payment_link_attempt` RPC;
  captured money always wins, settling late captures as paid under `manual_review`. Staff portal
  refunds are recorded (*Marchează ca restituit*) without moving money, ensuring Finance net figures
  remain accurate. Finance folds net link income (`paid_amount − refunded_amount`) into `onlineTotal`
  and `commercialTotal` in `Încasări` mode only, with an Online sub-line and a dedicated "Plăți din linkuri"
  block, preserving reservation-only metrics (`occupiedNights`, `roomTypeTotals`, `paidBookings`, and average
  booking value). Added `plata.html` (`noindex`, no analytics), `js/plata.js`, `css/payment-link.css`,
  `admin/js/crm-payment-links.js`, `_shared/paymentLinks.ts`, `payment-link-admin`, `payment-link-public`,
  and migration `20260826120000_payment_links.sql` (Diana-only SELECT RLS, no client write policies,
  service-role-only `SECURITY INVOKER` RPCs with `search_path = ''`). Added B-33 (Finance UTC vs Europe/Chisinau
  binning). Verified with `npm run test:node` (412 passing) and `npm run test:deno` (186 passing); nothing
  deployed or pushed yet.
- 2026-08-27 — OFF-PLAN accommodation-type moves + optional difference bill
  (ADR-107; no plan step advanced). Diana can move a single-villa card across types by
  drag, or select one row and a free target in the reservation dialog for multi-villa
  bookings. The move can atomically insert an optional hand-typed ADR-106 MIA/card link;
  the per-move guest SMS is opt-in and defaults off. Added
  `20260827120000_payment_link_reservation_binding.sql`, the Diana-only
  `reservation-accommodation-move` Edge Function, bound-link effective totals in the
  calendar/dialog/Daily/Finance, cancellation-trigger revocation plus manual-refund
  warnings/guest copy/staff alerts, a mixed-room-type add-guests guard, and fail-closed
  money displays. Fixed two ADR-106 defects: recorded refunds are now monotonic and
  `payment_links` is published to `supabase_realtime`. Logged B-34/B-35 as pre-existing,
  deliberately unfixed Daily/Finance defects. A final two-lens QA round added six fixes:
  a database trigger (`prevent_repricing_with_accommodation_difference`) enforcing the
  repricing ban server-side; move RPC locking of prior links to prevent double billing
  when a provider attempt is live; optimistic room-type re-reading before inserting
  pending add-guests changes; strict `paid_amount` verification (missing/invalid values fail
  closed with pessimistic copy + staff alert); fetching cancellation bound-link refunds
  strictly by `reservation_id` (so legacy ungrouped bookings are not dropped); and move
  dialog indication of unverified effective prices. Logged B-36 for pre-existing fail-open
  Finance refund reads. Verified `npm test` (426 Node + 202 Deno), clean Deno lint/format,
  `?v=2026082702`, and regenerated `dist/tophost/`. Nothing committed or deployed;
  ADR-106's migration remains the hard first prerequisite.
- **2026-08-27 — ADR-107 follow-up (B-37).** Live CRM showed `Total neverificat` on every calendar card. Root cause measured against prod: the bound-link read sent every visible reservation id in one PostgREST `in.(...)` URL filter — 600 ids answered 200, 900 ids (~33KB) answered 400 — so the read threw and the fail-closed display fired everywhere. Both bound-link reads now chunk at 200 ids per request. Also corrected the display: the unverified state no longer badges every card or relabels totals; it stays on the write path (repricing refused) and in the cancel/move warnings. `npm test` → 427 Node + 202 Deno; token `?v=2026082703`; `dist/tophost` regenerated; frontend-only, needs a TopHost re-upload.
- **2026-08-27 — ADR-108 reservation dialog regrouped.** Owner-requested UX pass on the reservation popup under a no-new-text/no-new-buttons constraint, planned with Gemini. Deleted the stale repricing hint; moved payment status and the total into a header row; reordered fields to follow a phone call and paired name/phone; put the two rare operations side by side under one divider (full width when opened, via `:has()` with a stacking fallback); moved the `data-refund-full-override` checkbox next to the cancellation controls and onto the existing `.crm-check` row, fixing a layout bug where `.crm-field`'s grid rendered it above its own label; gave the danger zone its own tinted panel. No JS, no behaviour and no `data-*` hook changed. Verified by measuring the real markup against the real stylesheet in a browser. `npm test` → 427 Node + 202 Deno; token `?v=2026082704`; frontend-only.
- **2026-08-27 — ADR-109 calendar loading overlay.** The calendar now shows a spinner while it loads. Armed on a 250 ms delay so the frequent realtime reloads never strobe it, except on first paint where it shows at once; only the newest load clears it, so an out-of-order reload cannot dismiss a live spinner. Needed a `.crm-calendar-viewport` wrapper because `.crm-calendar` is the scroll container. `pointer-events: none` so a reload never swallows a click; `aria-busy` instead of visible text; reduced-motion slows rather than freezes it. `npm test` → 428 Node + 202 Deno; frontend-only.
- **2026-08-27 — ADR-110 MIA links stop looking like card payments.** `plata.html`'s pre-payment screen is shown for both rails and carried the maib/Mastercard/Visa marks plus a `Plătește cu cardul` button even for a MIA link — an instant bank transfer. Brand block and button now follow the rail, reusing the existing `payLink.miaButton` string (no new copy); the i18n key is swapped along with the text so a language switch cannot restore the card wording. Also fixed the failed-start path, which restored the label only for the card rail. `npm test` → 430 Node + 202 Deno; frontend-only.
- **2026-08-27 (session close) — ADR-105/106/107 fully live; ADR-108/109/110 uploaded.** TopHost upload verified on the live host by CONTENT, not just by the `?v=` stamp: the stale repricing line is gone (0 hits), the spinner markup and calendar viewport are present, the regrouped dialog header and `.crm-check` refund row are present, the MIA brand block is on `plata.html`, the served `crm-dashboard.js` carries the loader delay and no longer carries the per-card `Total neverificat` badge, and the served `js/supabase.js` carries the B-37 id chunking. Migration ledger aligned; backend untouched since the function deploy; working tree clean and pushed (2c74b5d). Outstanding: nothing has been paid through a payment link and no cross-type move has been billed with real money yet; B-34/B-35/B-36 remain open.
- **2026-08-31 — ADR-111 guest dossier, flag markers and returning-guest alert (OFF-PLAN, not deployed).** Owner asked for persistent notes about customers (past ones included), an email when a noted customer books again, a colour + exclamation marker on the calendar, and the same signal in both halves of Situația zilnică. Planned with Codex and Gemini proposing independently and then attacking the merged plan; their findings changed the design in several load-bearing ways. New `public.guest_notes` (append-only, immutable bodies, no DELETE grant for any role, forced authorship and forced archive metadata via triggers), `public.guest_flag_exclusions` seeded with the office phone and mailbox, and the `public.guest_flag_markers` view (`security_invoker`). Identity is phone OR email, per the owner. The alert is a NEW per-minute cron function `send-guest-flag-alerts` rather than a hook in `create-reservation`: that keeps Resend out of the synchronous checkout path (where a hang can strand a committed booking), catches staff-created bookings (a direct table insert), and is the only shape that can actually retry. Recipient-missing, failed-attempt and stable-owner guards each close a specific hole found in review. Frontend: badge + composed inset ring on calendar cards, an `Istoric client` panel in the reservation dialog, an inline flagged pill on both Daily lists, an opt-in "save to the guest's history" checkbox on checkout, and a flag strip in the add-reservation form. Fixed B-38 (a live data-loss bug: opening a past reservation from search and saving wiped party size, child ages and notes) and logged B-39 (`review_request` missing from the repo's event-type constraint). Verified by browser measurement against the real stylesheet; `npm test` → 440 Node + 214 Deno; token `?v=2026083101`; `dist/tophost` regenerated. **Nothing applied, deployed or scheduled** — awaiting owner sign-off.
- **2026-08-31 (deploy) — ADR-111 backend LIVE; B-39 repaired in production.** Preflight found more than the expected drift: `review_request` was absent from the LIVE `notification_events` CHECK as well as the repo's, `notification_events` held zero such rows, and the review-request cron had run 8,160 times reporting success while sending nothing — the function catches each guest's failure into `console.error` and still answers 200. 552 booking groups went un-emailed between 2026-06-24 and 2026-08-30. Owner chose to let review requests resume from the next evening's checkouts and to have a catch-up proposal worked out separately rather than mailing the 552. Applied `20260831120000` + `20260831123000`, repaired history, redeployed all 31 Edge Functions, scheduled `ecovila-guest-flag-alerts`, and confirmed it fires. Post-deploy probing then caught a real gap: Supabase's default privileges had already given service_role `DELETE` on the new table, which a narrower GRANT does not take back — `20260831130000` revokes it, so only `postgres` can hard-delete a guest note. Trigger invariants probed live inside a self-rolling-back block (forged author overwritten; `body` and `guest_phone` updates both 42501) with nothing persisted. Merged and pushed to main. Remaining: the owner's manual TopHost upload of `?v=2026083101`.
- **2026-08-31 — B-39 catch-up built, dry-run verified, one live test sent (no bulk send yet).** Owner chose: last 30 days, one email per person, ~4 days of pacing, complainers excluded, live test first. Added the disposable `backfill-review-requests` function (dry-run / test / send modes, never scheduled) plus `selection.ts` and 5 Deno tests. It reuses the live `selectReviewRequestGroups` rather than restating eligibility, so it can only mail people the real flow would have mailed. The dry run reported 144 against an independent SQL count of 145 — the gap was a genuine defect, not arithmetic: complaints were excluded per booking, so someone who complained about one stay could still be asked to review another. Now excluded per person, with a regression test; both counts agree at 144. One live test email delivered to the owner's address, rendered from a real recipient but recording nothing, so that guest still receives their own copy. `npm test` → 440 Node + 219 Deno. **Nothing sent to guests.**
- **2026-08-31 — B-39 catch-up run 1 sent (36), remaining 108 paced by a bounded cron.** Owner approved the test email and asked for the rest to run without hand-holding. Run 1: 36 sent, 0 failed, verified in the database (36 `review_request` rows, all `sent`, all tagged `backfill`). Added `20260831140000_review_backfill_cron.sql` — `'0 10 1-4 9 *'`, i.e. 10:00 UTC on 1-4 September and then never again. Three runs clear the backlog and the fourth is a deliberate spare that should return `{"sent":0}`. Bounded on purpose: an open-ended daily job would keep calling a finished function forever. No double-send risk against the live 18:30 flow — both dedup on the booking group's stable owner id, and the windows do not overlap. **To delete when done: the function, the `ecovila-review-backfill` job, and its migration.**
- **2026-08-31 — full QA pass on the session's work (Gemini frontend + Codex modules + live probing).** Six defects found and fixed, all against already-deployed code. Most important: the earlier deploy probe ran as `postgres`, which BYPASSES RLS, so the policies had never actually been tested — re-probed with real staff JWT claims and confirmed Angela cannot forge authorship (her claimed `created_by_role='diana'` stored as `angela`) and cannot archive (0 rows, because RLS denies an UPDATE by row count rather than by raising, which an exception-based probe would have misread as success). Fixed B-40 (backfill treated `reserved`/`failed` review events as delivered and silently retired those guests; complainers resolved only inside the window; unpaginated reads truncating silently — now fail loudly) and B-41 (dossier severity pills signalled state by colour alone, focus outline 1.27:1 → 5.35:1). Removed `_preview/` which an over-broad `git add -A` had committed. Verified the 36 sent emails: 37 events, 37 distinct people, 0 duplicates, 0 complainers — and the 37th proved B-39's fix end-to-end, being the live flow's first send in ten weeks. `npm test` → 440 Node + 220 Deno. Accepted-and-documented rather than fixed: the at-least-once send window, mutable-email dedup, staggered-checkout group splitting (0 of 285 groups affected), and the 100-row previous-stay bound.
- **2026-09-30 — OFF-PLAN performance batch review and documentation (ADR-114/115/116).** Applied the independent CRM review: corrected Romanian quote copy, guarded a detached dashboard alert, sanitized forbidden/invalid same-tab hashes, Photos and Pricing load once on first open and keep unsaved edits across tab switches, and covered tab dispatch, deep links, debounce deferral and all month navigation controls. `npm run test:node` passed without failures. Documented the 2026-09-28/29 read-only database measurements, owner-chosen bookkeeping TRUNCATE and maintenance jobs, RLS InitPlan migration and rollback, lazy CRM, B-44/B-45 fixes and latent B-46, with the sign-off deploy order. Five clock-dependent Deno fixture-date failures are owned by a separate session. Asset token `?v=2026092901`; `dist/tophost` regenerated from final code. Reviewed and updated README, project-overview, project-structure, project-history, production-readiness-audit, security, bugs, decisions, conventions and plan; checked AGENTS and its workflow needed no change. Step 17 remains TODO. **Status:** written, NOT applied / NOT uploaded yet; no network, database, deploy or commit action was performed.
- **2026-09-30 (deploy) — ADR-114 & ADR-115 LIVE in production; ADR-116 pending TopHost upload.** Rollout executed for the performance batch:
  - **ADR-114 (LIVE, commit 4d5b018 on main):** Runbook executed 09:33–09:43 Europe/Chisinau. Preflights: 2 failed timer replies found and saved before truncating (05:40 UTC pg_net DNS timeout; 06:27 UTC HTTP 503 SUPABASE_EDGE_RUNTIME_SERVICE_DEGRADED — platform blips, covered by the next minute's run); 0 replies older than 7 h; no holds expiring within 15 min. Truncated bookkeeping heaps: `net._http_response` 338 MB → 144 kB; `cron.job_run_details` 1,453 MB → 144 kB (~1.8 GB reclaimed). Cron kept logging every job 'succeeded'; pg_net kept writing fresh replies. Migration `20260929120000` applied via `supabase db query --linked -f` and recorded with `supabase migration repair --status applied 20260929120000 --linked`; jobs 12 `ecovila-prune-cron-history`, 13 `ecovila-vacuum-cron-history`, 14 `ecovila-vacuum-pgnet-responses` active; `ecovila-review-backfill` removed. First scheduled `vacuum (analyze) net._http_response` ran 07:07 UTC and succeeded (~50 ms). The daily prune/vacuum of cron history first runs 03:17 / 03:27 UTC on 2026-10-01. One Block 2 attempt failed before connecting because this machine briefly lost DNS for `api.supabase.com` (nothing reached the database; retry succeeded). Measured after: data disk utilisation 0.2% (was saturated), 0 reads/s, CPU iowait 0.2%; pg_net cleanup ~0.01 ms per call with 0 blocks read (was ~110 s and ~291 MB per call); guest booking availability RPC 0.13 s on first call (was 2.31 s). Marked B-44 Fixed — LIVE 2026-09-30.
  - **ADR-115 (LIVE at 09:54 Europe/Chisinau):** Migration `20260929130000` applied on the first attempt (no lock timeout), recorded with `supabase migration repair --status applied 20260929130000 --linked`. Post-checks: the same 32 policies exist; no public policy calls the helper unwrapped; no command/role/clause change; the 3 `storage.objects` policies are unchanged. Per-role visibility probe (anon, diana, angela, unrelated authenticated role, 19 tables, rolled back) identical to the pre-migration baseline except `crm_daily_statuses` 2,870 → 2,885 for both staff roles, confirmed by a direct count to be live data written between the two probes. Calendar page as Diana: first run in a new session 1.9 ms planning + 25.2 ms execution (was 381 ms + 3,935 ms on 2026-09-28); warm 24.6 ms (was 50 ms); plan now a sequential scan with the role check as an InitPlan (~234 buffers instead of 2,454).
  - **ADR-116 (still pending):** The owner uploads `dist/tophost` (`?v=2026092901`) to TopHost manually; then content-verify on the live host with a cache-buster; B-45 stays pending upload.
- **2026-09-30 (upload) — ADR-116 FULLY LIVE in production (performance batch ADR-114/115/116 complete).** The owner uploaded `dist/tophost` (`?v=2026092901`) to TopHost. Content-verified on the live host with cache-busters: all 60 shipped HTML/JS/CSS files are byte-identical (SHA-256) to `dist/tophost` (`site.html` intentionally skipped — it 301-redirects to `/`); `admin/dashboard.html` carries 18 references to `?v=2026092901` and none to the old token. In a real browser the live CRM ran the new code (a `#finance` deep link redirected cleanly to login with no console errors) and the live booking page loaded with no console errors; its own availability loader fetched 573 blocks in 226 ms (2.31 s first call on 2026-09-28). B-45 marked Fixed — LIVE 2026-09-30.
- **2026-09-30 — OFF-PLAN test clock independence (B-47, B-48, ADR-117).** Replaced clock-sensitive payment-link and guest-cancellation fixtures with dates derived from one `Date.now()` capture, pinned two CRM pricing tests through `EcoVilaPricing.todayISO`, and asserted both time-gated MAIB checkout lookups ran. Fixed pre-existing Deno formatting and unused-import findings; five `backfill-review-requests/index.ts` type errors remain open for the B-39 deletion follow-up. `npm test` → both suites passing; shifted-clock runs hourly over 48 h, daily from −60 to +400 days, and at +1,000, +3,650 and +27,000 days → 0 failures. Updated README, production-readiness-audit, bugs, decisions, conventions, plan and project-history; reviewed AGENTS, project-overview, project-structure and security with no change needed; Step 17 remains TODO. Committed and pushed to main; test-only, nothing to deploy.
- **2026-09-30 — OFF-PLAN Deno suite concurrency (B-49, ADR-118).** Guarded `reservation-cancel`'s `Deno.serve` with `import.meta.main` (one line; the handler wrapper is unchanged), so importing it in a test no longer binds port 8000; main-module OPTIONS and GET responses matched before and after. Before the guard, one run in each of three concurrent pairs failed with `AddrInUse`; after it, five pairs passed 10/10, four concurrent runs passed 4/4, and the suite passed 232/232 without network permission. An import-graph audit found no other test-imported listener; the 27 unguarded entrypoints that no test imports stay unchanged. `npm test` → both suites passing. Updated README, production-readiness-audit, bugs, decisions, conventions, plan and project-history; reviewed AGENTS, project-overview, project-structure and security with no change needed; Step 17 remains TODO. On 2026-10-01 the owner signed off, chose to drop `--allow-net` from the Deno test task in the same change (a missing guard now fails every single run), and declined a contract test; committed and pushed to main. Not deployed: the change rides the next routine `reservation-cancel` redeploy, followed by a live preflight check.
- **2026-10-01 — OFF-PLAN docs consistency (ADR-106/107 deploy status).** The final cross-check of B-49 found current-state docs still calling ADR-106/107 undeployed, although both have been fully live since 2026-08-27. Corrected project-overview, the README's 2026-08-27 rollout-gate note, the readiness audit's ADR-107 addendum and its Payment integrity row; the row keeps its Green locally rating by owner decision. Facts only; no code changed. Left for a later pass: the ADR-111 heading in `docs/security.md` still says "not yet deployed" although its backend went live on 2026-08-31. Committed; nothing to deploy.
- **2026-10-01 — OFF-PLAN docs consistency (ADR-111 heading).** At the owner's request, corrected the ADR-111 heading in `docs/security.md` from "not yet deployed" to "backend live since 2026-08-31", per ADR-111's deploy status in `docs/decisions.md`; this closes the leftover noted in the previous entry. Facts only; no code changed. Committed and pushed to main; nothing to deploy.
- **2026-11-10 — ADR-119 SPA CRM role (migration LIVE; `admin/` upload pending).** Created third CRM role `spa` (`spa@crm.ecovila.local`) restricted to Ștergare and Probleme tabs. Migration `20261110120000_crm_spa_role.sql` applied live via `supabase db query --linked -f` and ledger repaired (`20261110120000` applied). Rolled-back probe verified 8 SPA policies (reads rooms, towels, complaints, failures; towel upsert; complaint solve as self; blocks reservations, guest notes, payment links, photos, pricing). `admin/` upload pending.
- **2026-11-12/13 — Incident B-50 resolution, owner decisions, and ADR-120 pricing periods implementation (OFF-PLAN).**
  - **Incident B-50:** on 2026-11-11 evening (Chisinau time 20:06–22:58), a receptionist entered seasonal pricing for 28.02–08.03.2027 in the old Prețuri editor by saving one `effective_from` per day, believing each save priced only that specific day. Because `pricing_tiers` had no end dates, no delete mechanism, and the UI always displayed today's prices, the high-season tariffs (adult 1500 weekday / 1800 weekend / 1250 2+ nights, kid 650) took effect for every night from 08.03.2027 onward indefinitely (guests can book 210 days ahead). On 2026-11-12, with owner approval, the lead inserted six rows effective 2027-03-09 (copy of 2027-01-16 standard: 1300 / 1550 weekend / 1100 2+ nights, kid 600), and verified it with `js/pricing.js` against live rows. No booking was affected (all bookings with nights in 2027 were staff-created before 11.11). Undo: delete rows effective 2027-03-09. Logged as B-50 (High) — data fixed 2026-11-12; root cause addressed by ADR-120 (pending).
  - **Owner decisions (2026-11-12):** (a) "3–8 March" means nights 3..8 inclusive, last departure 9 March; (b) after a special period ends, the CURRENT standard resumes (not a frozen copy); (c) the 28 February–8 March 2027 schedule stays exactly as staff entered it (imported deterministically as five adjacent special periods spanning 2027-02-28–2027-03-08; staff may merge them later in new UI); (d) SQL is tested locally with PGlite 0.5.12 (scratchpad, not a repo dependency) plus one rolled-back prod dry run after sign-off.
  - **ADR-120 database architecture:** created `public.pricing_periods` (base permanent vs temporary up to 366 nights; native range GiST exclusion constraint preventing overlapping active temporary periods), `public.pricing_period_rates` (6 rates: nights_tier 1|2|3 × day_type weekday|holiday; adult_price 1..100000, kid_price 0..100000), `public.pricing_schedule_state` (single-row revision tracking), `public.pricing_schedule_log` (audit log). All RLS-enabled, NO policies, privileges revoked from `public`, `anon`, `authenticated`. `public.pricing_tiers` becomes a COMPILED PROJECTION of periods for dates >= the Europe/Chisinau business day (`cutoff` = `(clock_timestamp() at time zone 'Europe/Chisinau')::date`); rows with `effective_from < cutoff` are immutable history. Engine `js/pricing.js`, `_shared/pricing.js`, and all Edge Functions remain UNCHANGED. Direct DML on `pricing_tiers` revoked from `anon` and `authenticated`; dropped policy "CRM staff can manage pricing_tiers"; created SELECT-only policy "CRM staff can read pricing_tiers" for `diana` and `angela`. Angela's hidden direct write to `pricing_tiers` (kept in ADR-056) is removed as a side effect (single writer required). Added constraint `pricing_tiers_adult_price_positive` (adult_price > 0). Added two Diana-only SECURITY DEFINER RPCs: `pricing_schedule_snapshot` and `pricing_schedule_apply` (with optimistic revision, cutoff, holidays digest, divergence guard, and dry-run rollback via sentinel SQLSTATE `PDRY1`). Deterministic migration import verified with exact per-date equivalence assertion. Rollback runbook: `supabase/ops/20261113_pricing_periods_rollback.sql`.
  - **ADR-120 CRM UI rewrite:** replaced raw editor and old Program view with sub-views "Perioade", "Verifică un sejur", "Sărbători anuale". Period saves and archives require a dry-run review before confirmation; holiday additions and deletions execute directly without review. Review displays changed rates and a positive count of overlapping, non-cancelled reservation rows when available; a failed count shows an unavailable message and does not block confirmation. Added split/end controls for ongoing periods; stay quote checker using `calculateStayPrice`; cross-tab refresh within the same browser profile via `ecovila:pricing-changed` and `BroadcastChannel('ecovila-pricing')`, with hidden dashboards deferred until activation. Admin asset token stamped `?v=2026111301` (public pages unchanged).
  - **Review fixes:** conflict details open the conflicting period ("Deschide perioada"); another-tab changes reload the snapshot; one pricing change triggers at most one dashboard reload; review shows only changed cells as "old → new"; single-night periods show one date; Romanian plural/"de" counts and the 1 March eve "28 februarie (29 în anii bisecți)" were corrected, along with dialog scrolling/sticky footer, AA contrast and focus rings in `css/crm.css`.
  - **Process:** Codex (gpt-6.1-sol) hit its usage cap at ~17:00, and Gemini (agy) stopped responding, hanging even on a one-line prompt. The review fix pass waited for the Codex reset at 20:00. Codex then implemented the JS fixes, cross-reviewed by a fresh Codex instance plus the lead; Gemini remained unavailable.
  - **Testing & review:** `npm run test:node`: 544 tests, all passing. Separate opt-in PGlite SQL suite `tests/sql/pricing-periods.sql-test.mjs` (runs with `PGLITE_MODULE`): 16 scenarios, all passing. Review uncovered pre-existing latent bugs B-51 (checkout 409 error copy & stale quote refresh), B-52 (CRM add-reservation stale cached tiers across devices or browser profiles), and B-53 (1000-row unpaged ascending read truncation risk in `fetchPricingTiers`).
  - **Production dry run:** PASSED on production 2026-11-12 (owner signed off on the code): the migration ran inside a rolled-back transaction; the import produced 1 standard + 6 special periods with zero mismatched nights through 2028-01-01; snapshot, dry run and an in-transaction apply worked as `diana` (revision 1→2, prices 30.04–02.05.2027 changed, standard resumed 03.05); `angela`, `spa` and direct `pricing_tiers` writes were refused (42501). Production was verified byte-identical afterwards (126 rows, same checksum, old policies, no new objects, migration not in the ledger).
  - **Status:** code written; migration APPLIED to production 2026-11-12 23:03 (Chisinau) after the owner's go-ahead, recorded with `migration repair` (live DB verified: 126 price rows unchanged, 7 periods, revision 1, no divergence, public reads and quotes unchanged, anon writes refused); admin/ + css/crm.css upload to TopHost PENDING (6 files differ from live: admin/dashboard.html, admin/index.html, admin/js/crm-app.js, admin/js/crm-dashboard.js, admin/js/crm-pricing.js, css/crm.css). Until it lands, the old CRM price editor cannot save (safe refusal). Deploy order: owner sign-off → prod rolled-back dry run → apply migration `20261113120000` via `db query --linked -f` and repair ledger → upload `css/crm.css` and `admin/` (shipping ADR-119 + ADR-120 frontends together) → Diana CRM reload and dry-run smoke test. Manual SQL must never write `pricing_tiers` directly.
- **2026-11-25 — B-54 MAIB refund error recorded as success; data repaired; ADR-121 fix written (OFF-PLAN, not deployed).** A guest's 2,564 MDL MIA refund (Romanenco, cancelled from the CRM on 2026-11-24) showed as done in the CRM, but maibmerchants still showed the payment Paid. MAIB had answered the refund with HTTP 2xx and `{"errors":[{"errorCode":"maib.common-2",...}]}` (no `ok`, no `result`); every MAIB helper only failed on `body.ok === false`, and the refund interpreter counted an empty status as completed, so the row became `succeeded`, the payment `refunded`, and the retry cron never looked again. A sweep of all 46 refund rows found one more (Mititelu, 5,522 MDL, 2026-10-12), which the owner had already refunded by hand in the portal. The owner reports the portal no longer allows refunds, so the API is now the only route. With approval, Romanenco's two rows were backed up and reset in one guarded transaction, the owner pressed "Eliberează acum", and MAIB answered `Created` (refundId `381fac97…`). ADR-121 then fixed the code: one fail-closed reader for all eight MAIB calls (strict for refunds), refund success only on explicit evidence, failed attempts keep MAIB's answer and count the attempt again (lost since ADR-105's status-only claim), and the claim never re-opens a settled row. Planned and QA'd with Gemini 4 Hydrogen (XHigh); Codex was unavailable. Logged pre-existing B-55 (silent difference-refund retries), B-56 (`maib-refund` preflight) and B-57 (guest sees MAIB's 5xx text on `plata.html`). `npm test` → 544 Node + 251 Deno. Owner signed off on 2026-11-26; committed to main (deployment recorded in ADR-121).
- **2026-11-26 (deploy) — ADR-121 LIVE in production.** After the owner's sign-off, committed `8cbf825` (ADR-121 code + docs only; the uncommitted ADR-119/120 work was left out by staging HEAD-based doc versions, and the staged tree passed 491 Node + 251 Deno on its own). Confirmed no drift first (live `maib-refund` = HEAD byte for byte; live `reservation-cancel` = HEAD minus ADR-118's guard), then redeployed the 14 functions that bundle `_shared/maib.ts`/`refunds.ts` at 22:05 UTC. Every version went up by one with `verify_jwt` unchanged, the live bundle matches the commit, and the no-money smoke probes and CORS preflights all passed (details in ADR-121's DEPLOY STATUS). ADR-118's guard went live with `reservation-cancel` v35.
- **2026-11-28 — SMS-flow review; ADR-122 fixes written (OFF-PLAN, not deployed).** A code review of every SMS sender found eight bugs (B-58–B-65). Highest impact: after a CRM partial cancellation of a group's lowest villa, the later full cancellation reused that villa as notification owner, collided on `(reservation_id, 'reservation_cancelled')` and silently skipped the guest's SMS; the OTP attempt counter could be raced; a card/MIA payment confirmation or cash-expiry SMS that failed once was never sent again; cancellation notices were marked `sent` even when the SMS failed. Fix: one shared claim/retry path (`dispatchImmediateNotificationOnce`, email-delivered tracking so retries send only the SMS), a retry sweep in `expire-cash-reservations`, compare-and-swap OTP attempts, partial-cancel rows excluded from the full-cancel owner pick, CRM warnings when the guest SMS did not go out, explicit sms.md error-body detection, a 10:00–21:00 reminder window, Chișinău-date lookups and corrected RU segment bounds. 545 Node + 261 Deno tests pass; no migration. Live checks could not be run (no database access from the session).
