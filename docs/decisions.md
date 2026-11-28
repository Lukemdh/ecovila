# Architectural Decision Log — EcoVila

Lightweight log so future sessions don't re-litigate settled choices. Append new
decisions at the bottom with a date. Entries marked **(reconstructed)** were inferred
from code/history during the Phase 0 audit, not from a contemporaneous decision record.

---

### ADR-001 — Vanilla HTML/CSS/JS, no framework, no build step (reconstructed)
- **Date:** project inception (2026-05).
- **Decision:** the public site and CRM are hand-written HTML/CSS/JS with no bundler,
  transpiler, or framework.
- **Why:** the production host is tophost.md, shared cPanel hosting with no Node.js
  runtime; files must deploy as-is (`docs/ECOVILA_PROJECT_BRIEF.md`, "Critical note on
  hosting").
- **Consequence:** shared JS uses a UMD-style wrapper so the same files run in the
  browser and under `node:test`. Any proposal to add a build step must be logged as a
  new ADR and weighed against the hosting constraint.

### ADR-002 — All server-side logic in Supabase Edge Functions (reconstructed)
- **Date:** 2026-05 (Step 7 onward).
- **Decision:** SMS, email, payment callbacks, refunds, cash-expiry, reminders, and all
  privileged writes run in Deno/TypeScript Edge Functions, not on the host.
- **Why:** no server runtime on tophost.md; the browser talks to Supabase directly.
- **Consequence:** the service-role key lives only in Edge Function secrets; the browser
  uses the anon key + RLS.

### ADR-003 — Supabase as the single backend (DB + Auth + Storage + Functions) (reconstructed)
- **Date:** 2026-05 (Step 2).
- **Decision:** Postgres with RLS for data + role-based access (`anon`, `diana`,
  `angela`); Supabase Auth for staff login; Storage for CRM photos.
- **Consequence:** access control is enforced by RLS policies (foundation migration),
  not application code; the anon key is safe to ship.

### ADR-004 — Online payment rail chosen by phone country code (reconstructed)
- **Date:** 2026-05-18.
- **Decision:** Moldovan (`+373`) numbers use Maib **MIA**; all other numbers use Maib
  hosted **card** Checkout (`js/checkout.js:80`).
- **Why:** MIA is a Moldova-local instant-payment rail; international guests need card.

### ADR-005 — Idempotent, lifecycle-tracked notifications (reconstructed)
- **Date:** 2026-05-17.
- **Decision:** notification events are reserved before dispatch, retries use atomic
  claims, and delivery lifecycle (pending/sent/failed/abandoned) is tracked in the DB.
- **Why:** avoid duplicate or lost SMS/email across cron retries and concurrent
  invocations (see the 2026-05-17 commit sequence and Deno tests).

### ADR-006 — Root homepage is the full Romanian landing page
- **Date:** reconstructed 2026-05-17; superseded by owner approval on 2026-06-03.
- **Decision:** `index.html` now serves the full Romanian landing page at `/`. The old
  "în curând" maintenance page must not be live at root. `site.html` remains only as a
  local transition/source artifact and is redirected to `/`.
- **Why:** the old one-page site ranked organically; launch must protect rankings by
  keeping real content at the root canonical URL.
- **Consequence:** tests now assert the full Romanian homepage at `index.html`;
  `scripts/prepare-tophost-upload.mjs` excludes `site.html` from production upload.

### ADR-007 — Documentation-first / contract tests (reconstructed)
- **Date:** throughout.
- **Decision:** many tests assert that files contain specific structures/copy (contract
  tests), alongside true unit tests of `pricing.js` and the Edge Function helpers.
- **Consequence:** moving or renaming files/markup can break tests by design; update
  tests deliberately, and keep `docs/` consistent (the Definition of Done).

### ADR-008 — Guest online cancellation window vs. staff refund authority
- **Date:** 2026-05-31. **Amended 2026-06-13 by ADR-035** (advance window 7 → 20 days).
- **Decision:** guest-facing online cancellation is available only when there are at
  least 7 calendar days before arrival (**now 20 — see ADR-035**), or when the
  reservation was created less than 2
  hours ago. Cash-paid reservations are not cancelled or reimbursed online; they direct
  guests to the EcoVila office. Diana-initiated CRM cancellation of paid Maib bookings
  may refund through the staff-only `maib-refund` function regardless of the public guest
  window.
- **Why:** the public self-service flow should match the current business policy and
  avoid online cash reimbursement, while staff need an override path for operational
  cancellations.
- **Consequence:** the policy is enforced server-side in both `reservation-cancel` and
  the latest `cancel_reservation_by_token` RPC; browser UI only mirrors the rule.

### ADR-009 — Root package manifest is scripts-only
- **Date:** 2026-05-31.
- **Decision:** add a minimal root `package.json` to expose `npm test`,
  `npm run test:node`, and `npm run test:deno`, with no dependencies, dev dependencies,
  build script, or install requirement.
- **Why:** the repository has two test suites in different runtimes; one root command
  lowers onboarding friction while preserving ADR-001's no-build/static-hosting
  constraint.
- **Consequence:** `npm test` is the canonical full local verification command for the
  frontend contract suite plus Deno Edge Function tests. New scripts must remain
  tooling-only unless a future ADR explicitly changes the no-build posture.

### ADR-010 — Keep unreferenced legacy media assets
- **Date:** 2026-05-31.
- **Decision:** keep `ecovilavideo.mp4`, `ecovilavideo-web.mp4`, and
  `assets/logo_small.png` in the repository even though scoped reference checks find no
  current HTML/JS/CSS usage.
- **Why:** owner explicitly declined Step 6 removal.
- **Consequence:** these files are considered owner-retained assets, not active cleanup
  targets. Do not remove them in later sessions unless the owner explicitly reverses
  this decision.

### ADR-011 — Centralize Edge Function CORS allowlist
- **Date:** 2026-05-31.
- **Decision:** all Supabase Edge Function CORS responses use `_shared/cors.ts`, which
  defaults to the known EcoVila origins and can be overridden with comma-separated
  `ECOVILA_ALLOWED_ORIGINS`.
- **Why:** per-function allowlists left most functions on `Access-Control-Allow-Origin:
  *`; a single helper keeps booking, checkout, CRM, cron, and payment responses aligned.
- **Consequence:** preflight and JSON/error responses must receive the request context
  so allowed origins are echoed precisely. Unknown origins receive no permissive CORS
  origin header.

### ADR-012 — Staff role checks verify tokens locally
- **Date:** 2026-06-01.
- **Decision:** `requireStaffRole` validates the bearer token through Supabase Auth
  (`auth.getUser`) before reading `app_metadata.role`, even though staff functions also
  keep `verify_jwt = true` in `supabase/config.toml`.
- **Why:** relying only on the Edge Function gateway made role checks forgeable if a
  future config change accidentally disabled `verify_jwt` on a staff function. Auth
  validation uses the existing Supabase JS dependency and avoids adding a JWT library.
- **Consequence:** staff-only Edge Functions require `SUPABASE_ANON_KEY` in their
  server-side environment in addition to `SUPABASE_URL`; call sites must `await
  requireStaffRole(...)`.

### ADR-013 — Supabase backend and Node tests live at repo root
- **Date:** 2026-06-01.
- **Decision:** move the Supabase workspace to root-level `supabase/` and the Node
  contract suite to root-level `tests/`; keep `docs/` documentation-only.
- **Why:** this matches Supabase CLI conventions, removes the B-6 onboarding surprise,
  and lets root `package.json` scripts point at conventional locations.
- **Consequence:** path-sensitive tests, package scripts, `.claude` command permissions,
  and documentation must use the root-level paths. Historical planning records were
  mechanically updated to the new locations so future grep-based audits do not revive
  the old layout.

### ADR-014 — CRM reservation text is escaped at the shared calendar boundary
- **Date:** 2026-06-01.
- **Decision:** use `EcoVilaCrmCalendar.escapeHtml` as the shared CRM escaping helper for
  reservation text that still renders through string templates, and reject public guest
  names containing raw `<` or `>` before storage.
- **Why:** the CRM has several compact card/list renderers that still use `innerHTML`
  for markup. A single shared helper keeps calendar cards, pending-cash cards, sidebar
  search results, and daily reception cards aligned without introducing a frontend build
  step or a new dependency.
- **Consequence:** new CRM renderers must treat reservation names, phones, labels, dates,
  and data attributes as untrusted. Prefer DOM nodes plus `textContent` when practical;
  otherwise call the shared helper before template insertion.

### ADR-015 — Confirmation actions use immediate manage tokens
- **Date:** 2026-06-01.
- **Decision:** checkout creates a hashed manage-token row at reservation creation time
  and gives the plaintext token only to the guest-facing redirect/payment flow.
  Confirmation URLs use `confirmare.html?id=<reservation_id>&manage=<token>`, and the
  confirmation page rejects bare reservation IDs.
- **Why:** this preserves the existing cash countdown and card-payment polling UX while
  removing the old reservation-UUID-only bearer link. Requiring phone verification before
  every confirmation action would add friction immediately after checkout; separate
  signed action tokens would duplicate the existing hashed manage-token model.
- **Consequence:** all private confirmation-page reads/actions go through token-backed
  Edge Functions (`reservation-manage-details`, `reservation-extend-cash`,
  `reservation-cancel`). Booking lookup by SMS code remains the fallback for guests who
  need a fresh manage token later.

### ADR-016 — Multilingual homepage URLs are static per-language URLs
- **Date:** 2026-06-03.
- **Decision:** Romanian stays canonical at `/`; Russian is `/ru/`; English is `/en/`.
  Do not create a served Romanian `/ro/` duplicate. If `/ro/` ever exists, it should be
  a 301 to `/`, not a canonicalized duplicate.
- **Why:** ranking protection comes first, and the previous single-URL JS i18n model was
  not a clear crawlable language architecture.
- **Consequence:** each localized homepage has a self canonical plus reciprocal
  hreflang cluster (`ro`, `ru`, `en`, `x-default`). Language switcher links Romanian
  directly to `/`.

### ADR-017 — Consent-gated server-side conversion tracking
- **Date:** 2026-06-03.
- **Decision:** consent state is one shared category object
  (`necessary` / `analytics` / `marketing`). Meta Pixel, Meta CAPI, Google tag, and
  Google Ads conversion upload are gated by marketing consent. Purchase is emitted
  server-side from both card (`maib-callback`) and cash
  (`confirm-reservation-payment`) confirmation paths with `currency: MDL`, deduped by
  the same `tracking_event_id` used by the browser event.
- **Why:** secrets cannot live in browser code, and browser/server events need dedupe to
  avoid double-counted conversions.
- **Consequence:** public code only contains public IDs in `js/tracking-config.js`;
  provider tokens stay in Supabase Edge Function env vars. Reservation rows store the
  event ID and browser match parameters needed for server-side dispatch.

### ADR-018 — Raw old hosting backup stays local-only
- **Date:** 2026-06-03.
- **Decision:** ignore `Archive.zip` and `docs/old php/`; commit only the sanitized
  `docs/old-content-inventory.md` summary of former PHP/DB content and URL targets.
- **Why:** the raw backup includes retired database credentials, WordPress salts,
  cPanel/mail/SSL artifacts, and large media folders. Ranking protection needs the
  content inventory and redirect map, not unsanitized server material in Git history.
- **Consequence:** future agents should use the inventory doc for committed context. If
  raw old-source files need to be committed later, they require a separate sanitization
  pass and owner approval.

### ADR-019 — Arrival reminders are gated to 10:00 Europe/Chisinau in-function
- **Date:** 2026-06-03.
- **Decision:** hold the daily "see you tomorrow" arrival reminder until the local
  business hour (Europe/Chisinau) reaches 10:00, enforced inside `send-reminders`
  (`_shared/reminders.ts`), rather than changing the external cron cadence or adding a
  `pg_cron` schedule. The cron keeps running ~every minute; the function returns early
  before 10:00 and `notification_events` dedup keeps the released batch single.
- **Why:** the reminder previously fired at the UTC-date rollover (03:00 EEST). The
  external scheduler is not in the repo, and the cash-expiry warning logic depends on the
  ~1-minute cadence, so the cadence must not change. Gating in-function is the smallest,
  testable, DST-aware fix and keeps the repo the source of truth. Avoids B-11's
  unresolved `pg_cron` assumption.
- **Consequence:** reminders go out at 10:00 local; late-created next-day bookings are
  reminded on the next tick after creation (still daytime). The threshold is a single
  constant (`ARRIVAL_REMINDER_LOCAL_HOUR`).

### ADR-020 — Confirmation page recovers id/manage from localStorage after the Maib redirect
- **Date:** 2026-06-03.
- **Decision:** when the confirmation page URL lacks `id`/`manage` (the maib Checkout
  gateway does not preserve successUrl query params and appends its own
  `checkoutId`/`checkoutStatus`/`orderId`), `confirmare.js` recovers them from the
  `ecovila_pending_reservation` localStorage record that `checkout.js` writes before the
  payment redirect, matching maib's returned `orderId` against the stored
  `bookingGroupId` when present.
- **Why:** the manage-token requirement (ADR-015 / Step 16) must stay intact, so we keep
  requiring a valid token instead of relaxing the guard. The token already exists in the
  same browser's storage from checkout, so recovering it there is safe and needs no
  backend change or weaker auth. Robust to either maib behaviour (preserve or drop our
  params).
- **Consequence:** the URL guard `if (!reservationId || !manageToken)` remains, now with
  a storage fallback ahead of it. A stale confirmation link opened without params in a
  browser that still holds a different pending reservation is guarded by the `orderId`
  match.

### ADR-021 — Cookie banner redesign keeps the consent contract; categories sit behind a settings toggle
- **Date:** 2026-06-03.
- **Decision:** redesigned the cookie banner as a card (icon + title/subtitle, a
  full-width "Accept toate" primary action, and a "Setări cookie-uri | Doar esențiale"
  row). The necessary/analytics/marketing checkboxes + "Salvează opțiunile" are hidden in
  a `.cookie-banner__settings` panel revealed by the `data-cookie-settings` toggle. The
  consent logic in `main.js` is unchanged — the same `[data-cookie-choice]`
  (`accepted`/`essential`/`custom`) buttons and `[data-cookie-category]` checkboxes drive
  `consentFromChoice`/`saveConsent`; only an additive toggle handler was added.
- **Why:** the owner wanted a cleaner, less cluttered banner. Hiding the category
  checkboxes behind a settings affordance keeps the default surface simple while staying
  GDPR-appropriate — accept-all and reject-to-essential are both one click, and granular
  control is one click away (no pre-ticked non-essential categories).
- **Consequence:** the banner markup is duplicated across the 10 public HTML pages and
  must stay in sync; new `cookie.title`/`cookie.settings`/`cookie.necessary` translation
  keys exist and `cookie.text` is now a short subtitle. The settings toggle button must
  never carry `data-cookie-choice` (that attribute saves + closes the banner).

### ADR-022 — Server-side price recomputation rejects mismatches instead of silently correcting them
- **Date:** 2026-06-11.
- **Decision:** `create-reservation` now recomputes the authoritative booking total
  server-side (`_shared/pricingGuard.ts`) from database `rooms`, `pricing_tiers`, and
  `holidays`, using a byte-identical copy of the browser pricing module
  (`_shared/pricing.js` ≡ `js/pricing.js`, enforced by `tests/pricing-guard.test.mjs`).
  A client total that does not match is **rejected with HTTP 409** ("refresh and try
  again") rather than silently overwritten; on match, the per-room split is normalized
  server-side. The direct `anon` INSERT path into `reservations` was closed
  (`20260611120000_revoke_public_reservation_insert.sql`) so the Edge Function is the
  only public booking entry point. The MAIB callback additionally reconciles the captured
  amount against `maib_payments.amount` and leaves mismatched "paid" callbacks pending.
- **Why:** the displayed quote is a contract with the guest. Silently substituting a
  different (correct) total would charge guests an amount they never saw; rejecting
  forces the client to re-quote from fresh data. Duplicating the pricing module (instead
  of importing across the `supabase/functions` boundary) keeps Edge Function bundling
  simple; the byte-identity test makes the duplication safe.
- **Consequence:** any change to `js/pricing.js` must be copied to
  `supabase/functions/_shared/pricing.js` (the Node suite fails otherwise). Pricing data
  loads must include **all** holidays (recurring month-day semantics) — never
  date-range-filtered — or live quotes will 409 against the server. Client and server
  must stay deployed in step: Edge Functions first, static site promptly after.

### ADR-023 — Production migrations are applied individually; plain `supabase db push` is forbidden on this project
- **Date:** 2026-06-11.
- **Decision:** the remote `supabase_migrations.schema_migrations` history uses different
  version IDs than the local `supabase/migrations/` files (earlier changes were applied
  via the dashboard/MCP under their own timestamps). The 2026-06-11 revoke migration was
  therefore applied through the management API query endpoint and recorded manually in
  the remote history under its local version (`20260611120000`).
- **Why:** a plain `supabase db push` would treat all ~26 local files as unapplied and
  re-run them — including the foundation seed upserts, which would **overwrite live
  `pricing_tiers` values and reset `rooms.is_active`**.
- **Consequence:** until someone reconciles the histories with
  `supabase migration repair --status applied <version>` for each local file, new
  migrations must be applied individually (management API or psql) and inserted into
  `supabase_migrations.schema_migrations` by hand. This warning is also recorded in the
  root `bugs.md` deploy notes.

### ADR-024 — FAQ page carries a per-language `FAQPage` `@graph` on one URL (interim, pending split)
- **Date:** 2026-06-12.
- **Decision:** the "Unde ne aflăm" location section was removed from all three landing
  pages (`index.html`, `en/index.html`, `ru/index.html`) and its unique
  nearby-attractions copy relocated to `intrebari-frecvente.html` as a new Q&A
  (`faq.q11`/`faq.a11`, RO/RU/EN). The FAQ page's JSON-LD was converted from a single
  RO `FAQPage` into an `@graph` of three `FAQPage` nodes — `#faq-ro`, `#faq-ru`,
  `#faq-en`, each with its own `inLanguage` and the full 11-question set.
- **Why:** the landing keeps all core location signals (LodgingBusiness address/geo/
  areaServed, title/meta/OG, `intro.title`, `hero.place`, footer), so removing the prose
  section is low-impact; relocating the attractions copy into FAQPage schema is net-
  positive for GEO. A single mixed-language `FAQPage` would have contradicted the page's
  `inLanguage` declaration, so each language gets its own node.
- **Tension with ADR-016:** the homepage uses static per-language URLs (`/`, `/ru/`,
  `/en/`) precisely to avoid single-URL JS i18n. `intrebari-frecvente.html` is still a
  single URL with client-side i18n, so this `@graph` is an **interim** measure, not the
  target state. Google's textbook-ideal is to split the FAQ into per-language URLs with a
  reciprocal hreflang cluster, mirroring the homepage; when that split happens the schema
  should split with it (one `FAQPage` per URL) and the `@graph` collapses back to a
  single node per page.
- **Consequence:** the dead `location.*` i18n keys were removed from all three locales in
  `js/translations.js`. The FAQ page now has three FAQPage nodes on one URL — valid, and
  crawlers typically surface the node matching the user's language, but it is not the
  clean crawlable language architecture ADR-016 established for the homepage. Recorded as
  an open item below.

### ADR-025 — One shared swipeable pop-up carousel (`js/gallery.js`); `full` photo variant is never server-cropped
- **Date:** 2026-06-12.
- **Decision:** all detail pop-up galleries (accommodation modal on the landing pages and
  `rezervari.html`, facility modal everywhere) are rendered by a single new module,
  `js/gallery.js` (`window.EcoVilaGallery.attach(container)`), replacing three
  copy-pasted swap-the-`src` implementations in `main.js`, `booking.js`, and
  `facilities.js`. The carousel is a horizontal CSS scroll-snap track (native touch
  swipe; mouse drag-to-swipe added in JS) with arrows, a "n / N" counter chip (the dots
  were dropped), and a synced thumbnail strip. Photos render `object-fit: contain`
  inside a fixed 3:2 stage (4:3 on mobile) over a blurred `cover` backdrop of the same
  image, so portrait and landscape both display uncropped. Clicking a photo (or the
  expand button) opens a shared photo-only fullscreen lightbox singleton with its own
  swipe track, counter, arrows, and keyboard handling; Escape closes only the lightbox
  (capture-phase listener), and the lightbox position syncs back to the carousel on
  close. The static gallery markup in the five pages collapsed to one
  `<div data-...-gallery></div>` mount node.
- **Decision (transform):** the Supabase `full` photo variant changed from
  `1800×1200 resize:'cover'` to `1800×1800 resize:'contain'` in `js/supabase.js`. The
  other variants (`preview`/`wide`/`card`/`thumbnail`) intentionally keep `cover` — they
  feed fixed-crop boxes (cards, backdrops, thumbs) where filling is correct.
- **Why:** the pop-up photos rendered cropped/zoomed regardless of CSS because the
  storage render API was cropping server-side: every `full` URL returned exactly
  1800×1200, so portrait originals arrived pre-cropped to landscape and smaller photos
  were upscaled. No client-side `object-fit` can undo a server crop; the variant that
  feeds full-photo views must preserve the original aspect ratio.
- **Consequence:** portrait photos now arrive as e.g. 1200×1800 and are letterboxed, not
  cropped. The old cropped renders may persist in browser caches (variant URLs carry
  `cache-control: 31536000`), but the new URLs differ by query string so normal loads
  fetch fresh. `markImageOrientation`/`is-portrait` CSS hooks were removed from the
  modals (booking.js keeps orientation marking for stay-card images only). Two CSS
  gotchas are load-bearing: percentage `max-height` does not resolve inside grid `auto`
  tracks (slides are flex, the lightbox viewport is `position: absolute; inset: 0`), and
  scroll-index syncing uses a `setTimeout` debounce instead of `requestAnimationFrame`
  (rAF is suspended in hidden tabs). New `gallery.*` i18n keys exist in RO/RU/EN.

### ADR-026 — Photos are shrunk to WebP at the source; render transforms become an optimization, not the only line of defence
- **Date:** 2026-06-12.
- **Context:** every CRM photo was uploaded as its raw original — 4–14MB, 6000×4000
  JPEG/PNG phone shots — into the public `ecovila-photos` bucket. The frontend leans on
  Supabase's `/render/image/` endpoint (variant params in `js/supabase.js`
  `PHOTO_VARIANTS`) to resize on the fly, which was assumed unavailable on the project's
  plan. On inspection that endpoint does return `200` and transforms, but it still fetches
  the multi-MB original as its source, and any transform outage/quota would expose those
  originals directly.
- **Decision (upload):** `admin/js/crm-photos.js` now downscales each upload to 2000px on
  the long edge and re-encodes to WebP (q0.82) in the browser (`createImageBitmap` →
  canvas → `toBlob('image/webp')`, EXIF orientation baked in via `imageOrientation:
  'from-image'`) before it reaches storage. Animated GIFs and undecodable files pass
  through untouched. `uploadCrmPhoto` (`js/supabase.js`) forwards the `image/webp`
  content-type. 2000px keeps headroom above the 1800px `full` variant.
- **Decision (backfill):** `scripts/backfill-photos-webp.mjs` (needs `npm i --no-save
  sharp`; run with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) shrank all 83 existing
  objects **in place** — same path, same `.jpg`/`.png` name, bytes overwritten and
  `Content-Type` set to `image/webp`. ~480MB → a few MB. Done 2026-06-12 against the live
  bucket (83 shrunk, 0 failed).
- **Decision (priority):** the gallery's eager (current) carousel slide and lightbox photo
  get `fetchpriority="high"`; offscreen slides and the decorative blurred backdrop get
  `low` so they never outrank the visible photo (`js/gallery.js`).
- **Why in place, not renamed:** `publish_crm_photos()` regenerates published rows from
  drafts by copying `storage_path`, and the frontend builds every URL from
  `storage_path`. Overwriting the bytes leaves the publish flow, the DB rows, and the
  frontend untouched — Supabase serves by stored content-type, so a `.jpg`-named object
  full of WebP bytes renders correctly. The extension "lie" is cosmetic; new admin uploads
  use real `.webp` paths and will replace the legacy names as staff re-upload.
- **Consequence:** transforms now resize a ~150–500KB WebP instead of a 14MB original, and
  if transforms ever go away the originals are already small. The backfill is idempotent
  (already-WebP ≤2000px objects are skipped), so it is safe to re-run. Old big renders may
  persist in browser caches under `cache-control: 31536000`, but the site is still a
  pre-launch placeholder, so no warm cache exists yet. `sharp` is a dev-only, unsaved
  install (`node_modules/` is gitignored).
- **Related:** removed the hardcoded `fallbackPricingTiers` from `js/booking.js` in the
  same change — `state.pricingTiers` now starts empty so no guessed MDL prices can flash
  before the DB load resolves (reinforces ADR-022's "prices are never guessed" stance).

### ADR-027 — Confirmation is a celebration page; management moves to `gestionare.html`
- **Date:** 2026-06-12.
- **Decision:** the old `confirmare.html` mixed "your booking is confirmed" with cash
  timers and cancellation/refund controls. It is now split:
  - `confirmare.html` + `js/confirmare.js` is celebration-only: animated check-mark,
    "Rezervare confirmată!", a days-until-check-in countdown chip, the stay card
    (dates with 13:00/10:00 hours, nights, guests, total paid), the assigned room as a
    key-tag ("Cameră în Hotel #16"), an `.ics` calendar download, a Google Maps
    directions link, and the same included-facilities cards + photo modal as
    `rezervari.html` (reuses `facilities.js`/`gallery.js`/`booking.css`). Card returns
    from MAIB land here, show a processing panel, and the existing 5s status poll flips
    the page to the celebration when the callback marks the group paid; `payment=failed`
    and cancelled reservations get their own states.
  - `gestionare.html` + `js/gestionare.js` owns everything operational with the logic
    carried over unchanged from the old controller: cash hold countdown, one-time
    extension, pending-cash cancellation, online cancellation eligibility + refund
    notes, status badges, and the (previously missing) expired/cancelled overlay markup.
    When a reservation is paid it links back to the celebration page.
- **Routing:** cash checkouts redirect to `gestionare.html` (the booking is not
  confirmed yet); card checkouts and SMS/email "Vezi rezervarea" links keep pointing at
  `confirmare.html`, which redirects pending-cash reservations to `gestionare.html` so
  old links never strand a guest. Phone-lookup results on `rezervari.html` open
  `gestionare.html`. Both pages stay `noindex` and require `id` + `manage` token.
- **Why:** the post-payment moment should sell the anticipation ("can't wait!") and
  re-show everything the guest already paid for, while destructive actions live one
  deliberate click away instead of next to the confetti.

### ADR-028 — The repo is the source of truth for live Supabase; drift is repaired, not tolerated
- **Date:** 2026-06-12.
- **Context:** live checkout was completely broken because the live DB never received
  the `20260603090000_seo_tracking_foundation` migration (`tracking_*` columns), while
  the migration history table held ~26 auto-timestamped entries applied through other
  channels (dashboard/MCP) that didn't match the repo's files. Separately, the deployed
  `reservation-manage-details` Edge Function predated the repo's copy, so the cash
  countdown on the live confirmation page always showed `--:--`, and the
  `notification_events` check constraint was missing `guest_cancellation`, silently
  dropping guest cancellation SMS/emails.
- **Decision:** local migration files are the canonical history. The live history was
  aligned 1:1 via `supabase migration repair` (all local versions marked applied,
  duplicate/transient remote rows removed), the one remote-only migration worth keeping
  was pulled into the repo (`20260510195523_pg_cron_schedules.sql`), and all 15 Edge
  Functions were redeployed from the repo after the Deno suite passed. Targeted SQL goes
  through `supabase db query --linked`; plain `supabase db push` is safe again now that
  histories match and is the expected path for future migrations
  (`20260612160000_notification_guest_cancellation_event.sql` documents the constraint
  fix).
- **Consequence:** after adding a migration, verify it exists on live
  (`supabase migration list --linked`) instead of assuming some other channel applied
  it; Edge Functions deploy separately from DB migrations and must ship together with
  schema they depend on. (Update: the live MAIB cutover to production
  (`api.maibmerchants.md`) was completed 2026-06-13 — see ADR-041.)

### ADR-029 — Card holds expire 5 minutes after the first payment attempt and stay retryable until then
- **Date:** 2026-06-12.
- **Context:** card reservations are created `pending` and the guest is sent to MAIB.
  A declined card, or simply closing the gateway tab, used to be terminal: the
  `maib-callback` cancelled the reservation on a `failed`/`cancelled` result, so there
  was no way back, and the unconfirmed hold otherwise lingered for the old 15-minute
  session window — extended on every retry because each attempt re-stamped a fresh
  `now + 15min` deadline.
- **Decision:** a card hold lasts **5 minutes from the guest's first payment attempt**,
  and the guest can retry freely within that window:
  - **Window length + anchor.** `MAIB_PAYMENT_SESSION_MINUTES` drops 15 → 5
    (`_shared/maib.ts`). `maib-create-payment` reads the reservations' existing
    `payment_session_expires_at`: the first attempt stamps `now + 5min`, every later
    attempt **reuses that earliest deadline** instead of extending it, and a request
    after it has lapsed returns `410` rather than opening a doomed checkout. No new
    column and no cron change — the per-minute `ecovila-expire-maib-sessions` job
    (ADR via `20260527082000`) already cancels in-flight card holds once
    `payment_session_expires_at` passes, so it remains the single authority that
    releases the room.
  - **Retry stays open.** On a `failed`/`cancelled` callback, `maib-callback` marks
    only the `maib_payments` row terminal (which forces a fresh checkout on the next
    attempt, since `findReusablePayment` only reuses `created`/`pending` sessions) and
    **no longer touches the reservation** — it stays `pending` + `payment_in_progress`
    until the cron expires it. A `paid` callback still settles normally.
  - **Frontend.** `confirmare.html`/`js/confirmare.js` show a "Continuă plata" retry
    button on both the processing (closed-gateway) and failed panels; it rebuilds the
    `maib-create-payment` request from the pending-reservation blob, so checkout now
    persists `paymentRail` alongside it. The button is hidden when no matching pending
    context exists; on a lapsed window the status poll flips the page to cancelled.
- **UX:** card checkout no longer flashes "Rezervarea a fost creată. Se deschide pagina
  de plată." — the submit button stays in its "Se procesează…" loading state until the
  browser navigates to the gateway (cash still announces its redirect).
- **Why:** the guest gets the full five minutes to re-try a declined card or reopen a
  gateway they closed, without any single attempt locking the room indefinitely; an
  abandoned hold self-releases on a predictable timer.
- **Consequence:** clicking **Cancel** on the MAIB page no longer frees the room
  instantly — it is held and retryable until the 5-minute mark. Ships as Edge Functions
  only (`maib-create-payment`, `maib-callback`); the static `confirmare.html`/`js/*`
  must be uploaded together so the retry button and loading state match the backend.

### ADR-030 — A captured payment always wins against the expiry cron
- **Date:** 2026-06-12.
- **Context:** the expiry cron and the MAIB `paid` callback race in two directions.
  The cron selected expired holds and then cancelled them **by id only**, so a payment
  confirmed between its SELECT and UPDATE was flipped to cancelled. And a `paid`
  callback that arrived after the cron had already released the hold matched zero
  reservations: the guest was charged, the booking stayed cancelled, and only a
  `console.info` recorded it.
- **Decision:** the guest's money is the source of truth:
  - **Cron side.** Every cancellation UPDATE in `expire-cash-reservations`
    (`cash_expired`, `maib_session_expired`, `maib_payment_not_started`) re-asserts
    `payment_status = 'pending' and cancelled_at is null` inside the statement and
    notifies only the rows that actually flipped, so a mid-run payment can never be
    cancelled or emailed an expiry notice. `confirm-reservation-payment` carries the
    same guard.
  - **Callback side.** The `paid` branch of `maib-callback` updates with
    `.select('id')` and only notifies/tracks reservations that actually settled. If
    the cron already cancelled the hold (`maib_session_expired` /
    `maib_payment_not_started` — never guest or staff cancellations), the callback
    **reinstates** the booking group to `paid`; the `reservations_no_room_overlap`
    exclusion constraint rejects the reinstate if the room was rebooked, in which case
    the callback logs `manual refund required` via `console.error` and answers with
    `requiresManualReview: true`.
  - **Checkout side.** If `maib-create-payment` fails after the reservation rows
    exist, `js/checkout.js` no longer strands the guest on the checkout form (where a
    resubmit would collide with its own pending hold); it redirects to
    `confirmare.html`, whose status poll and ADR-029 retry button own recovery.
- **Why:** a charged card with no booking is the worst outcome the system can produce;
  every race now resolves toward "paid booking stands" with a loud, reviewable trail
  for the one unrecoverable case (room rebooked before the late payment landed).
- **Consequence:** ships as Edge Functions (`maib-callback`,
  `expire-cash-reservations`, `confirm-reservation-payment`) plus static `js/checkout.js`.

### ADR-031 — An in-flight payment attempt earns a one-minute grace before the cron frees the room
- **Date:** 2026-06-12.
- **Context:** ADR-029's hold is 5 minutes from the first attempt and the per-minute
  cron cancels the moment `payment_session_expires_at` passes. But a guest who clicks
  "Continuă plata" near the deadline is sent straight to the MAIB gateway, where card
  entry + 3-D Secure can take longer than the seconds left on the hold. The cron then
  cancels the room mid-payment; if the capture lands afterwards, ADR-030 reinstates it
  only when the room is still free, otherwise the guest is charged with no booking
  (`requiresManualReview`). The frontend retry button cannot prevent this — it navigates
  away to the gateway the instant the checkout session is created, so any button-level
  timer is invisible. The race is the cron's, so the grace has to be the cron's.
- **Decision:** `expire-cash-reservations` will not cancel an in-flight card hold whose
  booking group has a `created`/`pending` `maib_payments` row created within
  `ATTEMPT_GRACE_MINUTES` (1). It derives "recent attempt" from the existing
  `maib_payments.created_at` — **no new column, no migration** (keeps clear of the live
  DB migration drift). The grace is **bounded and un-chainable**: `maib-create-payment`
  already returns `410` for any attempt after the 5-minute hold, so no attempt timestamp
  can ever be newer than the hold deadline; the absolute maximum a room stays held is
  therefore ≈ hold + 1 minute (~6 minutes), after which the last attempt ages out of the
  window and the next cron tick frees it.
- **Why:** a guest actively on the gateway is not an abandoned room. The grace closes
  almost all of the window in which a captured payment can outrace the cron, and ADR-030's
  reinstate covers whatever slips past — together they drive the charged-but-no-room case
  toward zero while still self-releasing abandoned holds on a predictable timer.
- **Consequence:** the retry button keeps its existing on-click disable (it leaves for the
  gateway immediately, so no countdown is shown); the substance is server-side. Ships as a
  single Edge Function: `expire-cash-reservations`.

### ADR-032 — `gestionare.html` is a reservation console, not a reskinned checkout
- **Date:** 2026-06-13.
- **Context:** after ADR-027 split management onto `gestionare.html`, the page borrowed the
  checkout layout wholesale — the two-column `checkout-grid` with a read-only `co-summary`
  on the left and the status/action panels on the right. It worked but read like a payment
  form, not a place to *manage* a stay: the booking facts were buried in a labelled list,
  there was no "what you're getting" reassurance, and the visual hierarchy gave the price
  summary equal weight to the actions.
- **Decision:** rebuild the page body as a single-column **management console** while
  keeping `js/gestionare.js` and its entire data contract untouched. Top to bottom:
  1. a **stay-overview hero card** (`.gm-stay`) — the date range as a large serif headline
     with a "Sejurul tău" eyebrow, a tile grid for nights/guests/accommodation/room
     numbers, and the 13:00 check-in line;
  2. the existing **status/action panels** (cash-hold timer, card confirmation, online
     cancel/refund), unchanged in behaviour, merely rounded to match the console;
  3. **"Inclus în sejur"** — a new all-inclusive amenities grid rendered from the existing
     `accommodation.shared.facilities` translation array via a new `renderIncluded()` in
     `js/gestionare.js` (i18n-aware, re-rendered on language change inside the existing
     `renderManagedReservation` path);
  4. the **price** breakdown + total.
  Styling lives in a new `css/gestionare.css`; one new translation key
  `gestionare.included` is added in RO/RU/EN. Every `data-*` hook and `data-i18n` key the
  controller reads is preserved exactly once, so no JS state-handling changed.
- **Why:** the page's job is to make a guest feel "everything I need to manage this booking
  is right here, and I can see what's included." Leading with the stay facts and surfacing
  the all-inclusive package does that; descriptive prose was deliberately avoided because
  the section titles carry the meaning (only functionally-load-bearing copy — refund
  policy, hold-expiry warning, office hours — was kept).
- **Consequence:** purely presentational. The reused `.co-card` panels are rounded only
  within `.gm-console` scope, so `confirmare.html`/`anulare.html` are unaffected. No
  migration, no Edge Function, no change to the cash/card/refund flows.

---

### ADR-033 — Large villas bill a 4-adult floor, Friday→Saturday is a weekday, and the card is the continue CTA
- **Date:** 2026-06-13.
- **Context:** three booking-rule changes requested by the owner. (1) The large
  ("Căsuță Mare") villa was priced from a 3-adult minimum; it should bill from **4 adults**.
  (2) The premium ("weekend") rate applied to both the Friday→Saturday and Saturday→Sunday
  nights (`DEFAULT_PREMIUM_NEXT_DAYS = [6, 0]`); the Friday→Saturday night should bill as a
  normal weekday. (3) On `rezervari.html` the "De la" teaser could quote a premium night
  whenever the earliest opening landed on a weekend, and a separate bottom-right "Continuă"
  bar sat below the cards.
- **Decision:**
  1. **4-adult floor for large villas** — set `ROOM_TYPES.large.minimumAdults = 4` in
     `js/pricing.js`. The existing `calculateBillableGuests` child-promotion logic then
     fills empty adult slots with the oldest children before charging kid rates, so a party
     of 1–3 adults bills as 4 adults; 3 adults + 1 child and 2 adults + 2 children bill as
     4 adults; 3 adults + 2 children bill as 4 adults + 1 child. The CRM staff total
     (`admin/js/crm-sidebar.js`) reads `minimumAdults` from `ROOM_TYPES`, so a mixed
     small+large group now applies a combined 6-adult floor automatically.
  2. **Friday→Saturday is a weekday** — `DEFAULT_PREMIUM_NEXT_DAYS = [0]`, so a night is
     premium only when the next morning is a Sunday (the Saturday→Sunday night). Manual
     holidays still override regardless of weekday.
  3. **Weekday "De la" + per-card continue** — `calculateStayPrice` gained a `forceDayType`
     option; `js/booking.js` passes `'weekday'` for the pre-dates teaser so the headline
     price never reflects a premium night. Selecting a card flips its primary button to
     **"Continuă →"** (which routes to checkout); the standalone `.booking-continue-bar`
     and its CSS/animation were removed so no blank space is left below the cards.
- **Why:** the 4-adult floor and the Friday weekday rate are pricing-policy calls by the
  owner. Forcing the teaser to a weekday rate keeps the "from" price stable and honest
  (it can only rise with dates, never appear to drop). Folding continue into the card button
  removes a redundant, easy-to-miss control and a layout seam.
- **Consequence:** the server-side pricing guard recomputes totals from the byte-identical
  `supabase/functions/_shared/pricing.js`, so `js/pricing.js` was re-copied there and the
  `create-reservation` Edge Function **redeployed** (project `mckchrviaawdxtsfytut`) in the
  same change — client and server must agree or quotes 409. The static site must be uploaded
  to TopHost (`npm run prepare:tophost`) to close the window where the live front-end still
  quotes the old rules against the new guard. Tests in `tests/booking-core.test.mjs`,
  `tests/booking-page.test.mjs`, and `tests/admin-crm.test.mjs` were updated to the new
  floors/day-types; the node baseline of 11 maintenance-placeholder failures is unchanged.

---

### ADR-034 — Gallery thumbnails wrap under the photo; checkout phone pre-fills a deletable +373 that always keeps its +
- **Date:** 2026-06-13.
- **Context:** two owner-requested UX changes. (1) In every detail pop-up (accommodation
  and facility), the thumbnail strip under the main photo was a single horizontal row that
  scrolled left↔right (`overflow-x: auto`), so most photos were off-screen and hard to reach.
  The owner wanted all thumbnails visible at once, **under** the photo, like a booking site.
  (2) On `checkout.html` the phone field only carried `+373` as a placeholder; the owner
  wanted `+373` pre-written (but deletable), with a rule that the number always starts with `+`.
- **Decision:**
  1. **Wrapping thumbnail grid** — in `css/booking.css`, `.ev-gallery__thumbs` switched from
     `display: flex; overflow-x: auto` to `display: grid;
     grid-template-columns: repeat(auto-fill, minmax(76px, 1fr))` (64px on mobile). Every
     thumbnail stays visible, wrapping into as many rows as needed with no horizontal or
     vertical scroll. `.ev-gallery` reverted to its stacked grid (stage above, thumbs below).
     No JS change — clicking a thumb still jumps the carousel and the active one keeps its
     green border. Because `js/gallery.js` + `booking.css` are the one shared gallery
     component, the change is site-wide (`rezervari.html`, `site.html`, `confirmare.html`,
     `en/`, `ru/`).
  2. **Deletable +373 with enforced leading +** — `checkout.html` gained `value="+373"` on the
     phone input (placeholder kept). `js/checkout.js` added `enforcePhonePlus(phoneInput)`,
     run on every `input`: it strips any `+` and re-adds a single leading one
     (`rest ? '+'+rest : ''`), so the field can be cleared to empty (deletable) yet any typed
     content always begins with `+`; caret is kept at the end when editing there.
- **Why:** the wrapping grid matches the familiar booking-site pattern and makes every photo
  one tap away. Pre-filling `+373` saves the most common country code while staying editable;
  the leading-`+` rule keeps phones in the E.164 shape the `INTERNATIONAL_PHONE_PATTERN`
  validator and the MIA/card rail detection (`getPaymentRail`) already expect.
- **Consequence:** pre-filling `+373` means the default online payment rail now resolves to
  **MIA** instead of card on first load (it was `card` for an empty field), updating to the
  correct rail as soon as the guest types their real number. The prior test
  "keeps the checkout phone prefix as a placeholder instead of a submitted default" encoded
  the opposite decision and was rewritten in `tests/checkout.test.mjs` to assert the
  pre-filled value and the enforcement helper. Pure front-end change — no Edge Function or
  pricing-guard impact; the static site still needs a TopHost upload
  (`npm run prepare:tophost`) to go live. The node baseline of 11 maintenance-placeholder
  failures is unchanged.

### ADR-035 — Online cancellation advance window raised from 7 to 20 calendar days
- **Date:** 2026-06-13.
- **Context:** owner asked to lengthen the minimum free-cancellation lead time site-wide.
  ADR-008 set the guest online-cancellation advance window at **7** calendar days (with a
  2-hour post-booking grace). The number was hard-coded in three independent layers (client
  JS, the Edge Function shared module, and the `cancel_reservation_by_token` RPC) plus
  copy in three languages.
- **Decision:** the advance window is now **20** calendar days. The 2-hour creation-grace
  window and the cash-office rule (ADR-008) are unchanged.
  - **Server (source of truth):** `supabase/functions/_shared/reservationManage.ts` now
    exports `REFUND_ADVANCE_DAYS = 20` and uses it in `isRefundEligible` /
    `refundEligibilityReason`; `reservation-cancel/index.ts` mirrors the wording. A new
    migration `20260613090000_cancellation_advance_window_20_days.sql` redefines
    `cancel_reservation_by_token` with `v_days_until_arrival >= 20`. Per ADR-028 the prior
    applied migration (`20260531083527`) was left untouched and superseded by a new one.
  - **Client mirror:** `js/anulare.js` (`>= 20`) and all refund-policy copy in
    `js/translations.js` (RO/RU/EN), `anulare.html`, `termeni-conditii.html`,
    `gestionare.html`, and the confirmation email line in `_shared/notifications.ts`
    (`Anulare 20 zile+`).
  - **New checkout reassurance note:** `checkout.html` gained a subtle, muted, centered
    line under the submit button (`checkout.cancellationNote`, class `.co-policy-note`)
    phrased as a *benefit* — "Flexible plans: free online cancellation if at least 20 days
    remain before your arrival date" — so the longer window reads as flexibility rather
    than a restriction.
- **Why:** business policy change requested by the owner; surfacing it positively at
  checkout sets expectations up front without depressing conversion.
- **Consequence:** only two Edge Functions actually exercise the changed behaviour —
  `reservation-cancel` (eligibility guard) and `confirm-reservation-payment` (the
  confirmation email) — and both were redeployed via the CLI; the migration was pushed with
  `supabase db push`. Other importers of the shared module use unrelated exports and were
  left as-is. Tests were rebased to 20-day fixtures (`reservation-manage.test.ts`,
  `reservations.test.ts`, `anulare.test.mjs`, `legal-pages.test.mjs`); the Deno suite is
  48/48 green and the node baseline of 11 maintenance-placeholder failures is unchanged.
  The static front-end still needs a TopHost upload (`npm run prepare:tophost`) to go live;
  the backend (DB + functions) is already deployed.

### ADR-036 — Booking-confirmation SMS: parenthesized stay window, full-letter months, RU as 2 segments
- **Date:** 2026-06-13.
- **Context:** owner supplied a target layout for the confirmation SMS — the check-in/out
  hours should sit in parentheses next to each date (`27 Septembrie 2026 (13.00) - 28
  Septembrie 2026 (10.00)`) rather than as trailing `, 13.00`/`, 10.00`. The Romanian
  message was the reference; English shared the same long structure, and Russian had been
  deliberately squeezed into one UCS-2 segment using abbreviated months (`сен`).
- **Decision:** all three languages in `bookingConfirmationSms()`
  (`supabase/functions/_shared/notifications.ts`) now use the `{date} (13.00) - {date}
  (10.00)` layout with **full-letter month names**. Russian was allowed to grow to **two
  SMS segments** so it can carry the full sentence (`Ваша бронь подтверждена: … Доступ на
  территорию: после 13.00. Ждём вас!`, ~121 UCS-2 chars), dropping the abbreviated-month
  path for confirmations. RO/EN stay within a single GSM-7 segment (≤135 chars). The
  abbreviated-month helper is retained because the **cancellation** SMS still uses it.
- **Why:** owner-requested copy/format change for clarity and brand voice.
- **Consequence:** test assertions in `reservations.test.ts` were rebased to the new
  strings (RU `maxLength` raised to 140). Four importers of the shared module
  (`confirm-reservation-payment`, `send-reminders`, `expire-cash-reservations`,
  `reservation-cancel`) were redeployed via the CLI.

### ADR-037 — Card-payment confirmation SMS was a stale inline duplicate
- **Date:** 2026-06-13.
- **Context:** after ADR-036 a real card booking still produced the **old** SMS. Root
  cause: `maib-callback/index.ts` (the maib payment callback, the path card-payers take —
  *not* `confirm-reservation-payment`) carried its **own** `confirmationSms()` copy with the
  pre-ADR-036 comma layout, and it injected **raw ISO dates** (`2026-09-27`) because it
  never called the shared date formatter.
- **Decision:** delete the inline `confirmationSms()` and call the now-exported canonical
  `bookingConfirmationSms()` from `_shared/notifications.ts`, so the cash and card paths
  share one template and date formatter.
- **Why:** a single source of truth prevents the two confirmation paths from drifting; the
  duplicate is exactly what made ADR-036 look like it had no effect.
- **Consequence:** `bookingConfirmationSms` is now `export`ed (no behaviour change for the
  four functions already redeployed under ADR-036). `maib-callback` was redeployed via the
  CLI. A genuine end-to-end test still requires a real card booking on ecovila.md (or a
  staff-authenticated `send-sms` call) — the SMS provider token and staff JWT are not
  available outside the deployed environment.

### ADR-038 — Automated email sends from noreply@, replies routed to rezervari@ via Reply-To
- **Date:** 2026-06-13.
- **Context:** the `ecovila.md` domain was being verified on Resend so transactional mail
  (booking confirmations, cash-expiry reminders, cancellations) sends authenticated. With
  25 villas the owner did not want to lose a hand-written reply in a flood of automated
  mail, so automated mail should carry a distinct `noreply@` identity while guest replies
  still land in the monitored `rezervari@ecovila.md` inbox.
- **Decision:**
  - `RESEND_FROM_EMAIL` set to `noreply@ecovila.md` (rendered as `EcoVila <noreply@…>` by
    `sendEmail`). Any `@ecovila.md` address works once the domain is verified — Resend
    verifies the domain, not the mailbox.
  - `sendEmail` (`_shared/providers.ts`) now adds a `reply_to` field when the new optional
    `RESEND_REPLY_TO` secret is set; it is set to `rezervari@ecovila.md`. Reply-To is used
    instead of relying on inbound forwarding because it routes replies directly from the
    guest's mail client regardless of MX/forwarder state.
  - A cPanel forwarder `noreply@ecovila.md → rezervari@ecovila.md` is configured as a
    belt-and-suspenders for mail manually addressed to noreply@.
- **Why:** keeps the sending identity clearly automated without orphaning replies; Reply-To
  is more robust than inbound forwarding and needs no inbound mail plumbing.
- **Consequence:** six email-sending functions were redeployed (`confirm-reservation-payment`,
  `send-reminders`, `expire-cash-reservations`, `reservation-cancel`, `maib-callback`,
  `send-email`). Secret value changes alone don't need a redeploy, but the `reply_to` code
  change did. `.env.example` documents `RESEND_REPLY_TO`. Tests unchanged (25/25 Deno green);
  the email-payload test does not assert on reply_to.

### ADR-039 — Confirmation & cancellation emails: premium card layout, fully localized, re-book CTA
- **Date:** 2026-06-13.
- **Context:** booking-confirmation and cancellation emails were raw `<!doctype><h1>+<table>`
  bodies (`reservationEmailHtml`) with Romanian-only copy, raw ISO dates, unformatted prices,
  and lowercase guest names — well below the hospitality bar the SMS already met. A ChatGPT
  brief proposed a branded card layout; it was used as direction only (its `tel:+373060120220`
  had a stray leading zero, its `#2f5f38` greens were guesses, and its tagline "Natură.
  Relaxare. Voi." was off-brand).
- **Decision:**
  - New shared, table-based, inline-styled premium renderer `renderReservationEmail` plus
    `buildConfirmationEmail` / `buildCancellationEmail` in `_shared/notifications.ts`, exported
    so the real cancel path (`reservation-cancel/index.ts`, which owns a *separate inline*
    `composeCancellationConfirmation` — same duplication shape as ADR-037) reuses them.
  - Both emails are localized ro/ru/en off `guest_language` (subjects, headings, labels,
    arrival card, closing, and CTAs), matching the SMS approach. Dates render human-readable
    (`20 iunie 2026`, `20 июня 2026`, `20 June 2026`), nights use correct plurals (incl. the
    Russian 1/2-4/5+ rule), prices group thousands with a space (`3 600 MDL`), and guest names
    are title-cased.
  - Confirmation keeps a green ✓ badge, primary `Vezi rezervarea` button → `confirmare.html`,
    secondary `Anulează rezervarea` text link, and an arrival-info card (access after 13:00,
    check-in 13:00, check-out 10:00, phone `+373 60 120 220` → `tel:+37360120220`).
  - Cancellation gets a cocoa ✕ badge and a primary **`Rezervează din nou` / `Забронировать
    снова` / `Book again`** CTA → `${siteUrl}/rezervari.html`. Brand palette pulled from the
    site (`--booking-green #5F7A3A`/`#4B6529`, paper `#F7F4EF`, cocoa `#8B7564`); logo is the
    absolute `${siteUrl}/assets/logo.png`.
  - Plain-text fallbacks regenerated per language (the ro confirmation text keeps the
    `Anulare 20 zile+:` label the test asserts on). The legacy `reservationEmailHtml` stays
    for the three unchanged reminder/expiry emails.
  - **Card-payment confirmation unified (the primary online flow):** `maib-callback`'s own
    inline `composePaymentConfirmation` (old `<!doctype><h1>+<table>` layout — the same
    ADR-037 duplication trap) now delegates its email to `buildConfirmationEmail`, so
    card-paying guests get the identical premium email as the staff/cash path. Its dead
    `subjectLine`/`greeting`/`label`/`row`/`escapeHtml`/`escapeAttribute` helpers were removed.
  - **Email footer trimmed:** the footer line is now just `EcoVila` (the
    `str. Aerodromului 3, Orheiul Vechi` address was dropped from every email/language).
  - **Cancellation SMS localized + reworded** (was Romanian-only inline copy in
    `reservation-cancel`): the exported `cancellationConfirmationSms({checkIn, checkOut,
    language})` is now the single source for both the notifications.ts and reservation-cancel
    paths. Copy is `Rezervarea dvs este anulata: 20 Septembrie 2026 - 21 Septembrie 2026.
    Speram sa ne mai vedem in curand!` (ro, GSM-7, 1 segment / ~103 chars), localized to ru
    (`Ваша бронь отменена: … Надеемся снова увидеть вас!` — UCS-2, 2 segments / ~85 chars,
    within the 140-char budget the owner approved) and en (1 segment). Full-letter capitalized
    months per ADR-036; `reservation-cancel`'s duplicate `formatSmsPeriod`/`formatSmsDate`/
    `smsMonthName` removed.
- **Why:** confirmations and cancellations are the two guest-facing transactional emails;
  premium, on-brand, localized rendering matches the SMS quality and the all-inclusive
  positioning. Sharing one renderer/SMS helper avoids the stale-duplicate trap ADR-037
  documented — and the card flow is what most guests actually hit.
- **Consequence:** deployed `maib-callback`, `confirm-reservation-payment`, and
  `reservation-cancel` via `supabase functions deploy` (project `mckchrviaawdxtsfytut`,
  versions 11 / 19 / 8, all ACTIVE 2026-06-13). All three import the new builders/SMS helper
  via `_shared/notifications.ts`. The cancellation-SMS test now covers ro/ru/en with segment
  budgets; 48/48 Deno tests green.

---

### ADR-040 — CRM Prețuri gains a read-only "Program" sub-view showing price timeframes
- **Date:** 2026-06-13.
- **Status:** superseded by ADR-120 (pricing periods).
- **Context:** `pricing_tiers` rows carry only an `effective_from`; each save snapshots all six
  tier/day-type rows at one date. Each stay night uses the newest matching tier/day-type row
  with `effective_from <=` that night's date; if none exists, the engine uses the earliest
  matching row. Saving prices does not retroactively update reservation totals (see
  project-overview "Pricing effective dates & periods"). Staff could edit and see the
  *currently active* tariffs (`activePricingRows` = newest set with `effective_from <= today`)
  but had no way to see **when** a scheduled future change takes over from the current one, or
  the date ranges any set of prices is in force. The dashboard markup even carried an unused
  `data-upcoming-prices` stub for this.
- **Decision:**
  - The Prețuri panel now has a two-button segmented toggle (`data-price-view` → `edit` /
    `schedule`) that swaps between the existing editor+holidays grid (`data-price-view-panel="edit"`)
    and a new read-only **Program** view (`data-price-view-panel="schedule"`). "Tab" within a
    panel, not a new top-level CRM tab — it lives "under" Prețuri as the owner asked.
  - New pure helper `pricingSchedule(rows)` in `admin/js/crm-pricing.js`: it collects the
    distinct `effective_from` dates as boundaries, resolves the active price set as-of each
    boundary (shared `resolveActiveRows(rows, asOf)`, factored out of `activePricingRows`),
    and emits ordered segments `{from, until, prices, isCurrent/isFuture/isPast}`. `until` is
    the day before the next boundary (`dayBeforeISO`, UTC) and `null` (= "în continuare") for
    the open-ended last segment. Consecutive segments with identical prices are collapsed.
  - `renderPricingSchedule` lists each timeframe as a card titled `DD.MM.YYYY – DD.MM.YYYY`
    (`formatScheduleDate`) with a read-only copy of the six-row price table; the current period
    gets a green highlight + `Activ acum` badge, future periods a `Programat` badge.
  - No schema, RPC, or data-layer change — it reuses `fetchPricingTiers` (which already selects
    `effective_from, created_at`). Purely additive client rendering; existing reservations are
    still never retro-repriced.
- **Why:** the owner schedules seasonal price changes ahead of time and needs to see the exact
  window each tariff is in force before the next change overwrites it. The active-prices table
  alone hid the timeline.
- **Consequence:** `admin/dashboard.html` (toggle + schedule container, removed the dead
  `data-upcoming-prices` stub), `admin/js/crm-pricing.js`, and `css/crm.css` updated. Five new
  Node contract tests in `tests/admin-crm.test.mjs` (timeframe split, identical-price collapse,
  date helpers, markup contract); full Node suite green (58 tests in `admin-crm.test.mjs`).

### ADR-041 — Production launch: MAIB live cutover + homepage swap off the maintenance placeholder
- **Date:** 2026-06-13.
- **Context:** the owner received production MAIB credentials. Until now `MAIB_BASE_URL`
  + credentials pointed at the sandbox (ADR-028), and the root `index.html` was the
  noindex "în lucru" maintenance placeholder (commit `2fd661c`) while the real landing
  was staged on `site.html`.
- **Decision — MAIB:** the production credentials were set as Supabase Edge Function
  secrets by the owner (not committed). `MAIB_BASE_URL` was set to
  **`https://api.maibmerchants.md`** — the maib e-Commerce Checkout API production host
  (our `_shared/maib.ts` appends `/v2/auth/token`, `/v2/checkouts`,
  `/v2/payments/{id}/refund`; sandbox host is `sandbox.maibmerchants.md`, confirmed
  against the official `maib-ecomm` SDK). `maib-create-payment`, `maib-callback`, and
  `maib-refund` were redeployed so they cold-start on the new secret. Host/path validated
  with an unauthenticated probe returning a structured maib `401` (`Invalid credentials`),
  the exact error shape `formatMaibError` parses. The live end-to-end card payment +
  refund remains the owner's smoke test (only the owner holds the credentials).
- **Decision — homepage:** the maintenance placeholder was removed by promoting the full
  Romanian landing to `index.html` (absolute `/js/…` + `/rezervari.html` links, canonical
  `https://ecovila.md/`, indexable). `site.html` was restored to its last-good relative-link
  form (commit `8427717`) — `2fd661c` had accidentally overwritten it with the absolute
  index copy, which is why the landing/SEO/legal/consent/wiring suites stayed red. The
  `maintenance-page.test.mjs` "approved launch homepage" contract now passes for both files
  (root absolute; `site.html` relative + `^site\.html$ → /` 301).
- **Decision — stale-test/cleanup:** the managed-cancellation SMS test was rewritten to the
  ADR-039 contract (copy now lives in `_shared/notifications.ts` `cancellationConfirmationSms`,
  not inline in `reservation-cancel`). The obsolete `booking-accommodation-lead` test (the
  element was removed in ADR-033 when availability moved to per-card `data-card-availability`)
  was deleted along with its orphaned `css/booking.css` rule. `deno.json` now excludes
  `_shared/pricing.js` and `tests/pricingGuard.test.ts` from `deno fmt` — the former MUST stay
  byte-identical to `js/pricing.js` (ADR pricing guard), so excluding it from fmt protects that
  invariant from a future `deno fmt` silently breaking server-side pricing.
- **Consequence:** full suite green (216 Node + 48 Deno), typecheck/lint/fmt clean,
  `js/pricing.js` ≡ `_shared/pricing.js` verified. The static bundle still needs the manual
  TopHost upload (`npm run prepare:tophost` → `dist/tophost/`); the live site was last
  uploaded before this swap, so until the owner uploads, prod `/` still shows the old state.

### ADR-042 — Keep the admin CRM out of search indexes (`noindex` on admin pages)
- **Date:** 2026-06-15.
- **Context:** a pre-launch review found the CRM pages indexable. `robots.txt` disallows
  `/admin/` only under the wildcard `User-agent: *` group; the explicit per-bot groups
  (`Googlebot`, `Bingbot`, `YandexBot`, …) repeat just `Allow: /`. Per the robots.txt
  precedence rule a crawler obeys only its most specific matching group, so those named
  bots never see the `/admin/` disallow and were free to crawl — and, with no page-level
  directive, index — `admin/index.html` (the CRM login) and `admin/dashboard.html`. Not a
  data-exposure risk (CRM data is RLS-protected and unreadable by `anon`), but the login
  page could surface in search results.
- **Decision:** add `<meta name="robots" content="noindex, nofollow">` to the `<head>` of
  both admin pages (right after the viewport meta). A page-level `noindex` is the robust
  fix here because the named bots *do* crawl `/admin/` and will therefore read and obey it;
  it keeps working regardless of which `robots.txt` group a crawler picks. `robots.txt`
  was left unchanged.
- **Why:** the CRM is staff-only and should never appear in public search; `noindex` is the
  authoritative signal and closes the per-bot-group gap without restructuring `robots.txt`.
- **Consequence:** [admin/index.html](../admin/index.html) and
  [admin/dashboard.html](../admin/dashboard.html) updated; a new contract test in
  `tests/admin-crm.test.mjs` ("keeps the admin CRM out of search indexes") asserts the
  `noindex` meta on both pages. Re-run `npm run prepare:tophost` so the bundle ships it.

---

### ADR-043 — GA4 analytics on all public pages via the existing consent-gated tracking module
- **Date:** 2026-06-16.
- **Context:** the owner wants Google Analytics 4 (Measurement ID `G-QWJXK651PP`) on
  every public page but not on the admin CRM. The site already ships a consent-aware
  tracking module ([js/tracking.js](../js/tracking.js), `EcoVilaTracking`) that is loaded
  on all 12 public pages (RO root pages + `ru/` + `en/`) together with
  [js/tracking-config.js](../js/tracking-config.js); the admin pages
  (`admin/index.html`, `admin/dashboard.html`) load neither, so they are already excluded
  by construction. The module auto-loads `gtag.js` and fires `page_view` whenever
  `googleMeasurementId` is set — the field was an empty placeholder waiting for the ID.
  The cookie banner (ADR for consent v2) exposes distinct **analytics** and **marketing**
  toggles, but the module gated the Google tag on **marketing**, which is wrong for an
  analytics product: a visitor who accepts analytics-only cookies would not be measured.
- **Decision:** (1) set `googleMeasurementId: 'G-QWJXK651PP'` in `tracking-config.js`
  rather than hard-coding the raw `gtag` snippet into each page — this reuses the one
  loader, avoids double-counting `page_view`, and keeps admin excluded for free.
  (2) Gate the GA4 tag on the **analytics** consent category (new
  `consentAllowsAnalytics()`), keep the Meta Pixel + server CAPI + Google Ads `conversion`
  events on **marketing**, and split `trackPageView()` so each channel fires under its own
  consent with its own dedupe set. (3) Send granular Google Consent Mode signals
  (`analytics_storage` from the analytics toggle; `ad_storage`/`ad_user_data`/
  `ad_personalization` from marketing) instead of granting everything.
- **Why:** consent-gating an analytics tool to the analytics toggle is the legally correct
  and user-expected behaviour for a Moldova/EU-facing site with a CMP; the raw unconditional
  snippet would have bypassed the banner and duplicated the existing loader.
- **Consequence:** [js/tracking-config.js](../js/tracking-config.js) and
  [js/tracking.js](../js/tracking.js) updated; behaviour documented in
  [docs/ANALYTICS.md](ANALYTICS.md). Verified in-browser: under analytics-only consent
  `gtag.js?id=G-QWJXK651PP` loads and a `page_view` hit reaches GA4
  (`/g/collect … en=page_view`, Consent Mode `gcs=G101`, `npa=1`), while the Meta Pixel
  stays off. All 218 node tests pass. Re-run `npm run prepare:tophost` so the bundle ships
  the new ID, and confirm realtime traffic in the GA4 property after upload.

---

### ADR-044 — Booking "Vreau așa căsuță" calendar parity, details-modal Select fix, and a no-cache dev server
- **Date:** 2026-06-16.
- **Context:** on [rezervari.html](../rezervari.html) the "Vreau așa căsuță" (sold-out /
  "want this type") flow opened a `[data-soldout-modal]` whose calendar was a flat vertical
  list of full-date chips ("15 iun.", "16 iun."…), visually unlike the main check-in/check-out
  picker, which is a Monday-aligned month grid. Three follow-ups surfaced: (a) a selected date
  in that modal rendered **white** instead of the picker's green, because the `--booking-green`
  palette was scoped to `.booking-page` while the modals live at `body` level and could not
  resolve the variable; (b) the modal close control was a literal brown "ÎNCHIDE" text button;
  (c) clicking **Selectează** in the villa **details** modal reloaded the page instead of
  selecting the villa.
- **Decision:** (1) rebuild `renderSoldoutCalendar` ([js/booking.js](../js/booking.js)) as the
  same 42-cell month grid as `renderCalendar`, with prev/next nav (`soldoutMonth` state, prev
  disabled in the current month) and the picker's day-cell classes; the modal markup reuses the
  `.calendar` structure with a new `.calendar--modal` modifier ([css/booking.css](../css/booking.css))
  that renders it inline (static, no dropdown frame). (2) Move `--booking-green` /
  `--booking-green-dark` / `--booking-soft` from `.booking-page` onto `body.page-booking` so the
  body-level modals inherit them (fixes the white selected cell). (3) Convert the brown
  `.booking-modal__close` text buttons to square "×" icon buttons, keeping the brown background.
  (4) Make the details-modal reserve button two-state (`syncDetailsReserve`): first click selects
  the type and flips the label to "Continuă" with the modal staying open, second click runs
  `reserveType` → checkout. (5) **Root cause of the reset:** [js/main.js](../js/main.js)
  `initializeAccommodationModal()` runs on every page and bound a *second* click handler to
  `[data-booking-modal-reserve]` doing `window.location.href = 'rezervari.html'` — intended for the
  landing-page preview modal (index/site), but it also fired on the booking page and reloaded it.
  Gate that initializer to return early on `body.page-booking`, where booking.js owns the modal.
  (6) Replace the local dev server `python -m http.server` with [scripts/dev-server.py](../scripts/dev-server.py),
  which sends `Cache-Control: no-store`.
- **Why:** a single consistent month-grid picker beats two different date UIs; CSS custom
  properties must be in scope for the elements that consume them; and the duplicate landing-page
  handler was silently hijacking the booking page. The reset only reproduced on a *real* click —
  the navigation is async, so a synthetic `.click()` reads state before it fires, which is why it
  was initially missed. The bare static server only sent `Last-Modified`, so browsers
  heuristically cached JS/CSS and served stale code after every edit.
- **Consequence:** [rezervari.html](../rezervari.html), [css/booking.css](../css/booking.css),
  [js/booking.js](../js/booking.js), [js/main.js](../js/main.js) updated;
  [scripts/dev-server.py](../scripts/dev-server.py) added (`.claude/launch.json`, gitignored,
  points at it). Verified in-browser with real clicks via the Navigation API: the details-modal
  Select now selects + flips to "Continuă" without navigating, and a second click with dates goes
  to `checkout.html`; the soldout calendar matches the main picker with green selection and an "×"
  close. Re-run `npm run prepare:tophost` before the next TopHost upload.

---

### ADR-045 — Checkout payment options: unified "Plată online" label + cash 30-minute confirmation modal
- **Date:** 2026-06-16.
- **Context:** the checkout payment picker ([checkout.html](../checkout.html)) showed one
  online-payment button whose label switched between "Plată online prin MIA" (for `+373` numbers,
  routed to the MIA rail) and "Plată cu cardul" (international, card rail) via
  `getOnlinePaymentCopy` / `getPaymentRail` in [js/checkout.js](../js/checkout.js). Surfacing the
  rail name to guests was needless implementation detail. Separately, the **cash** option only
  showed a passive inline disclaimer *after* selection, so a guest could choose cash without
  registering that the hold expires in 30 minutes — the most common no-show / expired-reservation
  pitfall.
- **Decision:** (1) Relabel both online-payment i18n keys (`checkout.payMia`, `checkout.payCard`)
  to a single neutral "Plată online" / "Онлайн-оплата" / "Pay online" across all three languages
  ([js/translations.js](../js/translations.js)); the rail-selection logic is left untouched, so the
  correct processor (MIA vs card) is still chosen behind the scenes by phone prefix — only the
  visible label changed. (2) Add a light-red confirmation modal that intercepts the **cash**
  selection: clicking "Plată cash" now opens a `[data-cash-modal]` dialog
  ([checkout.html](../checkout.html)) that reuses the existing `checkout.cashDisclaimer` wording
  verbatim and requires "Am înțeles, continui" before cash is actually selected; "Anulează", the
  scrim, or Esc cancel and leave the previously selected method in place. New keys
  `checkout.cashModalTitle` / `cashModalCancel` / `cashModalConfirm` (RO/RU/EN). Styling lives in
  [css/checkout.css](../css/checkout.css) (`.co-cash-modal*`): light-red panel `#FDECEA` with a
  `#C0392B` accent border/icon, blurred scrim, `body.co-modal-open` scroll-lock, single-column
  buttons under 480px, and a reduced-motion fallback.
- **Why:** the rail name ("MIA" / "card") is an implementation detail guests do not need, and one
  "Plată online" label reads cleaner while the backend still routes correctly. The cash hold needs
  an explicit acknowledgement rather than a note that is easy to miss, which should cut expired and
  abandoned cash reservations. The modal reuses the exact on-site disclaimer text so the 30-minute
  rule has a single source of truth.
- **Consequence:** [checkout.html](../checkout.html), [css/checkout.css](../css/checkout.css),
  [js/checkout.js](../js/checkout.js), [js/translations.js](../js/translations.js) updated. Verified
  in-browser (desktop + mobile): the online options render "Plată online"; selecting cash opens the
  modal, Confirm selects cash and reveals the inline disclaimer, Cancel/Esc/scrim keep online
  payment, and re-clicking cash when already selected does not re-prompt. Re-run
  `npm run prepare:tophost` before the next TopHost upload.

---

### ADR-046 — CRM finance day-list groups villas by reservation; dashboard cards show booking total instead of guest name
- **Date:** 2026-06-16.
- **Context:** two owner-facing CRM views split multi-villa bookings into per-villa rows.
  (a) The Finance tab's "Vile rezervate în ziua selectată" list
  ([admin/js/crm-finance.js](../admin/js/crm-finance.js)) rendered one card per villa row, so a
  single booking that reserved villas #7/#8/#17 showed as three separate cards with split prices —
  it read as three reservations, and the count badge counted villas, not bookings.
  (b) The main dashboard calendar ([admin/js/crm-dashboard.js](../admin/js/crm-dashboard.js)) titled
  every reservation block with the guest name/surname, surfacing no financial figure.
  Key data-model facts (from [js/checkout.js](../js/checkout.js)): for a multi-villa booking,
  `total_price` is **split** across the villa rows (sum = booking total), while `adults`/`kids_ages`
  store the **whole-booking party repeated on every row**, and `check_in`/`check_out`/nights are
  identical across the group.
- **Decision:** (1) Finance day-list — carry `booking_group_id` on normalized rows and add
  `groupBookedDayRows()` that collapses rows by `booking_group_id` (falling back to `id`). It
  **sums** `total_price` for the shared booking total but reads party/nights/dates **once** (not
  summed) to respect the data model. `renderBookedDayRows` now renders one card per *reservation*:
  single-villa bookings keep the original one-row grid (no regression); multi-villa bookings render
  a summary row (`N vile · party · nights · stay · shared total · booked-at · status`) plus a
  per-villa breakdown (villa #, room type, per-villa price) under a dashed divider. The count badge
  now counts reservations; heading/empty copy changed from "Vile rezervate" to "Rezervări create".
  Shared grid styles + `.crm-finance-booked-card--group` / `__summary` / `__villas` added to
  [css/crm.css](../css/crm.css). (2) Dashboard calendar — `reservationCard(context, block)` now
  titles each block with the booking total (`block.reservations` summed `total_price`, via
  `context.formatMDL`) instead of the guest name; the adults·copii and phone lines are unchanged.
- **Why:** a booking that reserves several villas is **one** reservation with one total; the old
  per-villa split misrepresented both the reservation count and the money. Because the party is
  stored per-booking (repeated) it must be read once, and because the price is split it must be
  summed — getting this backwards would double-count guests or under-count revenue. On the calendar,
  the amount paid is the figure the owner scans for; the guest is still identifiable by phone and via
  the edit dialog.
- **Consequence:** [admin/js/crm-finance.js](../admin/js/crm-finance.js),
  [admin/js/crm-dashboard.js](../admin/js/crm-dashboard.js), [admin/dashboard.html](../admin/dashboard.html),
  [css/crm.css](../css/crm.css), and [tests/admin-crm.test.mjs](../tests/admin-crm.test.mjs) updated
  (new grouping test; normalize-shape test gains `bookingGroupId`; calendar-card XSS test asserts the
  total renders and the name does not). Guest names are unchanged in the pending-cash sidebar, the
  daily reception view, sidebar search results, and the edit-reservation dialog. Verified in-browser
  with throwaway harnesses that load the real modules + `css/crm.css` against mock grouped data: the
  Finance day-list collapses 7 villa rows into 4 reservations with summed totals (20.000 / 16.300 MDL)
  and per-villa breakdowns; the calendar cards show booking totals (single and summed multi-villa,
  e.g. rooms 11–13 → 15.000 MDL) with no guest names. Re-run `npm run prepare:tophost` before the next
  TopHost upload.

---

### ADR-047 — Dashboard calendar colour-codes scattered (non-adjacent) multi-villa bookings
- **Date:** 2026-06-16.
- **Context:** `buildReservationBlocks` ([admin/js/crm-calendar.js](../admin/js/crm-calendar.js))
  merges a booking group's **contiguous** villas into one spanning box, so a booking on rooms
  3–5 reads clearly as a single reservation. But a group on **non-adjacent** villas (e.g. 3, 6, 8)
  splits into separate one-cell blocks that look like independent bookings — there is no visual cue
  tying them together, and the same is true for a group whose villas have split date ranges.
- **Decision:** add a booking-group accent-colour layer in [admin/js/crm-dashboard.js](../admin/js/crm-dashboard.js).
  New `assignGroupColors(blocks)` buckets the rendered blocks by `booking_group_id` and colours only
  groups that render as **2+ blocks** (single-villa bookings and contiguous "big box" groups keep
  their normal status fill — colour is strictly the fallback for "cannot unify by spanning"). Colour
  choice is a greedy interval-colouring sorted by stay start: each group takes the colour least used
  by groups whose stay **overlaps in time**, which keeps every group distinct *within a day* while
  letting colours repeat freely across non-overlapping days. With ≤5 simultaneously-overlapping
  groups this is always collision-free; beyond 5 it degrades to the least-used colour instead of
  failing. `reservationCard(context, block, groupColorClass)` applies the group colour over the
  status fill, **except cancelled cards**, which stay grey (cancelled is operationally important and
  only shown via the show-cancelled toggle). Five new unused palette vars
  (`--crm-group-1..5`: orange / teal / blue / magenta / brown) in [css/crm.css](../css/crm.css),
  chosen to be mutually distinct and distinct from the existing paid-card/paid-cash/pending/cancelled
  colours; white text on all five. The group rules are ordered after the status fills so the accent
  overrides paid/pending backgrounds (cancelled keeps precedence because the class is simply not
  applied to cancelled cards).
- **Why:** colour is the natural analogue of the spanning box for the case where spanning is
  impossible — same colour within a day means same reservation. The per-day-distinct / cross-day-reuse
  rule keeps a busy day legible without needing an unbounded palette. Cash holds still show their
  in-card countdown and cancelled stays stay grey, so no operational state is lost by recolouring.
- **Consequence:** [admin/js/crm-dashboard.js](../admin/js/crm-dashboard.js),
  [css/crm.css](../css/crm.css), and [tests/admin-crm.test.mjs](../tests/admin-crm.test.mjs) updated
  (two new tests: scattered villas 3/6/8 share one colour while a single-villa booking gets none; and
  overlapping groups stay distinct while a non-overlapping group reuses a colour). Verified in-browser
  with a harness loading the real modules + `css/crm.css`: three overlapping non-adjacent bookings
  rendered orange / teal / blue (distinct same-day), a contiguous 6–8 booking stayed one green box,
  and a later non-overlapping booking reused orange — white text legible throughout, no console
  errors. Re-run `npm run prepare:tophost` before the next TopHost upload.

---

### ADR-048 — Admin CRM persists the active tab in the URL hash so a refresh stays on the same view
- **Date:** 2026-06-16.
- **Context:** the admin CRM ([admin/dashboard.html](../admin/dashboard.html)) is a single-page
  tabbed shell (Dashboard / Finance / Situația zilnică / Ștergare / Poze / Prețuri) whose active tab
  was pure in-memory DOM state. [admin/js/crm-app.js](../admin/js/crm-app.js)'s `init()` ended with an
  **unconditional** `setActiveTab('dashboard')`, so any page refresh (or returning to a still-open tab)
  snapped back to the Dashboard/calendar regardless of which view the user was on — losing their place.
- **Decision:** drive the active tab from the URL hash, entirely within
  [admin/js/crm-app.js](../admin/js/crm-app.js). A `TAB_NAMES` whitelist gates everything.
  `resolveTabFromHash()` reads + validates `location.hash`; `syncTabHash(name)` mirrors the active tab
  back to the hash via `history.replaceState` (deliberately **not** `location.hash =`) — replaceState
  keeps tab switches out of the browser history (so Back **leaves** the CRM rather than cycling through
  tabs) and never fires `hashchange` (so the listener below can't re-enter). The default Dashboard tab
  is kept on a **clean URL**: its hash is stripped rather than written, so a fresh visit isn't rewritten
  to `…#dashboard`. `setActiveTab` now calls `syncTabHash`; `init()` resolves the initial tab from the
  hash (falling back to the DOM `is-active` tab, then `'dashboard'`) in **both** places it activates a
  tab — pre-auth (so the tab still restores if Supabase/auth fails locally, preserving the existing
  "tabs usable in no-config dashboard" behavior) and post-module-init (so the restored tab's
  data-loading side effect — `EcoVilaCrmFinance.showCurrentMonth` / `EcoVilaCrmDaily`+`EcoVilaCrmTowels`
  `.showToday` — runs *after* the owning module is initialized). Those side effects are already guarded
  by `activeFinance`/`activeDaily`/`activeTowels`, so the earlier pre-auth restore is a safe no-op for
  them. A single guarded `wireHashNavigation()` adds one `hashchange` listener so direct `#tab` links or
  a manual hash edit mid-session also switch tabs.
- **Why:** hash persistence makes a refresh land on the same view and makes the deeper tabs
  bookmarkable/shareable, with no extra storage and the smallest possible change (one file, no
  HTML/CSS). `replaceState` is the right primitive because the tab is view state, not a navigation
  step — pushing history entries would hijack the Back button. Keeping Dashboard hash-free avoids an
  ugly `#dashboard` appended to every clean load while still being correct on refresh (no hash ⇒
  Dashboard). Restoring deeper in-tab state (e.g. the exact finance month or daily day) was deliberately
  **out of scope** — restoring the tab re-runs each tab's normal default load (current month / today),
  which is the established behavior of `setActiveTab`.
- **Consequence:** only [admin/js/crm-app.js](../admin/js/crm-app.js) changed; no markup, CSS, or test
  changes were required (the existing crm-app text-assertions — `wireTabs();` before
  `auth.requireSession`, and the `EcoVilaCrmFinance` init/`showCurrentMonth` hooks — still hold, and all
  221 node tests pass). Verified in-browser via the no-cache dev server (ADR-044) with a throwaway
  harness that loads the **real** `crm-app.js` against the real tab markup with `requireSession` stubbed
  to `null` (the dashboard otherwise redirects to the login page without a Supabase session): fresh load
  → clean URL + Dashboard; Finance/Pricing clicks → `#finance` / `#pricing` with the panel switching;
  Dashboard click strips the hash back to a clean URL; a direct load of `…#daily` (the refresh case)
  restores the Daily tab; an invalid `#bogus` falls back to Dashboard and cleans the hash; an in-session
  `#towels` change fires the listener and switches tabs — all with no console errors. Re-run
  `npm run prepare:tophost` before the next TopHost upload.

---

### ADR-049 — CRM Finance tab opens on TODAY (single-day range) instead of the current month
- **Date:** 2026-06-16.
- **Context:** the Finance tab ([admin/js/crm-finance.js](../admin/js/crm-finance.js)) opened to the
  **current full month** — its `init()` seeded `[firstOfMonth(today), nextMonth)` and
  `setActiveTab('finance')` ([admin/js/crm-app.js](../admin/js/crm-app.js)) called `showCurrentMonth()`,
  which re-applied that month range. The owner wanted the tab to land on **today** by default so the
  current day's figures are the first thing visible (the Daily/Ștergare tabs already open on today via
  their own `showToday`).
- **Decision:** rename `showCurrentMonth` → `showToday` and set the default range to the single day
  `[today, addDays(today, 1))`; `init()`'s seed state was changed to the same single-day range (mode
  unchanged — still `nights` / "Nopți în perioadă"), and `setActiveTab('finance')` now calls
  `showToday()`. This reuses the **exact** single-day range the manual calendar pick already produces
  (ADR-046's booked-day path), so everything downstream behaves as the already-tested single-day case:
  the range label renders `DD lun. YYYY - DD lun. YYYY`, the length-aware `shiftRange` makes Înapoi/
  Înainte step by **one day** (not one month) from a single-day range, and the "Rezervări create în ziua
  selectată" list stays hidden in the default `nights` view (it requires Încasări + a one-day range).
  The static Finance subtitle dropped the now-misleading word "lunar" (→ "Raport pentru venituri,
  încasări și performanță.").
- **Why:** today's numbers are what the owner scans for; defaulting to the whole month buried them and
  made the tab inconsistent with Daily/Ștergare. Renaming the function (rather than keeping the
  misleading `showCurrentMonth` name for code that now shows a day) keeps the API honest and matches the
  `showToday` naming the other two daily tabs use. Reusing the existing single-day plumbing means no new
  range/label/navigation code and no new edge cases. Changing the default **mode**, or persisting a
  previously-chosen Finance range across visits, were deliberately left out of scope — the owner can
  still widen to a month or any span via the calendar, and Înainte/Înapoi.
- **Consequence:** [admin/js/crm-finance.js](../admin/js/crm-finance.js) (`showToday` + single-day
  `init` seed), [admin/js/crm-app.js](../admin/js/crm-app.js) (Finance tab side-effect),
  [admin/dashboard.html](../admin/dashboard.html) (subtitle), and
  [tests/admin-crm.test.mjs](../tests/admin-crm.test.mjs) updated — the crm-app hook assertion now
  expects `showToday`, plus a new test asserting `init()` immediately loads `[2026-06-16, 2026-06-17)`
  in `nights` mode. 222 node tests pass. (ADR-048's prose still references the old `showCurrentMonth`
  name, which was accurate when written; this ADR supersedes it.) Verified in-browser via the no-cache
  dev server (ADR-044) with a throwaway harness loading the real `crm-finance.js` + `css/crm.css` with
  `todayISO`/Supabase stubbed: the Finance panel opens on "16 iun. 2026 - 16 iun. 2026" in Nopți mode,
  the summary computes today's figures (one overlapping night of a 3-night stay → 2.000 MDL
  commercial/online, 1 occupied night, 1 paid booking, 2.000 MDL Căsuță mică), and Înainte/Înapoi step
  to 17 iun. / 15 iun. — no console errors. Re-run `npm run prepare:tophost` before the next TopHost
  upload.

---

### ADR-050 — Finance "today" default opens in Încasări (paid) mode so the booked-day list shows
- **Date:** 2026-06-16.
- **Context:** follow-up to ADR-049, which made the Finance tab open on today but kept the default
  reporting mode as `nights` ("Nopți în perioadă"). In that mode the "Rezervări create în ziua
  selectată" list stays hidden — it only renders for `paid` mode on a one-day range
  (`renderBookedDayRows` / `loadFinance` in [admin/js/crm-finance.js](../admin/js/crm-finance.js)). The
  owner confirmed they want the daily default to be the **Încasări** view, surfacing both today's
  collections and the list of reservations created today.
- **Decision:** change `init()`'s seed `mode` from `MODE_NIGHTS` to `MODE_PAID` in
  [admin/js/crm-finance.js](../admin/js/crm-finance.js). Combined with the single-day "today" range from
  ADR-049, this makes `loadFinance` fetch the booked-day rows (`shouldLoadBookedDay = paid && one-day`)
  and `renderBookedDayRows` un-hide the section on first paint. `showToday()` still only resets the
  *range* (not the mode), so a within-session switch to "Nopți" is respected until the page reloads —
  "default" means the starting state, not a forced reset on every tab re-entry. The static mode toggle
  in [admin/dashboard.html](../admin/dashboard.html) had its `is-active` / `aria-pressed="true"` moved
  from the Nopți button to the Încasări button so the pre-JS markup matches the JS default (no flash);
  `syncControls` would override it on load regardless.
- **Why:** Încasări + today is the single most useful daily snapshot for the owner — money actually
  collected today plus the reservations booked today (grouped per reservation via ADR-046) — and it was
  the explicit ask. Keeping `showToday` range-only preserves the sticky-mode behavior already in place
  for the rest of the session.
- **Consequence:** [admin/js/crm-finance.js](../admin/js/crm-finance.js) (seed mode),
  [admin/dashboard.html](../admin/dashboard.html) (active toggle), and
  [tests/admin-crm.test.mjs](../tests/admin-crm.test.mjs) (today-default test now asserts
  `mode === 'paid'`) updated; 222 node tests pass. Verified in-browser via the no-cache dev server with
  a throwaway harness loading the real `crm-finance.js` + `css/crm.css` (today/Supabase stubbed, the
  booked-day fetch returning one single-villa booking + one two-villa group created today): the Finance
  panel opens on "16 iun. 2026 - 16 iun. 2026" with **Încasări** active, the paid-mode summary shows
  3.800 MDL commercial/online · 1 paid booking, and the "Rezervări create în ziua selectată" section is
  visible with count 2 — a single card (Vila #3 · 3.800 MDL · online plătit) and a grouped card
  (2 vile · 10.867 MDL · din oficiu) — no console errors. Re-run `npm run prepare:tophost` before the
  next TopHost upload.

### ADR-051 — MIA QR direct payment for +373 guests (own QR page, no signature key)
- **Date:** 2026-06-17.
- **Decision:** `+373` guests now pay via a dedicated, MIA-only QR page on our own domain
  (`plata-mia.html`) instead of the maib multi-option hosted checkout. On checkout,
  `maib-create-payment` (MIA rail) creates a **dynamic, fixed-amount, 5-minute QR** via
  `POST /v2/mia/qr` (`createMaibMiaQr` in `_shared/maib.ts`) and returns its `url`; the page
  renders the QR (vendored `js/vendor/qrcode.js`) plus a "pay from phone" deeplink and polls
  `maib-mia-status` until paid, then redirects to `confirmare.html`. Card guests are unchanged.
  This implements the MIA leg that ADR-004 chose but deferred.
- **How / trust model:** payment is confirmed by **re-reading MAIB's authoritative state**
  (`GET /v2/mia/payments?orderId=…` with our OAuth token), never by trusting the callback —
  so the MIA **signature key is not required**. The public `maib-mia-callback`
  (`verify_jwt=false`) only names the order to re-check; `maib-mia-status` (`verify_jwt=true`)
  is the browser poll. Both funnel through `_shared/miaReconcile.ts` → `_shared/bookingSettlement.ts`,
  a settlement core **extracted from the card callback** so both rails confirm bookings
  identically (mark paid, reinstate cron-released holds, notify + track once, amount-mismatch
  guard). No DB migration: for MIA rows `pay_id`=qrId, `provider_payment_id`=executed payId
  (so the existing refund flow works), `checkout_url`=QR url.
- **Why:** MIA is the only rail offered to Moldovan guests, so a single pre-selected option is
  clearer than the maib chooser; MIA commission ≈ 0.7% (vs card) ; and the existing
  `MAIB_CLIENT_ID/SECRET` are already entitled to the MIA QR API (probe-verified 2026-06-17),
  with `terminalId` defaulted by the account.
- **Security:** no high-confidence vulns (reviewed 2026-06-17). A forged callback cannot
  confirm an unpaid booking (re-verified against MAIB); amounts are server-authoritative;
  settlement is idempotent; `maib-mia-status` is keyed by the unguessable `bookingGroupId`
  UUID and returns **no guest PII** (PII stays behind the manage token). MIA QR creation sends
  no payer PII to MAIB. Vendored `qrcode.js` verified byte-identical to npm
  `qrcode-generator@1.4.4` (provenance + SHA-256 in `js/vendor/README.md`).
- **Consequence — deploy ordering is mandatory:** the frontend (TopHost, manual upload;
  `plata-mia.html` added to the `prepare:tophost` allowlist) **must go live before** the four
  edge functions (`maib-create-payment`, `maib-callback`, `maib-mia-callback`, `maib-mia-status`),
  or `+373` checkout breaks. A `payUrl` → `plata-mia.html` fallback in the MIA response protects
  browsers running cached pre-MIA `checkout.js`. No new env var (the MIA callback URL derives
  from `SUPABASE_URL`). Built + verified (225 node + 53 deno tests pass); committed on branch
  `mia`, not yet deployed.
- **Optional later hardening:** rate-limit / early-reject the unauthenticated `maib-mia-callback`;
  a cron that re-checks pending MIA payments before the expiry cron cancels them.
- **Update (2026-06-17):** deployed to prod (`maib-create-payment` v14, `maib-callback` v17,
  `maib-mia-callback`/`maib-mia-status` v1). A real `+373` booking paid 38 MDL via QR MIA and
  reconciled (paid_at stamped), then refunded cleanly — full money path verified on a device.
  Follow-up fixes on `mia`: the Finance "Rezervări create în ziua selectată" list now uses the
  Moldova (Europe/Chisinau) calendar day for `created_at` (was UTC-shifted, hiding bookings made
  just after local midnight) and shows paid-then-cancelled bookings as "anulată" instead of
  dropping them; never-paid abandoned holds stay excluded. The MIA page CTA was renamed to
  "Click aici pentru a plăti" and restyled (depth gradient, hover lift, forward-arrow, subtle
  light sweep; reduced-motion safe). The pay-card title was shortened from "Scanează codul QR
  pentru a plăti" to just "Scanează codul QR" (all three locales), and a
  **"Denumirea comerciantului: S.C. PROELECTROCOMPLEX S.R.L"** line was added directly below the
  pay button so guests recognise the abbreviated `S c P` beneficiary name their banking app shows
  for the MIA transfer — that displayed name is set on the MAIB merchant account, not in our QR
  payload (`buildMaibMiaQrPayload` sends no merchant name), so this is a label-only clarification.
  Branch `mia` is kept separate for a few days of prod testing before merging to `main`.

### ADR-052 — Guest notifications are one per booking group, not one per villa
- **Date:** 2026-06-17.
- **Decision:** every guest-facing notification — booking/payment confirmation, cash-expiry
  cancellation, guest/staff cancellation, the cash-expiry "expiră în curând" reminder, and the
  24h arrival reminder — is sent **once per `booking_group_id`**, regardless of how many villas
  the booking holds. The lowest reservation id in the group is the "owner": it sends one SMS and
  one email whose body lists **every** villa in the booking (e.g. "Căsuța #3, Căsuța #5") and sums
  the per-villa split prices back to the full booking total; the other reservations in the group
  send nothing. Separately, the standalone "Rezervarea dvs. expiră în 5 minute" **SMS was dropped
  entirely** — guests already see the deadline at booking time — while the equivalent reminder
  **email is kept** (now also one per booking). Implemented with `mapNotificationOwners` +
  `aggregateRoomLabel`/`aggregateTotalPrice` in `supabase/functions/_shared/notifications.ts`,
  applied in `send-reminders`, `expire-cash-reservations`, `confirm-reservation-payment`,
  `reservation-cancel`, and `_shared/bookingSettlement.ts` (used by `maib-callback` and
  `maib-mia-callback`).
- **Why:** a multi-villa booking is stored as one reservation row per villa sharing a
  `booking_group_id`, phone, and dates (`js/checkout.js`). The per-reservation notify loops were
  deduped only on `reservation_id`, so the guest was texted/emailed once **per villa** — e.g. a
  3-villa cash booking got 3 "expiră în 5 minute" texts at once and 3 cancellation texts, and 3
  confirmation emails that each showed only a 1/N price split. That reads as spam and the split
  totals were misleading.
- **Consequence:** the owner is deterministic (lowest id) and each cron run / settlement processes
  a whole group together, so dispatch stays exactly-once across retries even though non-owner
  reservations no longer get their own `notification_events` row — notifications are now audited
  under the owner reservation only. Any future per-booking guest notification must route through
  `mapNotificationOwners`. Builds on ADR-005 (idempotent lifecycle notifications); the email
  redesign from ADR-039 is unchanged apart from the aggregated room/total lines.

### ADR-053 — CRM staff cancellations notify the guest
- **Date:** 2026-06-17.
- **Decision:** when staff cancel a booking from the CRM ("Șterge rezervarea"), the guest now
  receives the same localized cancellation SMS + email that guest self-service cancellations
  already send (ADR-052 grouping applies). A new staff-gated Edge Function
  `reservation-cancel-notify` (`verify_jwt = true`, `requireStaffRole(['diana', 'angela'])`) loads
  the cancelled booking group and dispatches **one** notification per `booking_group_id` via
  `mapNotificationOwners`, recorded under the `reservation_cancelled` notification event type —
  deliberately distinct from guest self-cancellation's `guest_cancellation`. The CRM
  `deleteReservation` calls it **best-effort** after the cancellation update (frontend helper
  `notifyReservationCancellation` in `js/supabase.js`): a notification failure never undoes the
  cancel, it only surfaces a soft staff notice. Staff use `['diana', 'angela']` rather than the
  `['diana']`-only gate of the refund/SMS functions because both staff accounts cancel non-card
  bookings from the CRM and should be able to notify.
- **Why:** the CRM delete path only refunded (when card+paid) and flipped the rows to `cancelled`;
  it sent the guest nothing. So a staff cancellation looked, from the guest's side, like a silent
  refund with no explanation. This surfaced when a paid MIA booking (Zamineagri Valentin,
  2026-06-17) was cancelled from the CRM, auto-refunded, and the guest was never told — the
  cancellation appeared to "happen on its own". `reservation_cancelled` was already declared in the
  `notification_events` event-type check (ADR added in `20260612160000`) but had never been used.
- **Consequence:** `reservation_cancelled` is now the staff-cancellation dedup key; the
  per-`(reservation_id, event_type)` unique constraint keeps it exactly-once even if the delete is
  retried, and it cannot collide with a guest self-cancel (terminal state, different event type).
  Deployed to prod 2026-06-17 (`reservation-cancel-notify` v1); the frontend helper + CRM wiring
  ship with the next TopHost upload. Builds on ADR-052; the auth gate diverges from the
  `['diana']`-only convention by design.

### ADR-054 — Server-side, anti-fragmentation room auto-assignment
- **Date:** 2026-06-17.
- **Decision:** when a guest books a villa **type** without picking a specific unit
  (`room_explicitly_selected = false`), the **server** now assigns the room, using a
  **tightest-free-window** heuristic: among the rooms of that type free for the stay, pick the one
  whose contiguous free window — the gap before the stay + the stay + the gap after, capped at 60
  days per side — is the **smallest**. Filling the most-constrained room first preserves longer
  contiguous gaps on the other rooms for future multi-night stays. Ties fall back to the existing
  per-type room-number direction (`small` descending, `large`/`hotel` ascending) so the common
  no-pressure case is unchanged. Implemented as a pure, unit-tested core
  (`orderRoomsByTightestWindow` / `freeWindowDays`) plus a thin `assignAutomaticRooms` orchestrator
  in `supabase/functions/_shared/roomAssignment.ts`, wired through a new optional `assignRooms`
  hook in `createReservationsWithTokens` that runs **before** the price guard (price depends only on
  the villa type, which assignment never changes, so the order is safe). It is **best-effort**: any
  error, or no available candidate, falls back to the client-supplied `room_id`, and the DB
  `reservations_no_room_overlap` exclusion constraint stays the final backstop.
- **Why:** the browser auto-assigned by room number only (`orderRoomsForAssignment` in
  `js/calendar.js`), blind to the bookings around the requested dates. A 1-night booking could grab
  a room sitting in the middle of a long free gap and fragment it — e.g. small villas, booking
  11–12 Jul: #3 is free 10–13 Jul and #7 is free only 11–12 Jul; the old logic took #3 and
  destroyed the 3-night gap, when #7 was the perfect tight fit. Moving the decision server-side
  also makes it **authoritative** (no stale-/old-client divergence), **race-safe** (availability is
  re-read at insert time, after the guest finishes paying — a freed/taken room is reflected), and
  deployable **without a TopHost upload**.
- **Consequence:** the browser still sends a candidate `room_id` and still renders availability +
  the explicit room picker, but the server **overrides** the candidate for auto rows — so **no
  client change and no TopHost upload were needed**, only the `create-reservation` redeploy. The
  guest never sees a specific number pre-booking (`getRoomsCopy` in `js/checkout.js` gates on
  `roomExplicitlySelected`) and the confirmation/email read the real room from the DB, so the
  override is invisible. Cost is one small indexed `reservations` read + a `rooms` read per booking
  that has an auto row — negligible at 25 rooms / boutique volume, and edge-function invocations are
  unchanged. Explicit guest picks (`room_explicitly_selected = true`) and CRM staff bookings
  (`buildStaffReservationRows`, always explicit, separate direct-insert path) are untouched.
  Deployed to prod 2026-06-17 (`create-reservation`).

### ADR-055 — Date-only values render in UTC; "today" is the Europe/Chisinau business day
- **Date:** 2026-06-18.
- **Decision:** every formatter that displays a **date-only** value (`YYYY-MM-DD`, which
  `parseISODate` anchors to UTC midnight) now passes `timeZone: 'UTC'` to
  `Intl.DateTimeFormat`, on both the guest site (`formatDate`/`formatMonth` in `js/booking.js`,
  `js/gestionare.js`, `js/anulare.js`, `js/checkout.js`, `js/confirmare.js`) and the CRM
  (`admin/js/crm-app.js`, `crm-dashboard.js`, `crm-sidebar.js`, `crm-finance.js`). The CRM's
  `formatCreatedAt` — a real timestamp, not a date-only value — is instead pinned to
  `timeZone: 'Europe/Chisinau'` so created-at always reads in business time. Separately,
  "today" is now a single source of truth: `pricing.todayISO()` computes the **Europe/Chisinau**
  calendar day via `Intl.DateTimeFormat(...).formatToParts` and is exported; the three other
  copies (`js/booking.js`, `admin/js/crm-pricing.js`, `admin/js/crm-calendar.js`) delegate to it
  with their previous local-time logic kept only as a no-tz-data fallback. The shared edge copy
  `supabase/functions/_shared/pricing.js` is kept byte-identical (pricing guard, ADR-pricing).
- **Why:** an on-site workstation (Angela's) had its timezone/locale set behind UTC; the CRM
  rendered 20 Jun reservations as 19 Jun. `Intl.DateTimeFormat().format()` of a UTC-midnight
  instant uses the **machine's** timezone unless told otherwise, so on any behind-UTC machine the
  day rolled back. The four divergent `todayISO()` implementations (two local-time, one UTC, one
  using local getters) compounded it: "today" itself differed by machine and by module. Anchoring
  both display and "today" to a fixed business timezone makes the calendar correct regardless of
  how a viewer's computer is configured. Verified by reproducing the off-by-one under
  `TZ=America/*` and confirming UTC output is stable across `America/*`, `Europe/Chisinau`, and
  `Asia/Tokyo`.
- **Consequence:** date-only displays are now machine-independent; a misconfigured workstation can
  no longer shift them. The native `<input type="date">` controls in the CRM are a **separate,
  unfixable-in-page** case: an empirical probe proved Chromium ignores the `lang` attribute for
  date inputs (explicit `lang="ro"` and `lang="en-GB"` still rendered `mm/dd/yyyy`) and formats
  purely by the **browser's language preference** (`navigator.languages[0]`), which the OS *region*
  (Moldova) does not override. So mm/dd/yyyy in the CRM is fixed per-machine by putting Romanian at
  the top of the browser's language list — no code change, and **no custom pickers** were built (a
  deliberate decision to avoid the risk for marginal benefit). Ships with the next TopHost upload;
  no edge redeploy required (the `_shared/pricing.js` change is behaviourally identical server-side,
  where the runtime is already UTC).

### ADR-056 — Angela CRM least-privilege: read-only dashboard, daily + towels only, enforced in RLS
- **Date:** 2026-06-18.
- **Decision:** the `angela` role now sees only three CRM tabs — Dashboard (read-only),
  Situația zilnică and Ștergare — with finance, photos and pricing hidden. In `admin/js/crm-app.js`
  a `ROLE_TABS` map drives tab visibility, clamps `setActiveTab`/`resolveTabFromHash` so a stale
  `#finance` hash cannot surface a hidden tab, and skips initialising the hidden modules. A
  `context.permissions.dashboardReadOnly` flag (true for Angela) makes the dashboard view-only:
  the add-reservation tool is hidden and unwired (`crm-sidebar.js`), the cash "mark paid" button is
  omitted, reservation cards are non-draggable with cell drop wiring skipped, and the reservation
  dialog opens with disabled fields and no save/cancel/SMS actions (`crm-dashboard.js`). Search stays
  available — it only reads. **Server-side**, migration `20260618150000` replaces the both-roles
  "CRM staff can manage reservations" policy with `Diana can manage` (ALL) + `Angela can read`
  (SELECT) + `Angela can update daily reservation fields` (UPDATE), and a `before update` trigger
  `enforce_angela_reservation_columns()` restricts Angela's UPDATEs to the daily-tab allowlist
  (`towel_cards_issued, adults, check_out, kids_ages, total_price`). Angela has no INSERT/DELETE
  policy, so add and hard-delete are denied outright.
- **Why:** UI hiding alone is cosmetic — a determined session could still write directly to the
  `reservations` table, which the old shared policy permitted. The dashboard's financial actions
  (mark paid, refund, confirmation SMS/email) already run through `requireStaffRole(['diana'])` edge
  functions, but add/room-swap/cancel are **direct** table writes that needed RLS. A blanket
  read-only policy was impossible because Situația zilnică legitimately writes five `reservations`
  columns (check-in towel cards + the guest-count/stay-extension edit), so a column-level trigger is
  the only way to keep those while blocking everything else (RLS cannot compare OLD vs NEW per
  column). Diana and the service role return early from the trigger and are unrestricted. Verified
  against the linked DB by simulating each role's JWT in rolled-back transactions: Angela's room
  swap, cancel and insert are rejected; her towel-card write succeeds; Diana passes the guard.
- **Consequence:** the boundary is now defense-in-depth (UI + RLS). Angela retains write access to
  the five daily-tab columns on any reservation — including `total_price` — because the guest-edit
  recomputes price; that is the intended daily capability, not a new one. **Deliberately scoped to
  reservations:** the owner chose (2026-06-18) to leave the hidden Prețuri/Poze tabs UI-only —
  `pricing_tiers`, `holidays`, `rooms`, `crm_photos` and the photo storage bucket keep their
  both-roles "manage" policies, so Angela could still write them via a crafted API call (she keeps
  the SELECT she needs for daily supplements). `reservation-cancel-notify` likewise still allows
  `angela` (notification only, no state change). If that risk appetite changes, the same
  Diana-manage/Angela-read split applies cleanly to those tables. Frontend changes ship with the
  next TopHost upload; the RLS migration is already live (applied via `db query --linked` +
  `migration repair`, per the migration-drift workflow).

### ADR-057 — Guest-initiated "add people" to a paid booking, paying only the price difference
- **Date:** 2026-06-18.
- **Decision:** a guest with a confirmed online-paid booking can add adults/children on
  `gestionare.html` (within the capacity of the villas they already booked) and pay only the price
  **difference** for the extra guests — via MIA QR for `+373` numbers or card Checkout otherwise,
  matching the booking rail rule (ADR-041/MIA). Each request is a row in a new
  **`public.reservation_changes`** ledger — deliberately **not** on `maib_payments`, whose every
  reconcile/refund/callback path keys off the *latest* row per booking group and would be hijacked
  by a difference payment. The MAIB **order id is the change id**, so callbacks route a difference
  to its ledger row and never to the booking's original payment. Capacity and the difference are
  **recomputed server-side** (`reservationChanges.ts`); the browser quote is advisory. The
  difference is `price(newParty) − price(oldParty)` at **current** tariffs, isolating the added
  guests so a tariff change since booking never leaks in. On payment the party (`adults`,
  `kids_ages`) is applied to the booking's rows **once** (claims `applied_at` atomically), the base
  `total_price` is **left immutable**, and a short localized SMS + email confirm the update. A zero
  difference (only free 1–2-year-olds) is applied instantly with no payment. New edge functions
  `reservation-change-create` + `reservation-change-status`; `maib-callback` (card, signature-
  verified) and `maib-mia-callback` (MIA, re-reads MAIB authoritatively) gained a change branch.
  **Finance CRM** surfaces each paid difference as its own dated **"online plătit diferență"** line
  in the Încasări tab and folds it into the online/commercial totals (paid-mode only). On self-serve
  (`reservation-cancel`) **and** CRM full-refund (`maib-refund`) cancellation, every paid difference
  is **auto-refunded** as its own MAIB transaction (idempotent; partial CRM refunds are excluded).
- **Why:** the booking total stays the originally-charged amount (read in many places — nights
  revenue, refunds, emails, exports), so a separate append-only ledger is both safer and the exact
  shape the owner wanted for the finance "difference" line. Keeping differences off `maib_payments`
  preserves all existing single-payment-per-group invariants. Server-side recompute prevents a
  tampered party/price from reaching MAIB, mirroring the booking price guard (ADR pricing-guard).
- **Consequence / hardening:** a pre-ship audit fixed four issues — (1) `applyBookingChange` wrote a
  non-existent `reservations.updated_at` (would have failed every apply; the table has only
  `created_at`); (2) a forged oversized `adults` could DoS `getUnitsNeeded`'s linear scan, now bounded
  to physical capacity first; (3) a superseded **card** checkout (uncancelable at MAIB) could be paid
  late and overwrite the party with a stale snapshot — a paid callback now applies only a still-
  `pending` change, plus a partial unique index enforces one open change per booking; (4) the MIA QR
  validity was cut 15→5 min to stay inside the `plata-mia` poll window. Known rare edges (logged for
  manual review): paying a difference at the instant of cancellation, or deliberately paying an
  abandoned/superseded card checkout — captured but not auto-applied/refunded. Mid-stay additions are
  priced over the full stay (a deliberate policy choice, not pro-rated). **Deploy:** migration
  `20260618160000_reservation_changes.sql` + functions `reservation-change-create`,
  `reservation-change-status`, `maib-callback`, `maib-mia-callback`, `reservation-cancel`,
  `maib-refund`; frontend ships with the next TopHost upload.
- **Post-ship audit + deploy (2026-06-18):** a second full review before deploy found and fixed three
  more issues — (1) self-serve `reservation-cancel` refunded the original booking payment *before* the
  add-guests differences, so a mid-way difference-refund failure stranded the booking active with the
  original already refunded and a retry blocked by the "payment not ready for refund" guard; the order
  is now **differences-first** (both `refundPaidChanges` and `createRefund` are idempotent, so a retry
  re-runs cleanly); (2) a concurrent double-submit tripped the one-open-change partial unique index as
  a raw 500 — `insertChangeRow` now maps `23505` to a retryable **409**; (3) added
  `supabase/functions/tests/reservationChanges.test.ts` (13 tests) covering the price-difference math,
  the capacity/DoS bounds, the add-only/superset rules, the once-only apply, and the 409 mapping (the
  module previously had none). **Deployed to prod 2026-06-18:** migration applied via `supabase db push
  --linked` (recorded in remote history; verified live — table + RLS + 1 staff-read policy + 6 indexes
  + realtime publication, no new security advisories), and all six edge functions deployed via
  `supabase functions deploy … --use-api` and smoke-tested (verify_jwt correct per function, new table
  queryable). The guest-facing UI goes live with the pending TopHost frontend upload.

### ADR-058 — Payment confirmation is exactly-once per booking group, not per reservation

A multi-villa booking is one `booking_group_id` with one reservation row per villa, and the
confirmation SMS/email is meant to go out once for the whole group. Some guests booking two villas
still received **two** texts. Production `notification_events` showed the signature unambiguously: two
`payment_confirmation` rows for the **same booking group**, different `reservation_id`s, sent <1s
apart, always on the **MIA QR** rail (e.g. group `9ee7b54d…` and `2d5f3375…`, one row from
`maib-mia-status`, one from `maib-mia-callback`). It was never CSS or a stale/cached frontend bundle —
the frontend grouped the booking correctly (single group, single `maib_payments` row).

**Root cause:** both MIA rails call `reconcileMiaBookingGroup` — the MAIB push callback
(`maib-mia-callback`) and the browser status poll (`maib-mia-status`). There is a time-of-check/
time-of-use gap between reading `maib_payments.status = 'pending'` and writing `'paid'`, spanning an
awaited authoritative MAIB lookup. Two calls inside that window both run `settleBookingGroupAsPaid`,
and each call's `paidReservations` can be a different subset of the group. The notification "owner" was
chosen from that per-call subset while the idempotency index is `unique(reservation_id, event_type)` —
so two settlements that owned different villas inserted two different rows and both texted the guest.
The reservation flip, the hold reinstate, and purchase tracking (`tracking_events`, keyed on the
group-stable `tracking_event_id`) are all already idempotent per group; only the notification leaked.

**Fix (correct-by-construction; no migration, no rail serialization):** the confirmation is now claimed
on a **booking-group-stable owner** — the lowest reservation id in the *whole* group, re-read inside
`notifyPaidReservations` rather than taken from the settled subset — so concurrent settlements compute
the identical key and the existing `unique(reservation_id, event_type)` index admits exactly one
confirmation; the loser collides (`23505`) and skips. The email aggregates the group's authoritative
paid villas. Serializing the rail with an atomic `maib_payments` claim was **rejected**: it adds a
crash-stranding window (mark paid → crash before settle → the poll's `status='paid'` early-return means
the booking never settles and no SMS is ever sent), and it is unnecessary once the side-effect is
itself idempotent — the same philosophy as the existing guarded UPDATEs and `tracking_events` dedup.
Regression test `supabase/functions/tests/bookingSettlement.test.ts` drives two racing settlements over
one group (the second seeing only a subset — the exact prod interleaving) and asserts a single
SMS + email keyed on the group owner. **Deployed to prod 2026-06-18:** shared module
`_shared/bookingSettlement.ts` rebundled into edge functions `maib-callback` (v20),
`maib-mia-callback` (v4), `maib-mia-status` (v2) via `supabase functions deploy … --use-api` (all
ACTIVE, `verify_jwt` preserved per `config.toml`: callbacks false, status true). No migration, no
frontend change — no TopHost upload required.

---

### ADR-059 — Per-country phone length validation (+373/+40/+380) and a lookup that tells guests when no reservation matches

Two guest-facing phone problems shipped together. (1) The phone field accepted any E.164-shaped
number (`/^\+\d{8,15}$/`), so a Moldovan (+373), Romanian (+40), or Ukrainian (+380) guest could
submit a number with the wrong digit count — a transposed, missing, or extra digit still passed —
landing a wrong contact number on the booking (and, for +373, on the MIA payment/SMS rail per
ADR-051). (2) The "Ai deja o rezervare?" SMS lookup always advanced to the "enter the 4-digit code"
step even when the phone had no active reservation: the backend silently sent no SMS (privacy-
preserving by design) while the UI told the guest a code was on its way, stranding them.

**Part 1 — country-specific length.** Moldova national numbers are 8 digits, Romania and Ukraine 9.
A single `isValidGuestPhone` helper enforces `^\+373\d{8}$` / `^\+40\d{9}$` / `^\+380\d{9}$` and falls
back to the generic `^\+\d{8,15}$` for every other country, so foreign guests are not over-restricted.
The three prefixes are mutually exclusive (order is irrelevant), and input is coerced with
`String(phone || '')` so the helper never throws on null/undefined. The guard is duplicated at all
guest entry points — checkout, the cancellation confirmation, and the lookup modal — and
authoritatively on the server in `_shared/reservations.ts` (`hasValidPhoneLength`, on the
`create-reservation` → `buildReservationRows` path), mirroring the codebase's existing "duplicate the
small validator" idiom (cf. `normalizeInternationalPhone`). The DB `guest_phone` CHECK
(`^\+[0-9]{8,15}$`) is deliberately kept as the broader backstop — every number the app now accepts is
a strict subset — so **no migration is needed** and no legacy row is invalidated.

**Part 2 — lookup honesty.** `reservation-lookup-start` already computed whether the phone has an
active reservation (to decide whether to send the SMS); it now returns that boolean as
`hasReservations`. The browser stops on the phone step with "Nu am găsit rezervări active pentru acest
număr." when `hasReservations === false`, and also handles the previously-unhandled `rateLimited`
response (which used to advance to a code step that could never verify) with a dedicated message. The
check is `=== false`, not `!result.hasReservations`, as a rollout-safety choice: a missing field — e.g.
the old function during the deploy window — falls through to the normal flow instead of falsely
erroring on every lookup. This is why **the backend is deployed before the frontend**.

**Tradeoff accepted by the owner:** surfacing "no reservation for this number" reveals whether a phone
has a booking, which enables enumeration. The existing rate limit is per-phone (5/10 min) and so does
not constrain probing across different numbers; an IP-based limit is the noted future hardening. This
was an explicit product request, made knowingly.

**Out of scope.** The staff CRM (`admin/js/crm-sidebar.js`, `payment_type:'office'`, direct insert)
keeps the loose generic rule — staff take phone bookings from any country and must not be
over-restricted, and that path never traverses the public `create-reservation` validator anyway. The
server `assertValidPhone` used to *match* existing reservations (lookup/cancel) also stays loose, so a
guest whose stored number predates this rule is never locked out of managing it.

**Tests:** per-country plus non-string cases in `tests/checkout.test.mjs` and `tests/anulare.test.mjs`,
a new Deno `supabase/functions/tests/reservationPhoneLength.test.ts`, and the
`hasReservations`/`rateLimited` wiring in `tests/reservation-lookup-refunds.test.mjs`. Full suite green
(234 Node + 81 Deno).

**Deployed to prod 2026-06-19:** edge functions `reservation-lookup-start` and `create-reservation`
redeployed via `supabase functions deploy` (linked project `mckchrviaawdxtsfytut`; `verify_jwt`
preserved per `config.toml`). Live smoke confirmed a non-matching number returns
`hasReservations:false` with no SMS, and a wrong-length +373 is rejected with "Guest phone must use a
valid international format." before any DB write. No migration. The frontend (`js/checkout.js`,
`js/anulare.js`, `js/booking.js`, `js/translations.js`) ships via the TopHost upload.

---

### ADR-060 — Site-wide rate limiting for the public Edge Functions

ADR-059 left an explicit gap: the SMS lookup is an enumeration oracle, and its only throttle was
per-phone (5/10min), which an attacker defeats by rotating the phone number on each request. More
broadly, almost every guest-facing Edge Function runs with `verify_jwt = true` but is called with the
public anon key — so "JWT-gated" really means "reachable by anyone with the key baked into the
frontend". The booking flow had no defence against a single source spamming SMS, holding inventory
with pending reservations, brute-forcing lookup codes, or driving outbound MAIB / tracking calls.

**One shared, DB-backed limiter.** A generic sliding window in `public.rate_limit_events (bucket, key,
created_at)` backs every endpoint. Edge isolates do not share memory, so the database is the only
correct shared counter (the same reason the existing per-phone limit counts DB rows). The decision is
taken inside a `SECURITY DEFINER` Postgres function `rate_limit_hit(bucket, key, limit, window)` in one
DB round trip. The count-then-insert is intentionally **lock-free**: under burst concurrency a handful
of requests may slip one over the limit, which is irrelevant for abuse protection and avoids
serializing every caller of a hot `global` bucket (the pre-existing per-phone limiter is racy for the
same reason). A blocked request is **not** recorded, so a flood already over the limit cannot keep
extending its own window or growing the table. The function is `revoke`d from `anon`/`authenticated`
and then **explicitly `grant`ed to `service_role`** — the Edge runtime calls it as the service role, and
revoking from `PUBLIC` strips the inherited grant, which would make every call error and (by the
fail-open rule below) silently disable rate limiting. Two `pg_cron` jobs prune: `rate_limit_events`
every 30 min (longest window is 10 min), and — for the first time — `reservation_lookup_codes`, which
had no cleanup and is read on the lookup path.

**Layered keys — and deliberately NO global bucket.** Each endpoint composes `ip` (best-effort
per-caller) and, where one exists, a per-resource key (`phone`, booking-group, change). An earlier
draft added a spoof-proof `global` ceiling to every endpoint as a backstop for empty/spoofed IPs; the
owner **rejected it**: a single site-wide cap is a circuit breaker that, when it trips (one attacker, or
one legitimate spike/marketing push), denies booking to *every* guest at once — unacceptable collateral
for a business whose revenue is bookings. The accepted trade-off is explicit: an attacker on rotating
IPs is not fully stopped by the rate limiter, and the cryptographic controls (manage tokens, MAIB
signature, reconcile-against-MAIB) remain the integrity guarantees. All limits live in one tunable
`RATE_LIMITS` map in `_shared/rateLimit.ts`.

**Per-endpoint policy (window in minutes):**

| Function | Keys (limit/window) | Why |
|---|---|---|
| `reservation-lookup-start` | phone 5/10 (ADR-059), ip 20/10 | SMS + enumeration oracle |
| `reservation-lookup-verify` | ip 40/10 | code brute force (per-lookupId already capped at 5) |
| `create-reservation` | ip 10/10, phone 6/10 | pending rows hold inventory (denial vector) |
| `track-event` | ip 120/1 | outbound analytics fan-out |
| `maib-mia-status` | ip 150/1, group 40/1 | poll re-confirms vs MAIB; legit ~17/min/booking; unknown id = cheap not_found |
| `reservation-change-status` | ip 150/1, change 40/1 | same, difference-payment poll |
| `maib-mia-callback` | ip 60/1 | unsigned; each valid id → outbound reconcile. IP cap sits far above MAIB's real volume; a dropped callback is non-fatal (browser poll reconciles) |
| `maib-callback` | **none** | gated by the MAIB HMAC signature; a per-IP cap could throttle the provider, so it is left to the signature |
| `maib-create-payment` | ip 30/10, group 12/10 | mints a MAIB session (now token-validated, see below) |
| `reservation-change-create` | ip 20/10 | token-gated but mints a MAIB session |
| `reservation-cancel` / `-extend-cash` / `-manage-details` | ip 60/10 | token-gated; cap vs token-guessing / DB probes |

**Closed the `maib-create-payment` auth hole.** It previously minted a MAIB payment session from
`bookingGroupId` alone — a server UUID, but a *capability* anyone holding it could spend. It now
validates the manage token (`validateManageTokenPhone`, the same helper `reservation-change-create`
uses) and asserts the token's phone owns every reservation in the group (`assertBookingBelongsToPhone`),
so a leaked or guessed group id can no longer drive the provider on a stranger's booking. The token TTL
(30 min) always outlives the payment session (5 min), so no legitimate retry/reload regresses; all
callers (checkout, the confirmation retry, the MIA page) already pass the token.

**Deliberately not limited:** the staff functions (`confirm-reservation-payment`, `maib-refund`,
`send-sms`, `send-email`, `reservation-cancel-notify`) are gated by `requireStaffRole`, and the cron
functions (`expire-cash-reservations`, `send-reminders`) by `requireSharedSecret` — adding a limiter
would be redundant and could throttle legitimate back-office bursts.

**Fail-open by design.** A missing key (stripped IP header) or any limiter error returns *allowed* and
logs — keeping the booking flow available beats strict enforcement. Blocked guests on
`reservation-lookup-start` reuse the existing `{ ok: true, rateLimited: true }` shape the browser
already handles (ADR-059); every other limited endpoint returns HTTP 429.

**Customer-facing message.** A 429 surfaces in the UI as a localized "Sorry — our systems flagged your
requests. Please try again in a few minutes." (`common.rateLimited`, ro/ru/en). `js/supabase.js` exposes
`isRateLimited(error)` which reads the status off the supabase-js `FunctionsHttpError.context` (the raw
Response), and the customer surfaces — checkout, the confirmation payment-retry (new `[data-retry-status]`
line), the manage page (cancel / extend / add-guests), and the SMS-code step — show that string instead
of their generic error. Background status polls stay silent: they self-heal by retrying, and legit
polling sits below the per-key budget anyway.

**Client IP, honestly.** On Supabase Edge Functions the client IP is the *first* `x-forwarded-for` hop
(Supabase's gateway sets it; their documented pattern reads `[0]`), so a caller-supplied header does not
become `[0]`; `rateLimitIp` additionally prefers a single-value vendor header (`cf-connecting-ip` etc.)
when present. Two realities keep IP imperfect: the header is empty on a meaningful share of requests
(then the limiter fails open for that call), and the trustworthy XFF position is platform-specific. With
no global backstop (by the decision above), this is mitigation that raises cost and bounds spend/abuse,
not a wall — an attacker on rotating IPs/proxies gets past the IP buckets. Limit values are a starting
point, tunable in one map, and may need adjustment once prod logs show real traffic.

**Tests:** Deno unit tests for the helper (`supabase/functions/tests/rateLimit.test.ts`: IP resolution,
fail-open on missing key / limiter error, explicit-false-only blocking, 429 mapping, RATE_LIMITS
well-formedness) and a Node wiring guard (`tests/rate-limiting.test.mjs`) that asserts the migration
shape (incl. the `service_role` grant), that every public function routes through the limiter, that **no
global/`'all'` bucket remains**, that `maib-callback` stays signature-gated with no limiter, that
`maib-create-payment` validates the token, and that the customer message is wired in all three languages
— plus a catch-all that forces any *new* Edge Function to be classified, so an unprotected endpoint
cannot ship silently. Full suite green (256 Node + 89 Deno).

**Deployed to prod 2026-06-19.** Order: (1) applied migration `20260619140000_rate_limiting.sql` (table
+ `rate_limit_hit` + `service_role` grant + 2 crons; idempotent), then (2) redeployed all 13 touched
Edge Functions (`verify_jwt` preserved per `config.toml`), then (3) the frontend (`js/supabase.js`,
`js/translations.js`, `js/checkout.js`, `js/confirmare.js`, `confirmare.html`, `js/gestionare.js`,
`js/booking.js`) via the TopHost upload. The frontend only adds a friendlier message, so the backend
went first without breaking it.

### ADR-061 — Cash pay-office wayfinding on the manage page + one canonical office address site-wide

**Date:** 2026-06-19.

**Problem.** A guest who picks *cash* lands on the manage page (`gestionare.html`,
`[data-cash-panel]`) with a countdown but no way to actually find the office: the only
address anywhere was a bare street ("str. Aerodromului 3") in the checkout disclaimer and the
Terms page, and the cash-hold panel showed no address at all. The owner asked for help to find
and reach the office.

**Decision.** Add a three-part location block inside the existing cash-hold panel: an address
card, a "Cum ajungi" directions button deep-linking to Google Maps, and a tappable phone card
(`tel:+37360120220`). It sits inside `[data-cash-panel]`, so it inherits that panel's
visibility (pending cash only) — **no new JS, no new visibility logic**. The directions link
targets the **office** coordinates `47.038340170580554,28.858273527875323` (the Chișinău pay
office), which is deliberately a *different* location from the resort/check-in directions link
on the confirmation celebration panel (`maps.google.com/?q=EcoVila+Orheiul+Vechi`, ADR/`MAPS_URL`).

**One canonical address string, kept literal in all three languages.** The full address is
`Str. Aerodromului 3, Wine Hotel, et.3, cab.301`, used verbatim everywhere it appears — the
manage-page card, the checkout cash disclaimer (modal + inline, ro/ru/en), and the Terms page
(`termeni-conditii.html` + its `docs/` source). It is **not** localized: the street was already
kept untranslated inside the RU/EN disclaimers, so a single literal string both matches that
convention and keeps wayfinding (the room "cab.301" a guest reads off the page) identical to the
physical signage. Implemented by repurposing the previously-dead `confirmare.officeAddress` key
to hold the full address (one source of truth, reused by the card); the card's label and the
directions button reuse the existing localized keys `confirmare.officeLabel` and
`confirmare.directions`. New CSS is a small `.cf-office*` family in `css/confirmation.css` that
reuses the existing `cf-` card/button tokens.

**Deliberately NOT changed — and why it stays frontend-only.** *(Superseded by ADR-062: the owner
later clarified the resort is in Old Orhei with no street address, so this email's address line was
removed entirely — making it a backend follow-up.)* The arrival-reminder email
(`_shared/notifications.ts`, `composeArrivalReminder`) still reads "Adresa: str. Aerodromului 3".
That line is the **check-in/arrival address for the stay**, a distinct concept from the cash pay
office — appending an office room number ("cab.301") there would misdirect a guest arriving to
check in. Leaving it untouched also keeps this change purely client-side: **no Edge Function
redeploy, no migration.** If the owner later wants the email address standardized too, that is a
separate function deploy.

**Scope.** `gestionare.html`, `css/confirmation.css`, `js/translations.js`, `checkout.html`,
`termeni-conditii.html`, `docs/termeni-conditii.md`. Verified in the static preview (address,
maps deep-link, `tel:` href, and all three localizations resolve). Ships via the TopHost upload.

### ADR-062 — Arrival-reminder email drops the address line entirely (resort is in Old Orhei, no street address)

**Date:** 2026-06-19.

ADR-061 left the arrival-reminder email (`_shared/notifications.ts`, `composeArrivalReminder`)
reading "...pe teritoriul complexului. Adresa: str. Aerodromului 3.", treating it as the check-in
address. The owner clarified the resort sits in **Old Orhei (Orheiul Vechi) and has no street
address there** — "str. Aerodromului 3" is the Chișinău pay office only, so naming it as the
arrival/check-in location was simply wrong.

**Decision.** Remove the address sentence from the email body; keep the no-pets notice
("...nu este permis pe teritoriul complexului."). The arrival **SMS** (`arrivalReminderSms`) never
carried an address, so the reminder is now address-free in every channel. No test asserted the body
(the existing test checks only the SMS), so none needed changing; the full Deno suite stays green
(89 passed).

**Deploy.** Backend change to one shared module, so it ships as an **Edge Function deploy of
`send-reminders`** — *not* a TopHost upload. Per the owner it is bundled with a separate pending
change and was deliberately left uncommitted/undeployed in this session.

---

### ADR-063 — Guest headline count is read from one booking-group row, never summed across rooms

**Date:** 2026-06-19.

A guest who booked **two hotel rooms** for a family of **3 adults + 4 children** (ages 7, 11,
11, 11) saw their confirmation page report **"6 adulți · 8 copii"** — exactly double. The admin
edit modal, the price (7.950 MDL) and the payment were all correct; only the headline guest count
on the guest-facing pages was wrong, and the doubling factor equalled the room count.

**Root cause.** The data model replicates the **full party on every room row** of a booking group
and *partitions* only the price. The server guarantees this: `pricingGuard.verifyReservationGroupPricing`
rejects any booking whose rows differ from the first in `adults`/`kids_ages`, computes the price
once from the first row with `units = rows.length`, then `splitTotal` divides the total across
rooms; `reservationChanges.applyBookingChange` rewrites **every** row in the group with identical
`new_adults`/`new_kids_ages`. So the correct reads are: **sum `total_price` across rows** (price is
split) but **take the party from a single row** (party is replicated).

`confirmare.js#formatGuests` and `gestionare.js#formatManagedGuests` instead did
`rows.reduce((s, r) => s + r.adults, 0)` and `rows.flatMap(r => r.kids_ages)`, summing the
replicated party across rooms. One room → correct; N rooms → party ×N. Everywhere else already read
a single row: `anulare.js` (`reservation.adults`), the manage edit modal and add-guests flow
(`reservations[0]`/`rows[0]` as the primary), the admin CRM (per-room `reservation.adults`), and the
confirmation email/SMS (which carry no party count at all). Those were never affected.

**Decision.** Both formatters now read the party from the primary row (`rows[0]`) — `adults =
Number(primary.adults || 0)`, `kids = primary.kids_ages` — instead of aggregating. Price totals are
untouched (still summed, which is correct). A scope sweep (`reduce`/`flatMap`/`forEach` over
`adults`/`kids_ages` across all of `js/` and `admin/js/`) confirmed these were the only two sites
that collapsed a booking group into a single headline party count; no other bug of this kind exists.

**Admin towels — deliberately NOT changed.** `admin/js/crm-daily.js#guestCount` returns the full
per-room party and feeds the daily towel-card count (`towelCardsFor`). For a multi-room booking each
room card therefore suggests towels for the whole family, with a manual `towel_cards_issued`
override. Whether that is over-issuance or intended per-room provisioning is a staff-workflow
question, not a guest-facing display bug, so it is left for the owner to decide rather than silently
altered.

**Tests.** New `tests/guest-party-display.test.mjs` exercises both exported formatters against the
exact 2-room report scenario and asserts the result is independent of room count and never the
doubled output (8 cases). The two modules now export `formatGuests` / `formatManagedGuests` for this
(matching how `anulare.js` exports its helpers). Full suite green: Node 264 passed, Deno 89 passed.
Also verified in-browser on the running static server — both pages render "3 adulți · 4 copii".

**Deploy.** Frontend-only (two `.js` files); ships as a **TopHost upload** of `js/confirmare.js` and
`js/gestionare.js` — no migration, no Edge Function deploy. The test file is repo-only.

---

### ADR-064 — Low-stock urgency cue on the booking cards ("only N left for your dates")

**Context.** The accommodation cards showed price and availability but nothing to convey scarcity. A
genuine low-stock signal nudges guests to book while staying truthful — the resort really does sell
out of a given type on popular dates.

**Decision.** Each card surfaces a low-stock cue once live availability for the *chosen* range drops
to **3 units or fewer** (`SCARCITY_THRESHOLD`) for a type the party can actually book. The trigger is
a pure, unit-tested helper `calendar.getScarcityState({ availableCount, neededUnits, isAvailable,
threshold })` → `{ active, count, isLastOne }`. `booking.js` calls it only in the dates-selected
branch of `getCardInfo`; the preview (no dates) and party-unavailable branches carry an inert
`INACTIVE_SCARCITY`, so the cue can never appear before real dates are chosen.

**Presentation — deliberately plain, not a badge.** The cue is rendered *inline on the card's own
availability line* (`data-card-availability`), reusing the slot and typography that shows "first free
date" while browsing, instead of a separate pill. It is warm-amber plain text (`--scarcity-ink
#99490F`, from the existing `.facility-heat-banner` "heat" family — not alarm-red) with a small
breathing status dot (`::before`, `@keyframes scarcityBreathe`, disabled under
`prefers-reduced-motion`). Exactly one unit left escalates to terracotta (`#8A3A12`) with singular
copy. Copy is localised in ro/ru/en with singular/plural forms (`booking.scarcityLast` /
`booking.scarcityFew`); the wording is gender-correct without per-type strings because the RO
accommodation nouns are all feminine (*căsuță/cameră* → "disponibilă/disponibile") and the RU ones
all masculine (*домик/номер* → "последний" / neuter "осталось").

**Tests.** `tests/booking-core.test.mjs` exercises `getScarcityState` across the threshold edges
(>3 inert, 3 active, 1 → `isLastOne`, sold-out/party-unavailable inert, derived availability,
configurable threshold). `tests/booking-page.test.mjs` asserts the cue rides the availability line
(no pill element or styles), is plain warm text with a breathing dot, is motion-safe, and is
localised in every public language. Full suite green: Node 266 passed. Also verified in-browser on
the running static server — no cue without dates; amber base / terracotta last-one.

**Deploy.** Frontend-only — no migration, no Edge Function. Ships as a TopHost upload of
`css/booking.css`, `js/booking.js`, `js/calendar.js`, and `js/translations.js` (`rezervari.html` is
unchanged — the cue reuses an existing element). Test files are repo-only.

---

### ADR-065 — Email is optional for staff (office) reservations; the public path still requires it

**Context.** The CRM "Adaugă rezervare" form already let staff submit without an email, but a blank
field was silently stored as the company inbox `rezervari@ecovila.md`, because
`reservations.guest_email` was `NOT NULL` with a check requiring an `@`. Walk-ins often have no
email, and fabricating one contradicts the deliberate no-stand-in stance taken for `guest_phone`
(ADR-059) — and the UI gave no hint the field was optional.

**Decision.** Make email genuinely optional for staff bookings. The migration only **drops the
`NOT NULL`** on `guest_email`: the existing `reservations_guest_email_check
( position('@' in guest_email) > 1 )` already permits `NULL` — a CHECK constraint passes when its
expression evaluates to `NULL`, not just `TRUE` — so a `NULL` email is accepted while malformed
non-null values (`''`, `'foo'`) stay rejected. The CRM row builder
(`admin/js/crm-sidebar.js`) stores `null` when the field is blank instead of the stand-in address,
and the form label reads **"Email (opțional)"** (`admin/dashboard.html`, `.crm-field-optional`).

**The public path is unchanged.** `create-reservation` still hard-requires a valid email
(`_shared/reservations.ts`, `EMAIL_PATTERN`), so only staff-added `office` reservations can be
emailless — guest bookings always carry one.

**Senders are null-safe at one chokepoint.** `_shared/providers.ts` `sendEmail` now no-ops (returns
`{ skipped: true }`) when there is no recipient, *before* reading any `RESEND_*` env — mirroring the
`skipped` shape the SMS path already returns. That single guard protects every sender (arrival
reminders, cancellations, change confirmations) from a Resend 422 on an emailless office
reservation, while the SMS still dispatches independently (`dispatchNotification` and the cancel
flows use `Promise.allSettled`; `reservationChanges` already guarded `if (emailTo)`). The functions
that send to `guest_email` for reservations that can now be emailless — `send-reminders`,
`reservation-cancel`, `reservation-cancel-notify` — were redeployed; payment/settlement functions
never touch `office` reservations.

**Tests.** `tests/admin-crm.test.mjs` asserts a blank email stores `null` (not a stand-in) and that
the field is labelled optional and never `required`. A new `supabase/functions/tests/providers.test.ts`
asserts empty/whitespace/array recipients skip the provider call (no env needed) while a real
recipient still posts. Full suite green: Node 268, Deno 91.

**Deploy.** Migration `20260619160000_optional_guest_email.sql` applied to prod via
`supabase db query --linked` + `migration repair` (the drift-aware path — see the migration-drift
note); `send-reminders` / `reservation-cancel` / `reservation-cancel-notify` redeployed with
`verify_jwt` preserved from `config.toml`. The frontend (`admin/dashboard.html`,
`admin/js/crm-sidebar.js`, `css/crm.css`) ships as a TopHost upload — pending.

---

### ADR-066 — Children require a per-type adult-supervision minimum on the booking page

**Context.** `rezervari.html` let a party add children with far too few adults. The availability
gate `pricing.isTypeAvailableForParty` only required **one adult per room for every type**
(`adults >= neededUnits`), and because children also spill into a room's empty adult slots (a
deliberate billing detail), a single adult could pull in a pile of children — e.g. **1 adult + 5
children in a large villa** read as bookable.

**Decision.** Introduce a per-type child-supervision minimum, enforced **per room** and only when
children are present: **1 adult per room for hotel rooms and small villas, 2 adults per room for
large villas**. Each `ROOM_TYPES` entry gains a `minAdultsForChildren` field (small 1, large 2,
hotel 1) and the predicate becomes
`adults >= neededUnits * (kids > 0 ? minAdultsForChildren : 1)`. When a party exceeds the limit the
card flips to the existing **"Indisponibil / Недоступно / Unavailable"** badge
(`booking.unavailableForParty`) and hides the reserve button — no new copy needed. Adults-only stays
are unaffected (a lone adult can still book a large villa with no kids).

**Billing is untouched.** `isTypeAvailableForParty` is an availability predicate only — it is never
called by `calculateStayPrice`, `getUnitsNeeded`, or `calculateBillableGuests`, and the billing floor
(`minimumAdults`) is unchanged. The new gate is strictly *stricter* than before, so anything still
bookable was already valid at checkout. Both `pricing.js` copies (`js/` and
`supabase/functions/_shared/`) were kept byte-identical to avoid drift; the server copy is inert (no
Edge Function calls the predicate), so **no function deploy is required**.

**Tests/verify.** 14 hand-checked party cases (large 1A+1K → unavailable; large 2A+2K → available;
hotel/small 1A+2K → available; large 1A+5K → unavailable). Live in-browser DOM confirmed
1A+1K → large `Indisponibil` with small/hotel available, and 2A+1K → large available. Full suite
green.

**Deploy.** Frontend `js/pricing.js` ships in this TopHost upload. `_shared/pricing.js` synced
in-repo only.

---

### ADR-067 — Site-wide asset cache-busting via a shared `?v=` version stamp

**Context.** Every page referenced its CSS/JS with no version query, and `.htaccess` sets no cache
policy, so returning visitors could keep running stale CSS/JS from heuristic browser caching after a
deploy — including the admin CRM.

**Decision.** Stamp a single shared `?v=<version>` token onto **every local stylesheet and script
reference across all shipped HTML** (root pages + `en/` + `ru/` + `admin/`). A single global token
(not per-file content hashes) is intentional: bumping it refetches *every* asset at once, which is
the "everyone sees the new build" behaviour the owner asked for. The mechanism is a reusable script
`scripts/stamp-asset-versions.mjs` (`npm run bump:assets [version]`, default `YYYYMMDD`) that walks
the TopHost deploy entries, rewrites local `.css`/`.js` `href`/`src`, **replaces** an existing `?v=`
in place (re-runnable, never stacked), and skips external / protocol-relative / `data:` URLs (Google
Fonts, the Supabase CDN, etc.). First bump: **`?v=20260619` across 15 HTML files, 146 references.**

**Why HTML-level stamping is sufficient.** There are no CSS `@import`s, no `type="module"`/dynamic
JS imports, and no runtime-loaded local scripts, so every css/js asset is reachable from an HTML
tag. For the new token to be seen the HTML itself must be refetched; since `.htaccess` sets no
long-cache and a freshly re-uploaded HTML file has ~0 heuristic freshness, browsers revalidate it
promptly. (Optional future hardening — explicit `Cache-Control`: HTML `no-cache` + versioned assets
`immutable` — was left out to stay in scope.)

**Tests.** `tests/asset-versioning.test.mjs` unit-tests the stamper (adds/replaces the token across
all path styles, skips external/data URLs, leaves html-page links and images alone, `YYYYMMDD`
default) and adds a **regression guard** that no shipped HTML page contains an unversioned local
css/js reference. The exact-URL assertions in `booking-page`, `checkout`, `legal-pages`, and
`supabase-wiring` tests were relaxed to tolerate the `?v=` token. Full suite green: Node 276.

**Deploy.** Frontend-only — a TopHost upload of all HTML (plus the unchanged css/js they reference).
Re-run `npm run bump:assets <version>` on any future deploy that changes CSS/JS.

---

### ADR-068 — Guest complaints page + admin "Probleme" tab + check-in welcome SMS

**Context.** Guests had no channel to flag problems with their stay, and staff had no triage surface
for such reports. The owner asked for a public `ecovila.md/complaints` page (phone-OTP login, even
for long-past stays), an admin tab visible to both Diana and Angela, and a localized welcome SMS
linking the page when a guest checks in.

**Decision — guest flow.** A new `complaints.html` reuses the existing phone-OTP pattern. Three
public edge functions (`complaint-login-start`, `complaint-login-verify`, `complaint-submit`,
`verify_jwt=true`, all rate-limited per ADR-060) back it. The login-code SMS (`composeLookupCodeSms`)
is now **localized RO/RU/EN** from the caller's page language, which also localizes the existing
reservation-lookup OTP (`reservation-lookup-start` passes the browser language). Login storage
**reuses `reservation_lookup_codes`**; the login-code hash uses a distinct `complaint_login_code` prefix so a
complaint code can never satisfy `reservation-lookup-verify` (cross-redeem is unit-tested). Verify
mints a 30-minute `complaint_sessions` token — a dedicated store, deliberately **isolated** from the
reservation-management manage-token so a complaint login grants no booking-management capability.
Eligibility = the phone has ≥1 **paid** reservation (any date). The "Vreau anonim" toggle is **fully
anonymous**: anonymous rows persist no phone/name/reservation (DB `complaints_anonymous_identity_check`
constraint), so they are unlinkable rather than merely hidden.

**Decision — admin.** A `probleme` tab (added to `TAB_NAMES` and `ROLE_TABS.angela`) with a
current/archive switch and per-row "Mark as solved". A **per-staff** unread badge counts complaints
created after that user's own `complaint_read_state.last_seen_at`, cleared when they open the tab.
The list/badge update live via realtime on `public.complaints`. Complaint text renders via
`textContent` only (no innerHTML) so a description cannot inject markup. Inserts are service-role only
(no insert RLS policy); both roles get read + update (mark-solved).

**Decision — welcome SMS.** Fires from the existing CRM check-in action (`saveCheckIn` →
`send-checkin-welcome`, staff-gated), not a date cron, so it lands on real arrival. It is SMS-only
(empty email recipient → `sendEmail` no-ops) and deduped via `notification_events`
(`checkin_welcome`, keyed on the booking-group owner) so multi-villa bookings / re-toggled check-ins
send exactly once. Copy is localized RO/RU/EN within one segment (RO/EN ≤160, RU ≤140) and the
lengths are asserted in tests.

**Tests.** `tests/complaints.test.mjs` (wiring: migration, functions, page, admin, htaccess, i18n)
and `supabase/functions/tests/complaints.test.ts` (category/description/hash helpers, cross-redeem
safety, welcome-SMS localization + length bounds). Full suite green: Node 302 + Deno 96.

**Deploy.** Apply `20260619170000_complaints.sql`; deploy the 4 new functions **plus the changed
`reservation-lookup-start`** (OTP localization); TopHost-upload the frontend (`complaints.html`,
css/js, admin, `.htaccess`). The clean `/complaints` URL is served by an `.htaccess` rewrite.

---

### ADR-069 — Admin "Probleme" card redesign: uniform tiles + click-to-expand detail modal

**Context.** The ADR-068 "Probleme" tab shipped functional but visually weak: one full-width card
per row, ragged heights (a one-word report sat as tall as a paragraph), no category cues, and no way
to read a long complaint without the card growing unbounded. The owner asked for a better-looking
page where **cards are always the same size**, long text is cropped unless expanded, and the same
treatment applies to the active (current) tab — as the last step before the ADR-068 frontend goes to
prod.

**Decision — layout.** The list is a responsive grid (`repeat(auto-fill, minmax(360px, 1fr))`) of
fixed-dimension tiles. Uniform height is *deterministic*, not `align-items`-dependent: the
description is locked to a 3-line box (`height: 4.5em` + `-webkit-line-clamp: 3` + `overflow:hidden`)
and the footer is forced onto a single line (`flex-wrap: nowrap`; the guest name truncates with
ellipsis while the phone link and action stay `flex: none`). So `head + clamped-text + 1-line-footer`
sums to the same height for every card regardless of content — verified at 192px across long, short,
and one-word descriptions in 1/2/3-column layouts. Cards are colour-accented per category (moss /
clay / teal / sage via a `--accent` custom property driving the left strip, dot, and chip tint), the
tabs became a segmented control, and a live result count sits beside them.

**Decision — detail modal.** Clicking a card (mouse, or Enter/Space when focused) opens a centered
dialog with the **full, unclamped** description, the guest identity, and the same resolve action.
Clicks on the in-card phone link or resolve button are excluded via `event.target.closest('a, button')`
so they keep their own behaviour. The modal is a lazily-created singleton appended to `<body>`
(`z-index: 1000`, above all CRM chrome at ≤60, and outside any transformed ancestor so `position:
fixed` is viewport-anchored); it closes on the ✕ button, backdrop click, or Escape, locks body scroll
while open (`.crm-modal-open`), and restores focus to the opener on close. The card uses a short
"Rezolvă" label to protect the single-line footer; the modal shows the full "Marchează rezolvată".

**Safety.** Unchanged from ADR-068 — every guest-supplied value (description, name, phone) is still
written with `textContent`; only the fixed feather-style icon set uses `innerHTML`, from trusted
module constants that never touch complaint data. The public module API (`init`, `showPanel`,
`setView`, `renderList`, `buildCard`) is unchanged, so `crm-app.js` wiring is untouched.

**Tests.** No new tests — this is a presentational change to the admin card builder/CSS with no new
data paths; the existing `tests/complaints.test.mjs` wiring assertions still pass (Node 303). Verified
in a local dev server: identical 192px heights, ellipsis crop, modal open/close (current → resolve
button, archive → "Rezolvată" pill), body-scroll lock, mobile single-column with no footer overflow,
and a clean console.

**Deploy.** Frontend-only; no migration, no functions. Ships with the still-pending ADR-068 TopHost
upload under the existing unserved `?v=2026061901` token (bumped in 7a35de7 for this deploy), so
caches bust naturally — no asset re-bump. Files: `admin/dashboard.html`, `admin/js/crm-complaints.js`,
`css/crm.css`.

---

### ADR-070 — SPA & dining facility modals on the `en/`/`ru/` homepages (parity with RO)

**Context.** The Romanian homepage (`index.html`) has an interactive **facility detail modal**: a
"Descoperă zona SPA" CTA in the SPA section and a "Vezi ce este inclus" CTA in the restaurant section,
each opening a `[data-facility-modal]` dialog (photo gallery + localized title/body/highlights, plus a
"all pools heated" heat banner for SPA), driven by `js/facilities.js`. The localized homepages
`en/index.html` and `ru/index.html` were forked without any of it — the two CTAs, the modal markup, and
the `facilities.js` script tag were all absent, so EN/RU visitors got static SPA/restaurant sections with
no way to open the gallery+detail view their RO counterparts have.

**Decision.** Port the feature verbatim into both localized pages, mirroring the RO markup but with
localized fallback text (the live text is supplied by `data-i18n` either way):

- SPA section gains `<div class="showcase__cta"><button … data-facility-open="spa" data-i18n="showcase.spa.cta">`.
- Restaurant section gains `<div class="image-hero__cta"><button … data-facility-open="dining" data-i18n="showcase.restaurant.cta">`.
- The full `[data-facility-modal]` dialog is added before the script block (close `aria-label` localized
  to "Close"/"Закрыть"; `data-facility-highlights-label` fallback "What awaits you:"/"Что вас ждёт:").
- `<script src="/js/facilities.js?v=2026061901">` is added after `main.js`.

No JS, CSS, or translation changes were needed: every `data-i18n` key the feature uses
(`showcase.spa.cta`, `showcase.restaurant.cta`, `facilities.highlightsLabel`, the full `facilities.*`
content set) already exists in all three locales in `js/translations.js`, and `facilities.js` already
guards `if (!modal) return` and treats the cards-list as optional, so it runs correctly on a
CTA-only homepage. After the change the `data-i18n` key set and local `<script>` set on all three
homepages are identical (verified by diff); only human-readable text and the per-locale meta/schema
differ.

**Tests.** No new automated tests — frontend-only static-HTML parity change with no new data paths.
Verified in a local dev server: EN SPA modal opens with English content ("SPA & Relaxation", "What
awaits you:", 10 highlights, gallery), RU dining modal opens with Russian content ("Питание
All-Inclusive", 10-photo gallery), and a clean console on both.

**Deploy.** Frontend-only; no migration, no functions. Ships with the still-pending ADR-068 TopHost
upload under the existing unserved `?v=2026061901` token, so caches bust naturally — no asset re-bump.
Files: `en/index.html`, `ru/index.html`.

---

### ADR-071 — Localize the i18n strings that bypassed the translation system (aria-labels, conference labels, reserve button)

**Context.** An audit of every `data-i18n` key (243 distinct, all resolving; `ro`/`ru`/`en` at
parity) confirmed the data layer was complete — but several user-facing strings bypassed the i18n
system entirely and stayed Romanian for EN/RU visitors:

- Button **aria-labels** were never translated: `applyLanguage()` in `js/main.js` only set
  `textContent`, never attributes. Affected the guest counter ± buttons ("Scade/Adaugă adulți/copii"),
  calendar nav ("Luna precedentă/următoare"), modal close buttons ("Închide"), `.guest-picker`
  ("Persoane"), `.booking-amenities` ("Facilități incluse") and `.photo-stack` ("Zona SPA").
- The conference **"Telefon:" / "E-mail:"** labels and the booking-detail modal **"Rezervă acum →"**
  button were hardcoded with no `data-i18n`.
- The static `en/`/`ru/` homepages — which do **not** run `applyLanguage` (they use the per-folder
  `data-static-lang-select` switcher) — had those same strings hardcoded in Romanian.

**Decision.**

- Extend `applyLanguage()` to also translate attributes: `data-i18n-aria-label`→`aria-label`,
  `data-i18n-placeholder`→`placeholder`, `data-i18n-title`→`title`. The literal attribute is kept as a
  no-JS / RO fallback. This runs on every dynamic interior page that loads `main.js`.
- Add 13 keys × 3 locales to `js/translations.js`: `conference.phoneLabel`, `conference.emailLabel`,
  `booking.reserveNow`, and `aria.{close,guests,spaZone,decreaseAdults,increaseAdults,decreaseChildren,increaseChildren,prevMonth,nextMonth,facilitiesIncluded}`.
- Wire the dynamic pages (`rezervari.html`, `site.html`, `confirmare.html`) via `data-i18n` /
  `data-i18n-aria-label`. The `rezervari.html` reserve button already carried `data-i18n="booking.select"`
  (owned by `booking.js`) and was left untouched.
- Hardcode the correct per-locale text on the static homepages (`en/index.html`, `ru/index.html`);
  `index.html` (RO) was already correct.

**Intentionally left RO.** The legal pages (`termeni-conditii.html`, `politica-confidentialitate.html`)
declare "Textul juridic este afișat în limba română"; `admin/` is a RO-only staff tool; brand terms
(EcoVila, the "All-Inclusive" badge), emails/address, and interior-page `<title>` tags (canonical RO for
SEO — one URL serves all languages) are deliberately not translated.

**Tests.** No new automated tests — frontend-only, no new data paths. Verified on a local dev server
across RO/EN/RU: `rezervari.html` aria-labels switch language live (EN "Decrease adults" /
"Previous month" / "Included facilities" / "Close"; RU equivalents), `site.html` conference labels +
reserve button localize, and the `en/`/`ru/` homepages render their hardcoded labels/button. Clean
console on all.

**Deploy.** Frontend-only; no migration, no functions. Because this changes `js/main.js` and
`js/translations.js`, the shared cache-bust token is bumped `2026061901 → 2026062001` (ADR-067), so this
upload also carries the still-pending ADR-068 and ADR-070 frontend. Files: `js/main.js`,
`js/translations.js`, `rezervari.html`, `site.html`, `confirmare.html`, `en/index.html`,
`ru/index.html`, plus the site-wide `?v=` bump on all shipped HTML.

---

### ADR-072 — Transactional SMS: drop the redundant "EcoVila:" body prefix and Romanian diacritics

**Context.** Every transactional SMS body (lookup-code OTP, expired-cash cancellation, booking-change
confirmation) opened with a literal `EcoVila:` prefix, and the Romanian copy carried diacritics
(`ă/â/î/ș/ț` — "anulată", "Puteți", "actualizată"). Two costs: (1) the SMS.md sender is already the
alphanumeric originator `SMSMD_FROM` = "EcoVila", so the handset shows "EcoVila" as the sender and the
in-body prefix merely duplicated it; (2) any non-GSM-7 character (the diacritics) forces the whole
message into UCS-2 encoding, which drops the per-segment limit from 160 to 70 chars and can split a
one-segment SMS into two billable parts.

**Decision.** Remove the `EcoVila:` prefix from all three locales of `composeLookupCodeSms`
(`reservationManage.ts`) and of `expiredCashCancellationSms` / `bookingChangeSms` (`notifications.ts`),
and strip diacritics from the Romanian variants ("anulata", "Puteti", "actualizata"). Russian keeps
Cyrillic (unavoidably UCS-2); English was already plain ASCII. Email copy is untouched — this is only
about SMS, where length and encoding are billed.

**Tests.** `reservation-manage.test.ts` asserted `ru.includes('код')`; the RU body now starts with a
capital "Код", so the check was relaxed to `.toLowerCase().includes('код')` (still proves the RU SMS is
translated). Full `deno task test` suite green (97 passed).

**Deploy.** Backend-only; no migration. Takes effect only when the functions importing these shared
composers are redeployed (lookup/OTP, cash-expiry cancellation, booking-change). **Not yet deployed —
pending owner sign-off.** Files: `supabase/functions/_shared/notifications.ts`,
`supabase/functions/_shared/reservationManage.ts`,
`supabase/functions/tests/reservation-manage.test.ts`.

---

### ADR-073 — Off-platform daily database backups to Google Drive + OneDrive

**Context.** Booking data lived only inside Supabase. We wanted an independent, owner-controlled copy
that survives a Supabase account/project loss, without standing up new infrastructure or a paid service.

**Decision.** A scheduled GitHub Actions workflow (`.github/workflows/backup.yml`, 02:30 UTC daily +
manual `workflow_dispatch`) runs `scripts/backup-supabase.sh`, which dumps roles/schema/data plus a
`public.reservations` CSV into a dated tarball and `rclone copyto`s both the tarball and a standalone
CSV to two remotes (`gdrive`, `onedrive`), then prunes copies older than 90 days. Configuration travels
as two GitHub secrets: `SUPABASE_DB_URL` (the Session Pooler / IPv4 connection string) and
`RCLONE_CONF_BASE64` (base64 of the local `rclone.conf`). Full runbook in `docs/BACKUP_SETUP.md`.

**Unencrypted by choice.** The tarball and CSV contain guest PII and are stored unencrypted so restore
is dead-simple (double-click the CSV). The mitigation is access control — both Drive folders stay
private. The script is crypt-ready: wrapping the remotes in an `rclone crypt` layer later needs no
script change.

**Status.** Code committed, but the pipeline is inert until the owner does the one-time setup —
authorize the two rclone remotes locally and add the two GitHub secrets. Until then each scheduled run
fails harmlessly (missing secrets, no side effects). No application code, migration, or edge function is
affected. Files: `.github/workflows/backup.yml`, `scripts/backup-supabase.sh`, `docs/BACKUP_SETUP.md`.

---

### ADR-074 — 1080p homepage hero video with progressive (play-as-it-buffers) playback

**Context.** The homepage hero served a soft 720p file (`assets/videos/ecovila-hero.mp4`,
1280×720, ~1 Mbps, 3.8 MB). Two unused 1080p masters already lived in the repo root:
`ecovilavideo.mp4` (HEVC — Safari-only support) and `ecovilavideo-web.mp4` (H.264). We wanted
real 1080p without making visitors download the whole clip before it starts.

**Decision.** Re-encoded `ecovilavideo-web.mp4` into two web-tuned, faststart 1080p sources with
audio stripped (the hero is muted): `assets/videos/ecovila-hero-1080.webm` (VP9, ~7.9 MB) and
`assets/videos/ecovila-hero-1080.mp4` (H.264 high, +faststart, ~10 MB), both 1920×1080 at
~2.3–2.8 Mbps. The `<video>` in `index.html`, `en/index.html`, `ru/index.html` now lists the WebM
first (Chrome/Firefox/Android) with the MP4 as the universal fallback (Safari), and
`preload="metadata"` → `preload="auto"`. The old 720p file is deleted.

**"YouTube-like" buffering is progressive download, not adaptive streaming.** HLS/DASH would be
overkill for a 28 s muted loop on shared hosting. Two ingredients deliver play-as-it-buffers: the
`moov` atom at the **front** of the MP4 (`-movflags +faststart`) and Apache serving the file with
`Accept-Ranges: bytes`, which TopHost does by default for static files. `.htaccess` now also pins
`video/mp4`/`video/webm` MIME types and a 1-year cache (the version is in the file name, so a
re-encode is a new URL — safe to cache hard).

**Encode recipe** (re-run when the master changes):

```
ffmpeg -i ecovilavideo-web.mp4 -an -c:v libx264 -profile:v high -crf 27 \
  -maxrate 3500k -bufsize 7000k -preset slow -pix_fmt yuv420p \
  -movflags +faststart assets/videos/ecovila-hero-1080.mp4
ffmpeg -i ecovilavideo-web.mp4 -an -c:v libvpx-vp9 -crf 36 -b:v 2000k \
  -row-mt 1 -pix_fmt yuv420p assets/videos/ecovila-hero-1080.webm
```

**Status.** Code committed and pushed to `main`; `dist/tophost` rebuilt via
`npm run prepare:tophost`. Goes live once the folder is uploaded to TopHost — no backend,
migration, or edge function involved. The root master `ecovilavideo-web.mp4` is intentionally
retained as the re-encode source; it is root-level and not in the upload manifest, so it is never
deployed. Files: `assets/videos/ecovila-hero-1080.{mp4,webm}`, `index.html`, `en/index.html`,
`ru/index.html`, `.htaccess`.

---

### ADR-075 — Pre-production audit sweep: two fixes (hero parity + robots /admin/)

**Context.** Before a production push, ran a full-codebase audit: node + deno test suites
(303 + 97 green), JS parse / TS type-check, pricing client↔server parity, XSS surfaces
(dynamic data uses `textContent`, only developer translation strings reach `innerHTML`), CORS
allowlisting, tabnabbing, `parseInt` radix, duplicate element IDs, broken local links/assets,
`<img>` alt coverage, translation-key parity (425 keys identical across ro/ru/en, no undefined
referenced keys), canonical/hreflang/sitemap/og:image/JSON-LD validity, guarded `JSON.parse`
(frontend + edge functions), `noindex` scope, and merge-conflict markers. The codebase was clean;
the audit surfaced two issues.

**Fix 1 — hero video parity (`site.html`).** ADR-074 swapped the homepage trio to the 1080p
hero sources and deleted the old 720p `ecovila-hero.mp4`, but the legacy `site.html` landing
(still in the TopHost upload manifest and asserted by `tests/landing.test.mjs`) was missed and
left pointing at the deleted file — a broken reference that also failed the asset-existence test.
Updated its `<video>` to the same WebM-first + MP4-fallback sources and `preload="auto"`.

**Fix 2 — `robots.txt` admin exclusion.** robots.txt groups do not inherit, so the named
crawler groups (Googlebot, Bingbot, the AI bots, etc.) carried only `Allow: /` and were not
covered by the `Disallow: /admin/` that lived solely in the `*` group — i.e. a named search bot
was technically permitted to crawl `/admin/`. Practical risk was already nil (admin pages are
`noindex` and auth-gated), but added `Disallow: /admin/` to every named group as defense-in-depth.

**Status.** Both fixes committed and pushed to `main`; `dist/tophost` rebuilt via
`npm run prepare:tophost`. Frontend-only, ships with the ADR-074 upload — live on next TopHost
upload. Files: `site.html`, `robots.txt`.

---

### ADR-076 — Localized FAQ pages (`/ru/voprosy.html`, `/en/faq.html`) + i18n cross-language link fixes + Cyrillic brand schema

**Context.** The homepage trio (ADR-016) has distinct per-language URLs with hreflang, but
every interior page was single-URL with client-side JS translation — so the RU/EN FAQ had no
crawlable URL, no hreflang, and was invisible to search in those languages (the interim
three-language `@graph` of FAQPage entities on the one RO URL, ADR-024, was non-standard).
Separately, a reserve button on the `en/`/`ru/` homepages 404'd, and the brand was spelled in
Latin everywhere (`EcoVila`/`Eco Vila`), giving no relevance signal for the common Cyrillic
query "эко вилла". Resolves the FAQ-split open question carried since ADR-024.

**Localized FAQ pages.** Added static, fully-translated `/ru/voprosy.html` and `/en/faq.html`
(homepage-trio model: hardcoded per-language copy, `data-static-lang-select`, absolute
asset/link paths). Each carries a self-canonical, a reciprocal hreflang cluster
(ro/ru/en/x-default → RO), localized title/description/og, and ONE `FAQPage` JSON-LD in its own
language. The RO `intrebari-frecvente.html` was converted dynamic→static and its `@graph`
trimmed to a single RO FAQPage (the RU/EN FAQPage moved to their own URLs). `sitemap.xml` gained
the two URLs plus a hreflang cluster on all three FAQ entries. Homepage FAQ CTAs now point at the
per-language URL.

**main.js static-switcher generalized.** `<option data-lang="…">` lets static pages whose slug
isn't `/ru/` or `/en/` (e.g. `/ru/voprosy.html`) select and navigate correctly; homepages omit
it and keep the legacy `/`,`/ru/`,`/en/` value mapping (backward compatible). Static pages now
persist their page language to `localStorage` on load, so a visitor landing straight on `/ru/…`
makes downstream dynamic pages (booking, legal) inherit RU instead of defaulting to RO.
`localizeInteriorLinks()` rewrites any `intrebari-frecvente.html` link to the visitor's localized
FAQ (future-proofing; today only `index.html` and the RO FAQ self-link match — interior pages
have no FAQ link).

**Reserve-button 404 fix.** The accommodation-modal reserve handler used a relative
`window.location.href = 'rezervari.html'`, which under `/ru/`,`/en/` resolved to the
non-existent `/ru/rezervari.html`. Made it absolute `/rezervari.html`.

**Cyrillic brand schema.** Homepage `alternateName` on both the `LodgingBusiness` and
`Organization` nodes is now `["Eco Vila", "Эко Вилла", "Эковила"]` across all three homepages,
so the entity carries the Cyrillic brand form (was Latin-only).

**FAQ content refresh.** Two stale answers corrected to match the current site: a4 (booking) —
online-first on the booking page, pay online by card (Maib) or instant MIA QR, or cash at the
office, phone as alternative (previously read as "call only"); a7 (cancel/change) — self-service
online via the confirmation link (status / extend deadline / cancel) with the ≥20-days-before-
arrival (or <2h-since-booking) card-refund rule (ADR-057). Updated in all three FAQ pages
(visible + JSON-LD) and the now-unused `translations.js` `faq.a4`/`faq.a7`.

**Status.** Committed and pushed to `main`; asset token bumped to `?v=2026062002`
(`npm run bump:assets`) and `dist/tophost` rebuilt (`npm run prepare:tophost`) — live on next
TopHost upload. Frontend-only (no migration/functions). Files: `index.html`, `ru/index.html`,
`en/index.html`, `ru/voprosy.html` (new), `en/faq.html` (new), `intrebari-frecvente.html`,
`js/main.js`, `js/translations.js`, `sitemap.xml`.

---

### ADR-077 — Unify the guest "Cum ajungi" directions link to the resort's Google Maps share URL + add it to the confirmation/reminder emails

**Context.** The post-booking "Cum ajungi" button pointed at a fuzzy text query
(`maps.google.com/?q=EcoVila+Orheiul+Vechi`), which doesn't resolve to the actual entrance —
guests would land on the wrong pin. The owner supplied a precise Maps share link
(plus-code `7WX6+M8 Indicator spre EcoVila, Ivancea` with `ftid`/`entry=gps`). Goal: make every
directions touchpoint a guest sees use that exact link, while NOT touching the separate
cash/office payment-location button (that intentionally points at the Chișinău office, ADR-061).

**Confirmation page.** Repointed the celebration-screen directions button: both the static
`href` in `confirmare.html` and `MAPS_URL` in `js/confirmare.js` (the runtime value actually
wins — `directions.href = MAPS_URL` on render).

**Emails (new buttons).** Neither the confirmation nor the arrival-reminder email had a
directions button before. Added a shared `EMAIL_MAPS_URL` + localized labels
(`EMAIL_DIRECTIONS_LABEL`: `Cum ajungi`/`Как добраться`/`Get directions`) in
`notifications.ts`. The premium reservation-email renderer gained an optional `directions`
slot rendered as an outlined "📍" pill between the primary CTA and the cancel link; wired into
`buildConfirmationEmail` (HTML + plaintext, localized RO/RU/EN). The simpler arrival-reminder
email (`composeArrivalReminder`, body is hardcoded RO per ADR-062) gained a localized directions
CTA + plaintext line keyed on the guest's language.

**Explicitly NOT changed.** The cash/office directions button in `gestionare.html` (Chișinău
office); the FAQ "Cum ajungi…" answers (text-only, owner chose to leave them); the homepage
`hasMap` JSON-LD (structured data, not a guest-facing button) — all left as-is per the owner's
decisions.

**Status.** Committed and pushed to `main`; asset token bumped to `?v=2026062003`
(`npm run bump:assets`) and `dist/tophost` rebuilt (`npm run prepare:tophost`) — live on next
TopHost upload. **Backend deployed to prod 2026-06-20**: `supabase functions deploy` redeployed
all 24 edge functions (notably `confirm-reservation-payment` v26 for the confirmation email and
`send-reminders` v23 for the reminder email); the same redeploy also shipped the previously
undeployed ADR-072 SMS trim (`send-sms` v17). Verified: `deno check` clean, 31 email/reminder
tests pass, all three
languages render the correct localized label + exact URL in HTML and plaintext, and the
confirmation page button carries the new href with no console errors. Files: `confirmare.html`,
`js/confirmare.js`, `supabase/functions/_shared/notifications.ts` (+ the `?v=` re-stamp across
shipped HTML).

---

### ADR-078 — Premium, localized arrival-reminder email (informal "Te" in RO)

**Context.** The "see you tomorrow" arrival-reminder email (`composeArrivalReminder`) used
the bare `reservationEmailHtml` template (plain `<h1>`/`<table>`), so next to the premium
confirmation/cancellation emails it read as an automated, low-effort message. The owner
asked to bring it up to the shared house style and to address the guest informally ("Te"),
matching the confirmation copy.

**Change.** `composeArrivalReminder` now builds via the shared premium renderer
(`renderReservationEmail`) through a new `buildArrivalReminderEmail` + `ARRIVAL_COPY` map,
fully localized RO/RU/EN (subject, preheader, greeting, intro, info card carrying the
access-after-13:00 + no-pets rules, closing). RO uses the informal "tu/te" address
("Mâine te așteptăm…", "Bună, …!"), superseding the RO-only body of ADR-062. The arrival
SMS is unchanged — it stays formal like every other SMS, asserted by tests. Added `siteUrl`
plumbing in `send-reminders` so the email logo resolves; the localized directions button
(ADR-077) is preserved. Badge glyph is a monochrome "★"; the directions CTA is a filled
green primary button.

**Status.** Backend deployed to prod 2026-06-21 (`send-reminders`). Verified: `deno check`
clean, ro/ru/en reminder tests pass, previews sent to the owner inboxes. Files:
`supabase/functions/_shared/notifications.ts`, `supabase/functions/send-reminders/index.ts`,
`supabase/functions/tests/reservations.test.ts`.

---

### ADR-079 — All guest emails show the accommodation type, not the room number

**Context.** Every transactional email showed accommodation as "Căsuța #N" (room number).
The owner wanted the human-readable type instead — „Căsuță mică” / „Căsuță mare” /
„Cameră în hotel” — localized, across ALL emails (confirmation, cancellation, arrival
reminder, cash-expiry reminder, expired-cash cancellation, booking-change).

**Change.** Centralized the label in `notifications.ts`: `ACCOMMODATION_TYPE_LABELS`
(ro/ru/en × `small`|`large`|`hotel`) + a shared `accommodationTypeLabel(reservation,
language)` that resolves the type from either a normalized `room_type` or a raw
`rooms(type)` join, plus `aggregateRoomLabel`, which now groups a multi-villa booking by
type with a count ("2× Căsuță mică"; mixed types are listed, e.g. "Căsuță mică, Căsuță
mare"). The room number is no longer shown. Removed the four duplicate, number-based
`roomLabel`/aggregate helpers that had drifted across `_shared/bookingSettlement.ts`,
`reservation-cancel`, `reservation-cancel-notify`, and `_shared/reservationChanges.ts`;
all now call the shared helper.

**Status.** Backend deployed to prod 2026-06-21 (all edge functions redeployed so every
email path shares the new label). Verified: `deno check` clean on all affected functions,
100 edge tests pass (ro/ru/en single + multi-villa aggregation). Files:
`supabase/functions/_shared/notifications.ts`, `_shared/bookingSettlement.ts`,
`_shared/reservationChanges.ts`, `reservation-cancel/index.ts`,
`reservation-cancel-notify/index.ts`, `supabase/functions/tests/reservations.test.ts`.

---

### ADR-080 — Auth-free guest complaints: drop the OTP login + anonymity toggle, require a cabin number for căsuță reports, add an optional follow-up phone

**Context.** The complaints page (ADR-068) gated every report behind a phone-OTP login
(SMS code, restricted to phones with a paid reservation) and offered a "submit anonymously"
toggle. The owner found the login too much friction for a feedback form and wanted any
visitor to report a problem in one screen. With no login there is no verified identity, so
the anonymity toggle became meaningless. Separately, "Căsuța" reports need to say *which*
cabin, and staff wanted that inside the report text they already read.

**Change.** The complaints flow is now unauthenticated. Removed the login card (phone +
SMS-code steps) and the anonymity checkbox from `complaints.html`; the report form shows
immediately. `complaint-submit` no longer requires a session token or `isAnonymous` — its
only gate is the existing per-IP rate-limit bucket (`complaintSubmitIp`, 10 / 10 min, the
same pattern as the public `create-reservation`). Selecting "Căsuța" reveals a **required**
"Numărul căsuței" field; the server prefixes the cabin number into the stored description
("Căsuța <n> — …") via a shared `composeCasutaDescription`, so the admin "Probleme" tab
shows it with no schema change. A new **optional** phone field is the only identity a guest
may leave: when present and matching a paid reservation it still attaches the first name +
booking (`resolveIdentity`) so staff get a ☎ for follow-up; blank ⇒ a fully unattributed
report (`is_anonymous` is always stored `false`, which the admin already renders as
"Oaspete"). New shared helpers `normalizeComplaintRoom` / `normalizeOptionalPhone`;
translations updated RO/RU/EN (login/anonymity keys removed, room + optional-phone keys
added). The `/complaints → /complaints.html` rewrite already lives in `.htaccess` (ADR-068)
— unchanged. The orphaned login subsystem is fully retired: the `complaint-login-start` /
`complaint-login-verify` edge functions were deleted, the `complaint_sessions` table was
dropped (migration `20260621120000_drop_complaint_sessions.sql`), and the dead session/code
hashing helpers + the two `complaintLogin*` rate-limit buckets + their `config.toml` blocks
were removed.

**Status.** **Backend deployed to prod 2026-06-21** (project `mckchrviaawdxtsfytut`):
`complaint-submit` redeployed (v4, auth-free), `complaint-login-start` + `complaint-login-verify`
deleted, `complaint_sessions` dropped + migration history repaired. **Frontend bundled, not
yet TopHost-uploaded** — asset token bumped site-wide to `?v=2026062101`, `dist/tophost`
regenerated (incl. the `.htaccess` carrying the `/complaints` rewrite). Verified: 300 node +
101 deno tests pass; browser preview confirmed the form renders without login, the cabin
field toggles required-on-Căsuța, the validation chain, and the exact submit payload
(`{category, description, roomNumber, phone, language}`). Remaining step: upload the frontend
+ `.htaccess` to TopHost. Files: `complaints.html`, `js/complaints.js`, `js/supabase.js`,
`js/translations.js`, `css/complaints.css`, `supabase/functions/complaint-submit/index.ts`,
`supabase/functions/_shared/complaints.ts`, `_shared/rateLimit.ts`, `config.toml`,
`supabase/migrations/20260621120000_drop_complaint_sessions.sql`, tests.

**Follow-up polish (2026-06-21).** The room-number + phone inputs rendered unstyled because
the CSS only targeted the now-removed `.cmp-step input`; restyled under `.cmp-field input`.
The optional phone (guest form) and the staff add-reservation phone are now pre-filled with
the `+373` prefix so users type only the local digits — a bare prefix counts as "no phone"
on the guest form and still fails the staff form's `^\+\d{8,15}$` validation (locked in by a
new test). Asset token re-bumped to `?v=2026062102`. Files: `css/complaints.css`,
`complaints.html`, `js/complaints.js`, `admin/dashboard.html`, `tests/admin-crm.test.mjs`.

---

### ADR-081 — Require a country code on every guest phone field (reject a bare national number that lost its "+373")

**Context.** Guest phone inputs are pre-filled with the editable "+373" prefix. In
practice many guests delete the "373" but keep the "+", then type their 8-digit
Moldovan national number — producing values like "+60843453". Because Moldovan
mobiles are 8 digits and start 6/7, "+60…" reads as a plausible foreign country
code (Malaysia), and the validators waved it through: every phone guard fell back
to a generic `^\+\d{8,15}$` for anything that wasn't +373/+40/+380, and 8 digits
clears that floor. The reservation (or complaint / lookup) was then stored against
an unreachable number, so SMS, MIA routing and staff call-backs silently failed.
Deleting "+373" is itself legitimate — it means "I'm entering another country" — so
the fix had to keep genuine foreign numbers working while catching the bare-national
case.

**Change.** The generic fallback is tightened from `^\+\d{8,15}$` to
**`^\+[1-9]\d{9,14}$`** everywhere: the number must start with a non-zero country
code (E.164 codes never start with 0) and carry 10–15 digits after the "+". The
three served countries keep their exact-length branches (+373 → 8 national digits,
+40 / +380 → 9); only the "any other country" path changed. A bare Moldovan number
with a stray "+" ("+60843453", 8 digits) and a national number that kept a leading
zero ("+069…") are now rejected, while every realistic foreign number stays valid
(US / RO / UA / RU / DE / FR / UK are all ≥ 11 digits). Applied identically across
all eight copies of the guard — client: `js/checkout.js` (booking), `js/booking.js`
+ `js/anulare.js` (reservation lookup), `js/complaints.js` (optional follow-up
phone), `admin/js/crm-sidebar.js` (staff add-reservation); server:
`_shared/reservations.ts` (`hasValidPhoneLength`), `_shared/reservationManage.ts`
(`assertValidPhone`, the lookup/manage guard), `_shared/complaints.ts`
(`normalizeOptionalPhone`). The guest-facing error copy (`checkout.errorPhone`,
`complaints.phoneInvalid`) is a terse "Include the country code" in RO/RU/EN
(the complaints variant keeps "…or leave the field empty" since that phone is
optional), replacing the old digit-count description.

**Status.** **Backend deployed to prod 2026-06-22** (project
`mckchrviaawdxtsfytut`): all edge functions redeployed via
`supabase functions deploy`, so every bundle that transitively includes the three
changed shared modules ships the tightened guard — the behaviour-affecting ones are
`create-reservation`, `reservation-lookup-start` and `complaint-submit`, plus
`confirm-reservation-payment` / `reservation-*` / `maib-*` / `send-reminders` that
pull them in through `pricingGuard` / `bookingSettlement` / `reservationChanges`.
**Frontend bundled, not yet TopHost-uploaded** — asset token bumped site-wide
`?v=2026062102 → ?v=2026062201`, `dist/tophost` regenerated; this upload also
carries the still-pending ADR-080 frontend. Verified: 301 node + 101 deno tests pass
(new negative cases "+60843453" / "+069120220" locked in at every layer); browser
preview on `/complaints.html` confirmed "+60843453" is blocked with the new
country-code error while a valid "+37360120220" passes the phone gate. Files:
`js/checkout.js`, `js/booking.js`, `js/anulare.js`, `js/complaints.js`,
`admin/js/crm-sidebar.js`, `js/translations.js`,
`supabase/functions/_shared/reservations.ts`, `_shared/reservationManage.ts`,
`_shared/complaints.ts`, `supabase/functions/tests/reservationPhoneLength.test.ts`,
`tests/checkout.test.mjs`, `tests/anulare.test.mjs`, + the site-wide `?v=` bump.

### ADR-082 — Post-stay review-request email (Google review nudge the evening after checkout)

**Context.** EcoVila collects no post-stay feedback and has no steady inflow of
Google reviews. Staff already run situația zilnică (`admin/js/crm-daily.js`): when a
guest is checked out, a dialog optionally captures a free-text `checkout_note` on
`crm_daily_statuses`. A note means staff recorded something worth remembering (damage,
a complaint, a special circumstance); a guest who left with **no** note had an
uneventful — presumably good — stay. That is exactly the audience to ask for a public
review, and exactly the guests we want pointed at Google rather than the ones with a
known problem.

**Change.** A dedicated, cron-triggered edge function `send-review-requests` emails a
localized (ro/ru/en) Google-review nudge the evening after checkout.
- **Eligibility** (pure, unit-tested in `_shared/reviewRequests.ts`): `check_out` =
  yesterday (Europe/Chișinău), `payment_status='paid'`, not cancelled, at least one
  room of the booking marked checked-out in situația zilnică (`checked_out_at` set),
  and **no** room of the booking carrying a `checkout_note`. One email per booking
  group (the owner reservation), email-only (no SMS), skipped silently when the
  booking has no email on file. No-shows and unprocessed bookings are excluded.
- **Timing** (`_shared/reminders.ts`): `shouldSendReviewRequests` gates the send to the
  [18:30, 19:00) Chișinău window; `reviewRequestTargetDate` returns yesterday's local
  date. `businessDateParts` is left unchanged (its test deep-equals the whole object).
  The cron `ecovila-review-requests` fires every minute during UTC 15:00–16:59, which
  brackets 18:30 local in both EET and EEST without a DST-specific expression — the
  local-time gate lives in the function, which returns early (no DB work) outside the
  window.
- **Exactly-once**: dedup via `notification_events` (`event_type='review_request'`,
  reusing `dispatchScheduledNotificationOnce`), so repeated ticks within the window
  (which also give a transient provider failure a few retries) never double-send.
- **Email** (`_shared/notifications.ts`: `composeReviewRequest` +
  `buildReviewRequestEmail` + `REVIEW_COPY`): the shared premium layout (logo, green
  star badge, accommodation-type + stay-dates card, informal "tu/te" address), a single
  CTA to the EcoVila Google Business Profile "Get more reviews" short link
  (`EMAIL_REVIEW_URL = https://g.page/r/CWbeI4q_8_a1EBM/review`, which opens the
  star-rating dialog in one tap), and a "ceva nu a fost în regulă? sună-ne" card that
  routes a dissatisfied guest to the phone (+373 60 120 220) instead of a public low
  rating.

**Status.** **Code complete, not yet deployed** (awaiting owner go-ahead, per the
ship-to-prod sign-off rule). `deno test` 106 pass — new `tests/reviewRequests.test.ts`
plus review-window / target-date cases in `tests/reminders.test.ts`; the function
type-checks. The two product decisions are owner-confirmed: eligibility = "checked-out
in situația zilnică + no note", and the g.page review link. **Deploy steps:**
(1) `supabase functions deploy send-review-requests` (project `mckchrviaawdxtsfytut`;
`verify_jwt=false` is already in `config.toml`); (2) schedule the cron from
`migrations/20260623120000_review_request_cron.sql` against the live DB (history drifts
from the repo). No frontend, no schema change. Existing functions are unaffected — the
`notifications.ts` / `reminders.ts` additions are purely additive, so no other function
needs a redeploy. Files: `supabase/functions/send-review-requests/index.ts`,
`_shared/notifications.ts`, `_shared/reminders.ts`, `_shared/reviewRequests.ts`,
`supabase/config.toml`, `supabase/migrations/20260623120000_review_request_cron.sql`,
`supabase/functions/tests/reviewRequests.test.ts`, `tests/reminders.test.ts`.

---

### ADR-083 — Lower the free-child age ceiling from 3 to 2 (children aged 3 now pay the kid fee)

- **Date:** 2026-06-27.
- **Decision:** children are free only **through age 2** (was 3), owner-requested. The
  internal billing bands are now **1–2 free · 3–11 kid fee · 12–17 adult fee** (12–17
  still counts as a child for accommodation capacity).
- **Change.** Single source of truth is `FREE_CHILD_MAX_AGE` in `js/pricing.js` (and its
  byte-identical server copy `supabase/functions/_shared/pricing.js`), lowered `3 → 2`.
  The public booking page is unaffected by design — it collects an exact age 1–17 and
  shows no age-pricing copy, so a 3-year-old simply prices as a kid now; no guest-facing
  string changed. `pricingGuard.ts` and the change/extend flow (`reservationChanges.ts`)
  reuse the engine and follow automatically.
- **CRM age buckets** had to move in lockstep, or a "free" staff pick would silently bill:
  relabeled `0-3 → 0-2` (stores age 2) and `4-11 → 3-11` (stores age 3) in
  `admin/js/crm-sidebar.js` + `admin/js/crm-daily.js`; `bucketValueForAge` threshold
  `<=3 → <=2`; and the local staff price-preview literals in `crm-sidebar.js`
  (`calculateStaffBillableGuests`: free `age<=3 → <=2`, billable `age>=4 → >=3`).
- **Tests/docs.** `tests/booking-core.test.mjs` (free example retargeted 3→2 plus a new
  assertion that age 3 now bills), `tests/admin-crm.test.mjs` (bucket round-trips + the
  mixed-room floor total), `tests/booking-page.test.mjs` (brief regex),
  `reservationChanges.test.ts` (comment). `ECOVILA_PROJECT_BRIEF.md` + `project-overview.md`
  restated to the new bands. `node --test` 300/301 (the one red, `send-review-requests`
  rate-limit classification, pre-exists this change), `deno test` 106/106.
- **Data.** `kids_ages` stores exact integers (not bucket strings), so **no migration**:
  existing settled bookings are not re-billed. A later change/extension recompute on a
  booking that includes a 3-year-old will now add the kid fee for that child.
- **Deploy.** Frontend cache-bust bumped `?v=2026062201 → ?v=2026062701` and
  `dist/tophost` regenerated (rides with the still-un-uploaded ADR-080/081 bundle). No
  Supabase migration. **Edge-function redeploy of the shared `pricing.js` is deferred
  pending owner sign-off.**
- **⚠ Sequencing risk (must coordinate go-live).** Until the edge functions are
  redeployed, the **frontend/CRM engine** quotes age-3 as a kid fee while the **deployed
  server price-guard** still treats age-3 as free. For a public card/MIA booking that
  includes a 3-year-old, `pricingGuard` recomputes the authoritative total with the OLD
  ceiling, finds it lower than the client total, and **rejects the booking** ("total does
  not match current pricing"). So the frontend TopHost upload and the function redeploy
  must ship together, not staggered. No 3-year-olds in flight ⇒ no impact.

---

### ADR-084 — Block international (non-+373) bookings online; route them to phone/email

**Context.** Online payment routes by phone country code (`getPaymentRail`, the +373→MIA
integration): `+373` guests get the cheap MIA QR (~0.7% commission), everyone else falls
on the maib international **card** rail, whose cross-border commission is punitive. The
owner does not want to absorb that cost for foreign bookings and prefers to handle them
by phone/email.

**Decision.** At checkout, as soon as the entered phone carries a country code that is
definitely **not** Moldova's +373, disable **both** payment options (online card *and*
the in-person cash hold), lock the "Rezervă" button, and show a localized contact notice
("…we're unable to process international bookings online… contact us at +37360120220 or
rezervari@ecovila.md", RO/RU/EN) with tappable `tel:`/`mailto:` links. Cash is blocked
too, not just the card: the cash flow is a 30-minute pay-at-the-Chișinău-office hold,
unusable for a remote guest and would only create expiring junk holds — so foreign guests
are routed entirely to manual contact (owner decision, 2026-06-27).

**Detection (`isForeignPhone`, `js/checkout.js`).** Foreign = the normalized phone starts
with "+", is not "+373…", and "+373" is not still a prefix of it (so "+3"/"+37" never flash
the notice while a Moldovan number is mid-typing), and the country code is real (`^\+[1-9]`
— a "+0…" typo, i.e. a bare MD number that lost its code, stays a country-code error per
ADR-081, not an "international" block). +40 (RO) and +380 (UA) are intentionally blocked
too; they also use the card rail.

**Surface — frontend only.** `js/checkout.js` (detection + render/submit guards, exported
for tests), `checkout.html` (notice element), `css/checkout.css` (disabled-option + notice
+ `not-allowed` submit cursor), `js/translations.js` (`checkout.intlBlockedLead` /
`checkout.intlBlockedOr` ×3 langs). **No backend change:** the server already accepts
whatever `paymentRail` the client sends, and the only two card-rail entry points are
checkout selection (now blocked) and the confirmation-page "Continuă plata" retry — which
only fires for an already-pending card reservation a foreign guest can no longer create.
`gestionare.html` / admin never mint payments.

**Tests/verify.** `tests/checkout.test.mjs` (+`isForeignPhone` matrix incl. the
MD-in-progress and "+0…" edges, notice markup wiring). `node --test` 303/303,
`deno test` 106/106. Browser-verified desktop + mobile: foreign → both options + submit
greyed, single notice, links localize RO/RU/EN; "+37"/"+373" never trips it; reverting to
+373 re-enables everything.

**Deploy.** Frontend cache-bust bump (`npm run bump:assets`, `?v=2026062701 → 2026062702`)
+ `dist/tophost` regen + owner TopHost upload — **pending owner sign-off** (not bumped yet,
to keep the review diff focused). No Supabase migration, no edge-function redeploy, no
sequencing risk.

---

### ADR-086 — CRM reservation management: ship the reschedule move, remove the 1-year advance-booking wall, and de-jank calendar scrolling

Three fixes to the staff dashboard, reported together (reschedule was fully built in
ADR-054's shadow but never deployed; the other two are new). They ship as one commit
because the reschedule wiring and the scroll fix both live in `admin/js/crm-dashboard.js`
and cannot be cleanly separated.

**1 — Reschedule (move a booking to new dates) was built but undeployed.** The edit
dialog's "Salvează modificări" calls `client.functions.invoke('reservation-reschedule')`,
but that edge function had never been deployed — so the gateway 404'd without CORS headers,
the browser's `fetch` rejected, and the dialog showed *"Failed to send a request to the Edge
Function."* **Decision:** deploy the function as-is; the code was production-ready. It reuses
`orderRoomsByTightestWindow` (ADR-054) so a moved booking keeps its villa when still free,
else takes the tightest-window free villa of the **same type**, else the whole move is
rejected (409, nothing written). All group rows move together; the guest gets a localized
one-segment SMS only when the dates actually change (best-effort — a failed SMS never undoes
the move). `requireStaffRole(['diana'])`, rate-limit-exempt (staff-gated), DB exclusion
constraint `reservations_no_room_overlap` (23P01) as the final anti-double-book backstop.
*Known limitation:* the per-row updates are not one transaction, so a multi-villa group
could partial-move if a concurrent booking steals a planned villa mid-write — negligible on
a single-operator CRM, and single-villa bookings (the common case) carry zero such risk.

**2 — The "add reservation" form capped selectable dates at 1 year out.** The mini date
picker hard-disabled any date `>= today + 365` (`isAddDateSelectable`), because occupancy
was only loaded for that window and unknown dates must not show as "free." **Decision:**
remove the hard wall entirely and widen the occupancy load to ~2 years
(`ADD_RESERVATION_LOOKAHEAD_DAYS = 365 * 2`). Staff may now pick **any** future date;
availability is authoritative within the loaded window, optimistic beyond it, and the same
23P01 exclusion constraint (already surfaced with a friendly "tocmai au fost rezervate"
message + reload) guarantees no far-future double-booking. Pricing is open-ended forward, so
far-future nights price correctly — no "total = 0" wall.

**3 — Calendar horizontal scrolling stuttered / snapped back.** The scroll handler fired an
async network reload + full grid teardown-and-rebuild **synchronously on every scroll
frame** when near an edge, then force-set `scrollLeft` — fighting trackpad momentum and
yanking the view back mid-gesture. **Decision:** debounce the month-window extension so the
reload runs only after scrolling settles (`CALENDAR_EXTEND_DEBOUNCE_MS = 160`); add a
cooldown (`CALENDAR_EXTEND_SUPPRESS_MS = 500`) so our own repositioning can't instantly
re-trigger an extend; memoize the `--crm-day-column-width` read to drop a `getComputedStyle`
style-recalc per scroll frame. The live month label still tracks the scroll instantly.

**Surface.** Backend (deployed): `supabase/functions/reservation-reschedule/index.ts`,
`_shared/reservationReschedule.ts` (pure planner, unit-tested), `_shared/notifications.ts`
(`reservationRescheduleSms`), `config.toml` (`verify_jwt = true`). Frontend:
`js/supabase.js` (`rescheduleReservation` client, camelCase→snake_case), `admin/dashboard.html`
+ `css/crm.css` (inline edit-error), `admin/js/crm-dashboard.js` (edit-submit wiring; picker
horizon; scroll debounce/suppress/memoize), `admin/js/crm-sidebar.js` (drop the date wall).

**Tests/verify.** `supabase/functions/tests/reservationReschedule.test.ts` (planner keep/
relocate/reject, multi-villa no-double-assign, SMS ≤1 segment ×3 langs ×12 months) +
`tests/rate-limiting.test.mjs` (reschedule classified staff-gated + limiter-exempt) +
`tests/admin-crm.test.mjs` (unlimited-advance + debounced-scroll regression guards).
`npm test` → node 305/305, deno 112/112. Post-deploy smoke: OPTIONS preflight on the live
function returns 200 with `access-control-allow-origin` (the header the old 404 lacked).

**Deploy.** `reservation-reschedule` deployed to prod (v1, 2026-07-06). Frontend cache-bust
bump `?v=2026062702 → 2026070601` + `dist/tophost` regenerated — **pending owner TopHost
upload.** No migration. Because the frontend reschedule wiring and the live function ship
together, upload the frontend so real-Diana's browser reaches the now-live function.

---

### ADR-087 — Make the staff reschedule atomic, and surface the "no free villa" reason in the dialog

Two follow-ups to ADR-086's reschedule, closing its noted limitation.

**Atomic move.** ADR-086 applied a multi-villa move as one PostgREST `UPDATE` per row
(each auto-committed), so a villa grabbed by a concurrent booking mid-loop could leave a
group half-moved. Now the Edge Function still *plans* the villas, then applies every row's
patch through one transaction — a new `security definer` RPC `reschedule_reservation_group(
p_patches jsonb)` (migration `20260706120000`). Any villa taken between plan and commit trips
`reservations_no_room_overlap` (23P01), which aborts and rolls back the **whole** move —
nothing changes, and the Function returns a 409 to retry. The RPC runs two phases inside the
one transaction: (1) vacate every group row (`room_id → null` drops it from the exclusion
constraint, whose predicate is `room_id is not null`) while writing the new dates + edited
fields; (2) assign each row its planned room. Vacating first also fixes a swap/rotation edge
case the per-row loop would have wrongly rejected — a booking can relocate *into* a room a
sibling row is leaving. `room_id` is nullable so this is safe; both reservations triggers
no-op for the service role (`enforce_angela_reservation_columns` gates only role `angela`;
the `paid_at` trigger fires only on `payment_status`/`paid_at`, which the RPC never touches).
Patch semantics mirror the Function's field builders: a key's PRESENCE means "set it", an
absent key leaves the stored value untouched (never blanks a NOT NULL column). Execute is
revoked from `public, anon, authenticated` and granted only to `service_role` (same lock-down
as `rate_limit_hit`, ADR-060), so no logged-in client can call the raw mover and bypass the
Function's auth + planning.

**Surface the failure reason.** The "no free villa of that type for these dates" 409 *was*
already returned, but Supabase's client puts a generic "Edge Function returned a non-2xx
status code" on `error.message`; the real message lives in the response body at
`error.context`, which `decorateInvokeError` never read — so the dialog showed the useless
line. Added `readInvokeErrorDetail` (js/supabase.js) to pull the body's `error`/`message`, and
wired `rescheduleReservation` to surface it. The edit dialog now shows the specific reason for
both "nothing free" and "a villa was just taken — retry".

**Surface.** Migration `supabase/migrations/20260706120000_reschedule_reservation_group_rpc.sql`;
`reservation-reschedule/index.ts` (build patches → one `rpc()` call; `RpcClient` narrowing cast
per rateLimit.ts); `js/supabase.js` (`readInvokeErrorDetail` + wired into `rescheduleReservation`).

**Tests/verify.** `tests/supabase-wiring.test.mjs` (+ payload-mapping guard + error-surfacing
test). `npm test` → node 307/307, deno 112/112. The migration's jsonb expressions
(kids-array extraction, `?`, `nullif`, casts) were validated read-only against the live DB;
the RPC was smoke-tested there with empty + no-match inputs (no data change).

**Deploy.** LIVE in prod 2026-07-06: migration applied via `db query --linked` + `migration
repair`; RPC verified `security definer`, execute = `{service_role}` only; `reservation-
reschedule` redeployed **v2**. Frontend (`js/supabase.js`) rides the still-un-uploaded ADR-086
bundle under `?v=2026070601` — no new bump — **pending owner TopHost upload**.

---

### ADR-088 — Refunds are only "done" when MAIB confirms them: status parsing, reconcile-and-retry cron, and cancel/refund decoupling

**Problem (reported in prod).** A guest cancelled and never received the money. `refundMaibPayment`
treated any 2xx `ok:true` response as a completed refund, but MAIB models refunds with their own
`result.status` (`OK` = refunded, `REVERSED` = already refunded once before; anything else —
e.g. when the merchant settlement account lacks funds — means the money did NOT move). We recorded
`succeeded`, flipped the payment to `refunded`, emailed the guest "refunded", and nothing ever
re-checked. Failed refund rows were write-only. A synchronous MAIB rejection instead 500'd the whole
guest cancellation, leaving the booking active and the guest at risk of falling out of the 20-day window.

**Decision.**
1. `_shared/refunds.ts` — the single refund engine. `interpretMaibRefundResponse` reads
   `result.status` (`OK`/absent → completed, `REVERSED` → already-refunded, anything else →
   unresolved). `attemptBookingRefund` records every attempt on `maib_refunds`
   (requested/processing/succeeded/failed + attempts/last_attempt_at/confirmed_at/alerted_at) and
   only marks the payment `refunded` on provider confirmation.
2. **New cron `reconcile-refunds`** (every 30 min, shared-secret gated, migration
   `20260707100000`): re-attempts every unresolved refund. MAIB permits ONE refund per payment, so a
   retry of an executed refund returns `REVERSED` and resolves the row — the loop can never pay twice.
   The insufficient-funds case now heals itself as soon as the account is topped up. Also sweeps paid
   "add guests" differences left unrefunded on refund-cancelled bookings.
3. **Cancellation is decoupled from the refund**: `reservation-cancel` cancels the booking even when
   the refund leg fails, queues the refund for reconciliation, and returns `refundPending: true`.
   The CRM delete flow was reordered to cancel FIRST, refund second (refunding before a failed cancel
   left money returned + booking active).
4. **Staff alerts** (`_shared/alerts.ts`, email to new secret `ECOVILA_ALERT_EMAIL`): fired on every
   unresolved refund (re-alert every 6h), on `REVERSED`-resolution (verify in the maibmerchants
   panel), and by the ADR-089 manual-review paths. Unconfigured → console.error only, never breaks flow.
5. Adjacent fixes: `reservation-cancel` refund lookup now filters `status in ('paid','refunded')`
   (a newer abandoned session row could shadow the paid one → guest 409'd forever) and proceeds when
   the payment is already `refunded` (refunded-but-active stranding). `maib-refund` refuses a partial
   refund after a completed one with an explicit 409 instead of a fake success (unique `pay_id` row +
   MAIB's one-refund rule made the remainder silently unrefundable). `refundPaidChanges` is now
   per-change tolerant and status-aware — an unconfirmed difference stays `paid` for the cron.

**Surface.** `_shared/refunds.ts`, `_shared/alerts.ts`, `reconcile-refunds/` (new);
`reservation-cancel`, `maib-refund`, `_shared/reservationChanges.ts`; migration
`20260707100000_refund_reconciliation.sql` (status widening + retry columns + cron schedule);
`admin/js/crm-dashboard.js` (delete reorder). NEW SECRET: `ECOVILA_ALERT_EMAIL`.

### ADR-089 — Settlement crash-safety, one live MAIB session per booking group, and honest staff confirmation

**Problems (audit).** (1) Both rails flipped `maib_payments` terminal-paid BEFORE settling the
reservations and every retry short-circuited on the row's status alone — one transient error in that
gap and MAIB's retries all returned `duplicate:true`, the 5-minute cron cancelled the pending rows,
and a charged booking silently vanished. (2) `maib-create-payment` was check-then-act: two
concurrent calls minted two payable MAIB sessions; a guest paying both produced a second capture
that settled silently on the already-paid rows — an undetected double charge. (3) A terminal
`failed` callback permanently blocked a later `paid` result for the same checkout. (4)
`confirm-reservation-payment` never checked its UPDATE's row count: confirming in the same second
the cron expired the hold sent the guest a confirmation SMS for a cancelled booking.

**Decision.**
1. `processed_at` is stamped only AFTER settlement succeeds (both rails; `markPaymentProcessed`).
   A paid-but-unprocessed row is the crash marker: callbacks/polls re-run the (idempotent)
   settlement instead of short-circuiting, and a per-minute cron backstop in
   `expire-cash-reservations` (`settleUnprocessedPaidPayments`, 2-min grace) finishes any
   settlement whose process died — running BEFORE the expiry steps so the booking is never released.
2. Duplicate guard short-circuits only `paid && processed_at`; a late `paid` now supersedes a
   recorded `failed`/`cancelled`.
3. Migration `20260707101000`: partial unique index `maib_payments (booking_group_id) where status
   in ('created','pending')` (+ historical stale-row cleanup). The insert race's loser cancels its
   own just-minted session (MIA QR cancelled at MAIB) and returns the winner's session.
   `findReusablePayment` is rail-aware (a card caller can no longer receive a MIA QR as payUrl) and
   a superseded MIA QR is cancelled at MAIB regardless of the requested rail.
4. Suspected double capture (a different paid/refunded payment already exists for the group) is
   never settled: the row is flagged `manual_review` (new column) + staff alert; the same
   transition-gated alerting covers "charged but no reservation could be reinstated".
5. `confirm-reservation-payment` selects the UPDATE's row ids and notifies/tracks only genuinely
   paid rows; zero → 409 telling staff the hold expired first.
6. Hygiene: callback catch now logs; cron's stale-session cleanup runs every tick, is scoped away
   from attempt-grace-protected rows; `markReservationsInProgress` re-asserts `pending`.

**Surface.** `maib-callback`, `_shared/miaReconcile.ts`, `_shared/bookingSettlement.ts`
(`findOtherPaidPayment`/`markPaymentManualReview`/`markPaymentProcessed`), `maib-create-payment`,
`expire-cash-reservations`, `confirm-reservation-payment`; migration
`20260707101000_maib_payments_live_session_guard.sql`.

### ADR-090 — Booking-input hardening: past-date guard, server-generated group ids, capacity check, single-use OTP, normalized rate-limit keys

Server: `_shared/reservations.ts` rejects a check-in before the Europe/Chisinau business day
(a stale checkout tab could previously create AND pay for an already-started stay — no client or
server guard existed) and always generates `booking_group_id` server-side (a caller who learned a
victim's group UUID could inject a row and hijack group-keyed notifications).
`_shared/pricingGuard.ts` enforces party-fits-units via the shared engine's `getUnitsNeeded`
(bounded raw counts first). `reservation-lookup-verify` consumes the OTP on first success
(`verified_at` claim-once), so a correct code can't be replayed within its TTL to mint unlimited
manage tokens. `create-reservation` keys the per-phone rate limit on the NORMALIZED phone.

Frontend (same ADR): checkout rejects past check-in selections; the booking calendar clamps
forward navigation to the availability fetch horizon (today+210d — months beyond it rendered as
falsely free while staff now book 2 years out); anulare's success flag is token-scoped (a second
cancel link in the same tab showed fake success); Enter-key paths respect disabled buttons (each
Enter used to send a real OTP SMS); gestionare wires cash actions idempotently, guards concurrent
cancellation, generation-guards the card poll chain, and confirms hold expiry with the server
before the "expirat" overlay; confirmare computes "today" in Europe/Chisinau; notifications follow
the guest's CURRENT page language; the stale `ecovila_pending_reservation` blob is cleared once
its booking reaches a terminal state; calendar aria-labels use localized dates; plata-mia keeps
the loading panel until a status fetch succeeds and adopts refreshed expiries.

**Surface.** `_shared/reservations.ts`, `_shared/pricingGuard.ts`, `reservation-lookup-verify`,
`create-reservation`; `js/checkout.js`, `js/booking.js`, `js/anulare.js`, `js/gestionare.js`,
`js/confirmare.js`, `js/plata-mia.js`.

### ADR-091 — CRM hardening: atomic room swap RPC, checked writes, vendored supabase-js, localStorage sessions

1. **Atomic swap** — migration `20260707120000_swap_reservation_rooms.sql`: `security definer` RPC
   (vacate-then-assign in one transaction, ADR-087 pattern; in-function diana-only role check since
   the CRM calls it as `authenticated`). The old two-UPDATE swap could NEVER swap date-overlapping
   stays (both tripped the exclusion constraint, both errors discarded) and could half-apply.
   Drag/drop now checks every `{ error }`, surfaces 23P01 as "camera este ocupată", blocks
   multi-villa block drags and cross-type drops (no repricing), and the swap dialog only closes
   after a real attempt.
2. **Checked money/state writes** — `markPaid`/`sendPaymentConfirmation` disable during flight +
   surface failures; daily guest-edit saves sequentially with stop-on-failure reporting, asks
   confirmation before overwriting a (possibly negotiated) total, and disables its submit;
   checkout-note saves BEFORE closing the dialog (a silent failure also mis-gated the ADR-082
   review email); photo uploads isolate per-file failures and deletion asks confirmation; the
   pricing form rejects adult prices ≤ 0 (a mis-tabbed save published 0-MDL tariffs the live
   engine honored) and confirms past effective dates; add-reservation guards double-submit.
3. **Vendored supabase-js** — `js/vendor/supabase.js` (`@supabase/supabase-js@2.110.1` UMD,
   SHA-256 in `js/vendor/README.md`) replaces the un-pinned no-SRI jsdelivr tag on all 13 pages:
   a poisoned floating-major release would have run with full staff-session power.
4. **CRM sessions moved from cookies to localStorage** — the `Path=/admin` cookies sent 90-day
   staff tokens to the static host's access logs on every request. Legacy cookie sessions migrate
   on first read (nobody is logged out), then the cookies are deleted.

**Surface.** `admin/js/crm-dashboard.js`, `crm-daily.js`, `crm-photos.js`, `crm-pricing.js`,
`crm-sidebar.js`, `crm-auth.js`, `admin/dashboard.html`; all public HTML + `js/vendor/`;
migration `20260707120000_swap_reservation_rooms.sql`.

**Tests (ADR-088..091).** `npm test` → node 307/307 + deno 117/117 (new
`tests/refunds.test.ts` pins the refund-status interpretation; reservation/checkout/CRM tests
updated to the new invariants). **Deploy: NOT yet — pending owner sign-off** (3 migrations, all
edge functions incl. new `reconcile-refunds`, `ECOVILA_ALERT_EMAIL` secret, TopHost upload).

---

### ADR-092 — Paginate CRM reservation fetches so a >1000-row window is never truncated (blank-August calendar bug)

**Problem (reported in prod).** The dashboard calendar showed August reservations as blank
unless you navigated to August with the month arrows. Root cause: `fetchAdminReservations`
(js/supabase.js) issued a single PostgREST request with no pagination, and PostgREST caps a
response at 1000 rows. The June–August window held **1,345** reservations (June 302, July 595,
August 448 — inflated by 487 accumulated cancelled/abandoned holds, which the calendar fetches so
the "arată anulate" toggle can render them). Ordered by `check_in` ascending, June+July filled the
first 897 rows and only ~100 of August's 448 fit under the cap; the rest were silently dropped, so
the tail month rendered blank. Re-centring on August via the arrows shifted it into the first 1000
rows, which is why the arrows "fixed" it.

**Decision.** Add `unwrapAllSupabaseRows(buildQuery)` — pages through `.range(from, from+999)`
until a short page returns, so the complete set comes back regardless of volume. `buildQuery`
yields a fresh builder each call (a PostgREST builder is single-use once awaited) and every paged
query now carries a deterministic total order (`id` tiebreaks the primary sort) so a row on a page
boundary is never skipped or duplicated. Applied to all three unbounded reservation fetches:
`fetchAdminReservations` (calendar window + today strip + the 2-year add-reservation availability
scan, which was even more truncated) and — because the same cap would silently UNDER-REPORT
revenue — `fetchFinanceReservations` and `fetchFinanceBookedReservations`.

**Surface.** `js/supabase.js` only (frontend). Test: `tests/admin-crm.test.mjs` pages a synthetic
1345-row window and asserts all rows return in order with `[[0,999],[1000,1999]]` range calls and
an `id` tiebreak. node 308/308 + deno 117/117. Assets bumped **?v=2026070702**, dist/tophost
regenerated. Frontend-only — **no backend deploy; ships with the pending owner TopHost upload.**

---

### ADR-093 — The confirmation-email cancel link cancelled a paid booking without refunding; route it through the refunding self-management flow

**Date:** 2026-07-07.

**Problem (found in prod).** There are two guest cancellation paths, and only one refunds:
- **Email „Anulează" button → `anulare.html?token=…` → `cancel_reservation_by_token` RPC** (SECURITY
  DEFINER, migration `20260613090000`): flips the row to `cancelled` + `cancellation_reason =
  'guest_request'`, marks the `cancellation_tokens` row `used`, and shows the guest a "you'll be
  refunded" note (`anulare.js` `updateRefundNote`) — but issues **no MAIB refund**. Nothing sweeps
  it: `reconcile-refunds` only retries existing `maib_refunds` rows, and this path never creates one.
- **OTP self-management `rezervari.html` → `gestionare.html` → `reservation-cancel` Edge Function:**
  cancels **and** refunds (with the ADR-088 reconcile loop).

The ADR-088..091 refund hardening only fixed the second path. The confirmation email sends guests to
the **first** one (`notifications.ts` + `bookingSettlement.ts` both built `/anulare.html?token=…`), so
any guest who cancelled from their email was cancelled without a refund. Surfaced while investigating
a missing refund; a full-DB sweep (`maib_payments` paid + unrefunded ∩ fully-cancelled group) found
**exactly two** affected guests — Vera F. (group `eb1e39a0…`, 12,200 MDL) and Alina O. (group
`94717de1…`, 3,000 MDL), both MIA, both `cancellation_tokens.used = true`. All other cancelled-paid
groups were either properly refunded (11) or office/cash (34).

**Decision.**
1. **`anulare.html` now redirects** (inline `<head>` script, before any resource loads) to
   `rezervari.html#reservation-lookup-title` — the OTP lookup that enters the refunding
   `reservation-cancel` flow. This also **rescues already-sent emails**, which all point at
   `anulare.html`.
2. **Both confirmation-email builders** (`notifications.ts`, `bookingSettlement.ts`) now point the
   cancel button at that same lookup and relabel it **„Gestionează rezervarea"** (ru „Управление
   бронированием", en „Manage reservation").

`gestionare.html` cannot be linked directly: it is deep-link only (needs `id` + a 30-min-TTL `manage`
token, no OTP fallback → error page on a link opened days later). `rezervari.html`'s phone-OTP lookup
is the robust entry to the refunding cancel.

**Remediation of the two stranded refunds.** Seeded a `maib_refunds` row (`status = 'requested'`) for
each pay id so the deployed `reconcile-refunds` cron (`*/30`) executes them on its next tick —
idempotent by construction (MAIB allows one refund per payment; a retry of an executed refund returns
REVERSED). Not auto-healed by the cron otherwise, because the email-link path never created a refund
row to reconcile.

**Why not preserve one-click cancel.** A one-click refunding cancel from the email is possible (a new
`reservation-cancel-by-token` function using the `cancellation_token`), but the owner chose the
lower-risk route: funnel into the existing OTP flow. Trade-off accepted — cancelling now costs a
phone-OTP step. `confirmare.html` (the email's primary button) already routes its manage/cancel
through `gestionare.html` → `reservation-cancel` and never calls the no-refund RPC, so it does not
leak money (its manage link does dead-end on a late open, a separate UX nit).

**Surface.** `anulare.html` (frontend), `supabase/functions/_shared/notifications.ts` +
`bookingSettlement.ts` (shared → touches every function that sends the confirmation email),
`tests/reservations.test.ts` (asserts the new label + lookup URL). node 308/308 + deno 117/117.
Browser-verified: `anulare.html?token=…` redirects to `rezervari.html#reservation-lookup-title`. No
asset `?v=` bump (inline-HTML redirect; no fingerprinted asset changed); dist/tophost regenerated.

**Deploy.** The **frontend redirect (`anulare.html`) is the actual fix and ships alone** via the owner
TopHost upload. The **backend relabel needs the functions redeployed** (shared-module change) — purely
cosmetic since the redirect already makes the old URL moot, so it can ride the next redeploy. The
legacy `cancellation_tokens` + `cancel_reservation_by_token` RPC + `anulare.html` page are now
vestigial (redirected away) and can be retired in a later cleanup.

---

### ADR-094 — MAIB reports a successful MIA refund as `CREATED`; treat it as completed (was firing false "refund failed" alerts)

**Date:** 2026-07-07.

**Problem (found in prod).** ADR-088's `interpretMaibRefundResponse` only accepted `result.status`
`OK` (or an empty status) as a completed refund; everything else was parked as `processing`, which
fires a staff **"Restituire nefinalizată"** email and keeps retrying. But MAIB reports a successful
**MIA** (instant bank-transfer) refund as `result.status = "CREATED"` — the credit-transfer is
created and settles immediately. So every real MIA refund was mis-read as unconfirmed: the row stuck
at `processing`, the payment never flipped to `refunded`, and the owner got a **false failure email**.

Confirmed live: the two ADR-093 remediation refunds — Vera (12,200 MDL) and Alina (3,000 MDL) —
executed at 15:30 UTC (the maibmerchants statement shows both `(R)` transfers **Paid** to the guests'
IBANs, plus MAIB interbank commissions), yet the engine emailed "refund not finalized". An older,
genuinely-succeeded refund row in the DB also carried `result.status: "Created"`, corroborating that
`CREATED` is the success shape, not a pending one.

**Decision.** `interpretMaibRefundResponse` now treats `CREATED` as completed alongside `OK` and the
legacy empty status. `REVERSED` still means already-refunded; `FAILED`/`PENDING`/`DECLINED`/error (and
any thrown provider error) still stay retryable rows. The two stranded rows were reconciled by hand
(refunds → `succeeded`, payments → `refunded`, `refunded_at` = the 15:30 execution time) to match the
bank statement and stop the retry/alert loop.

**Surface.** `supabase/functions/_shared/refunds.ts` (`interpretMaibRefundResponse`) +
`tests/refunds.test.ts` (adds a `CREATED → completed` case). deno 118/118. Shared module → **all 25
functions redeployed**. Backend-only; no migration, no frontend, no TopHost upload.

---

### ADR-095 — CRM Finance tab: cancellation tracking (count / commission lost / refunded) + per-cancellation list

**Date:** 2026-07-08.

**Motivation.** The owner had no at-a-glance view of cancellations. Requested: see the cancellations
made on a chosen day, plus tracking boxes.

**Decision.** A new "Anulări în perioada selectată" section in the Finance tab, driven by the existing
date picker and independent of the Nopți/Încasări toggle. It counts only REAL cancellations — a
reservation with both `cancelled_at` and `paid_at` set — so never-paid abandoned MAIB/cash holds
(which also carry `cancelled_at`) are excluded as noise, matching the existing booked-day rule. Keyed
by `cancelled_at` in the Chișinău calendar day (same UTC-boundary conversion as the booked-day fetch).

Three tracking boxes (owner spec):
- **Anulări** — count of cancelled booking groups in the period. **Corrected 2026-07-18 (ADR-099):**
  the whole view is refunded-only (see the refund-detection correction below), so the box counts the
  REFUNDED cancellations in the period — the same set the card list shows — not every paid cancellation.
- **Pierdut pe comisioane** — the ~0.7% MAIB took on the inbound payment (wasted, since the booking
  netted nothing) plus MAIB's interbank payout fee to refund the guest. **Corrected 2026-07-08:** that
  payout fee is a flat TIER, not a percentage — a real 12,200 MDL refund cost exactly 40.00 MDL, and no
  clean percentage yields that. Owner's rates: **20 MDL under 10,000, 40 MDL at/above 10,000**, charged
  once per refund. So the box = `0.7% × refundedTotal + Σ payout-fee-per-refund` (the earlier "1.4% of
  the refunded amount" was replaced). The descriptive helper paragraph under the heading was removed at
  the owner's request.
- **Sumă rambursată** — total of the online (`guest_request_refunded`) booking-group totals.
  **Corrected 2026-07-18 (ADR-099):** the total also includes refunded "add guests" difference
  transfers — `reservations.total_price` never contains a paid difference, and each difference
  refunds as its own MAIB transfer carrying its own flat payout fee.

Plus a per-cancellation card list (guest · villa · stay · amount · Anulat: `<when>` · refund badge:
rambursat / cash·fără rambursare / fără rambursare).

**Surface.** `js/supabase.js` (`fetchFinanceCancellations`, paginated), `admin/js/crm-finance.js`
(`normalizeCancellationRows` / `groupCancellationRows` / `summarizeCancellationRows` /
`renderCancellations`), `admin/dashboard.html`, `css/crm.css`, `tests/admin-crm.test.mjs`.
Frontend-only — no migration, no function. node 311, browser-verified.

**Refund detection (corrected 2026-07-08).** The original heuristic — a cancellation is "refunded" iff
`cancellation_reason === 'guest_request_refunded'` — was wrong: that string is only set by the guest
card path, while the **CRM staff cancel** stamps `'Anulat din CRM'` and refunds separately (via
`maib-refund`). In prod, 5 of 14 actually-refunded bookings therefore read "fără rambursare." Fixed by
taking the truth from the **real refund record** server-side: the new `scheduled-refunds`
`refunded-groups` action returns the union of `maib_payments.status='refunded'` and
`maib_refunds.status='succeeded'` booking groups (diana-only; the CRM can't read those RLS-locked
tables), and the Finance tab marks a cancellation refunded by membership in that set — `cancellation_reason`
is no longer consulted. The cancellations list is also now **refunded-only** (cash/office/kept-money
cancellations are excluded, per owner request), and the green/red left rail + status colouring were
dropped for a plain card. `js/supabase.js` `fetchRefundedGroups`; `admin/js/crm-finance.js`
`groupCancellationRows(rows, refundedGroupIds)` + refunded-only render; `css/crm.css` rail removed.

**Caveat.** "Sumă rambursată" reflects money the provider actually returned (refund record), so a
still-pending 60h-cooldown refund (ADR-096) is NOT counted here — it lives in the "Restituiri
programate" panel until the cron pays it out, then appears as refunded.

---

### ADR-096 — 60-hour cooldown before guest refunds pay out, with staff cancel/release controls

**Date:** 2026-07-08.

**Motivation.** A guest self-service cancellation refunded the money the instant the booking was
cancelled, leaving no window to catch a fraudulent or mistaken cancellation before the funds left the
settlement account. The owner wanted a buffer: a refund initiated now should only pay out after 60h.

**Decision.** Guest refunds are now SCHEDULED, not executed on the spot. `reservation-cancel` records
a `maib_refunds` row with `eligible_at = now + 60h` (status `requested`) and does NOT call MAIB; the
booking still cancels immediately, so the room is freed at once — only the money waits. The
`reconcile-refunds` cron (every 30 min) is the sole executor and now fires only refunds whose
`eligible_at` has elapsed (`NULL` = execute now: legacy rows + already-fired retries). Paid
"add-guests" differences ride the same clock. Actual payout lands at 60h + ≤30 min. Staff/CRM refunds
(`maib-refund`) are UNCHANGED — still immediate; the cooldown is guest-only.

During the window the owner controls each pending refund from a new "Restituiri programate" panel in
the Finance tab (new `scheduled-refunds` function, diana-only):
- **Anulează restituirea** — abort a refund judged fraudulent/mistaken. The money stays; the booking's
  `guest_request_refunded` marker resets to `guest_request` so the ADR-095 "Sumă rambursată" box
  self-corrects. Allowed only while still `requested` with a future `eligible_at` (once the cron sends
  it, cancellation is refused — money may be in flight).
- **Eliberează acum** — pay out immediately via the existing refund engine (+ differences).

Guests see "Rambursare programată — în ~60h (2–3 zile)" on the manage page (ro/ru/en).

**Surface.** Migration `20260708120000_refund_cooldown.sql` (`eligible_at` column, `'cancelled'`
status, due-time index). `_shared/refunds.ts` (`REFUND_COOLDOWN_HOURS = 60`, `scheduleBookingRefund`,
`cancelScheduledRefund`; `attemptBookingRefund` stays the executor). `reservation-cancel`,
`reconcile-refunds`, new `scheduled-refunds` (config.toml, verify_jwt=true, staff-gated). Frontend:
`admin/dashboard.html`, `admin/js/crm-finance.js`, `js/supabase.js`, `js/gestionare.js`,
`js/translations.js`, `css/crm.css`. Tests: `tests/refundCooldown.test.ts` (+6 deno) + node/edge/
rate-limit assertions. node 311 + deno 124. Browser-verified CRM panel.

---

### ADR-097 — SMS staff alert on every new problem (complaints)

**Date:** 2026-07-08.

**Motivation.** A guest problem submitted via `/complaints` only landed in the CRM Probleme tab —
staff had to be looking to notice it. The owner wanted an immediate push to two staff phones.

**Decision.** After `complaint-submit` records a complaint, it sends a Romanian, diacritic-free SMS
(one GSM-7 segment, per ADR-072) to the staff numbers **+373 69 669 638** and **+373 69 899 799**.
The lean form is deliberate — category + cabin (for a căsuța) + the guest's optional callback phone,
but NOT the free-text complaint (which can be long or Cyrillic and would push the message to multiple
UCS-2 segments); staff open the CRM to read it. Example:
`Problema noua la EcoVila: Casuta, casuta 7. Tel oaspete: +37360111222. Detalii in CRM > Probleme.`

Recipients are baked-in defaults, overridable with a comma-separated `ECOVILA_COMPLAINT_SMS` secret.
The send is awaited (so the edge runtime doesn't drop it) but wrapped in `Promise.allSettled`, so a bad
number or an SMS-provider hiccup logs and is swallowed — it never fails the already-recorded complaint.

**Surface.** `_shared/notifications.ts` (`complaintStaffAlertSms`), `complaint-submit/index.ts`
(recipients + best-effort send after insert), `tests/complaints.test.ts` (+1 deno: exact text,
diacritic-free, ≤160 chars, cabin-only-for-casuta, unknown→Altceva). Backend-only — no migration, no
frontend, no TopHost upload. deno 125.

---

### ADR-098 — Check-in/out times + house rules surfaced on the checkout page

**Date:** 2026-07-16.

**Motivation.** The house rules (no pets, no outside food or drinks, no portable speakers) and the
check-in/check-out hours lived only in the FAQ and Terms & Conditions — a guest could pay without ever
seeing them. The owner wanted them on the checkout page so expectations are set at the moment of
booking, cutting day-of friction and disputes at arrival.

**Decision.** Added a **"Bine de știut"** block at the foot of the checkout summary card (left column,
so it is reviewed *before* the guest reaches the Pay button). It shows a Check-in (`de la 13:00`) →
Check-out (`până la 10:00`) panel — the same 13:00/10:00 times already used in the FAQ, T&C, and the
confirmation email/page — followed by the three prohibitions as separate, scannable rows each carrying
a "prohibited" (circle-slash) glyph, matching the existing `confirmare.noPets` treatment. Copy is lifted
verbatim from the existing FAQ answer (`faq.a5`), split into three lines rather than one sentence.
Six new `checkout.*` i18n keys (`goodToKnowTitle`, `checkinHour`, `checkoutHour`, `ruleNoPets`,
`ruleNoOutsideFood`, `ruleNoSpeakers`) × RO/RU/EN; the two time labels reuse the existing
`booking.checkIn` / `booking.checkOut` keys. Presentational only — no JS logic, no backend, no
pricing/validation change.

**Surface.** `checkout.html` (block markup, `data-i18n`-driven, RO-first), `css/checkout.css`
(`co-goodtoknow` / `co-rules` styles reusing the existing paper/cocoa/espresso tokens + the arrow motif
from `confirmare`, plus a mobile tweak), `js/translations.js` (6 keys × 3 langs). Site-wide asset token
bumped `?v=2026070803` → `?v=2026071601` (bundles the still-pending ADR-095/096 admin frontend under the
new build). node 32 (checkout/asset-versioning/tophost) green; browser-verified desktop + mobile in
RO/RU/EN, no console errors. Frontend-only — **REMAINING: owner TopHost upload**.

---

### ADR-099 — Refund-cooldown QA hardening: atomic cancel/execute, honest release failures, complete refunded totals

**Date:** 2026-07-18.

**Motivation.** A post-deploy QA sweep of ADR-092..098 (own review + an independent GPT-5.6 pass, every
finding verified against the code) found four real defects in the new refund-cooldown/Finance code. None
lost money, but two could mislead staff on a money flow and one under-reported refunded totals.

**Decisions.**

1. **Cancel vs execute is now atomic** (`_shared/refunds.ts`). `attemptBookingRefund` used to open with
   a blind `upsert(status='requested')` — a scheduled refund staff had just cancelled could be
   resurrected by a concurrent "Eliberează acum" (release read `requested`, cancel landed, the upsert
   overwrote `cancelled`, MAIB paid a refund staff explicitly aborted). The attempt now CLAIMS the row
   with a guarded `UPDATE … WHERE pay_id=? AND status<>'cancelled' RETURNING`, refusing with a new
   `cancelled: true` outcome when the abort won (0 rows matched; no MAIB call, insert only when no row
   exists). The claim also stamps **`processing`** (not `requested`) before any MAIB call, so
   `cancelScheduledRefund`'s `status='requested'` guard can never match a refund in flight — and that
   guard is now **verified** (`RETURNING` + 0-rows ⇒ `already_processing`) instead of assumed, so a
   cancel that lost the race reports the truth rather than "cancelled" while money moves.
   `reconcile-refunds` treats a `cancelled` outcome as terminal (no false "Restituire nefinalizată"
   alert); `scheduled-refunds` release answers 409. Escape hatch: **`maib-refund` passes
   `allowCancelled: true`** — staff pressing "Restituie" after an abort is a deliberate decision to pay.

2. **A failed release is loud and retried on the promised cadence** (`scheduled-refunds`,
   `admin/js/crm-finance.js`). Releasing during the cooldown now **clears `eligible_at` before the
   attempt** — the staff release ends the cooldown whatever MAIB answers, so a declined/unconfirmed
   release is retried by the reconcile cron within ≤30 min (it used to stay parked until the original
   60h stamp while the alert promised 30-minute retries). And the CRM no longer swallows the HTTP-200
   `{ok:false, pending:true}` payload: the returned message is shown via `setAlert` instead of the card
   silently vanishing as if the release had succeeded.

3. **Refunded totals include refunded "add guests" transfers** (`js/supabase.js`
   `fetchRefundedChangeAmounts`, `admin/js/crm-finance.js`). `reservations.total_price` never contains
   a paid difference (the apply step only updates the party fields) and each difference refunds as its
   own MAIB transfer with its own flat payout fee — so a 9,000 MDL booking with a refunded 1,500 MDL
   add-guests payment really returns 10,500 MDL over two transfers (~114 MDL commission), where the
   Finance tab showed 9,000 / 83. The cancellation groups now carry `changeAmounts`/`refundedAmount`
   (Map fetched per cancelled group, best-effort), the boxes sum them, and each transfer takes its own
   fee tier. The card amount shows the money actually returned.

4. **"Anulări" box semantics settled: refunded-only is intended** (owner decision). The code showed the
   refunded-only count while ADR-095's text and the unit test still described "all paid cancellations".
   The doc and `tests/admin-crm.test.mjs` now match the code (`summarizeCancellationRows.count` counts
   refunded groups; the dead all-cancellations count was removed).

5. **`refunded-groups` is paginated** (`scheduled-refunds`). The two authoritative queries
   (`maib_payments.status='refunded'` ∪ `maib_refunds.status='succeeded'`) were unpaginated and would
   silently truncate at PostgREST's ~1000-row cap once the refund history outgrows one page — every
   truncated group would render "fără rambursare". Paged on `pay_id` (unique ⇒ stable order), mirroring
   the ADR-092 pager.

**Surface.** Backend: `_shared/refunds.ts`, `scheduled-refunds`, `reconcile-refunds`, `maib-refund`.
Frontend: `admin/js/crm-finance.js`, `js/supabase.js`; token `?v=2026071601` →
`?v=2026071801`. Tests: `refundCooldown.test.ts` mock rewritten filter-aware (guarded updates evaluate
eq/neq against the stored row; +2 race tests) and `admin-crm.test.mjs` (+1 change-transfer test,
refunded-only count). node 314 + deno 127 green. No migration.

**Deployed to prod 2026-07-18 19:37 UTC.** All 26 edge functions redeployed together (`supabase
functions deploy`, project `mckchrviaawdxtsfytut`) rather than only the four touched ones — every
function bundling `_shared/refunds.ts` (notably `reservation-cancel`) had to pick up the new claim
logic in lockstep, or a stale bundle could still blind-upsert a cancelled refund back to life. Key
versions: **maib-refund v20, reservation-cancel v26, reconcile-refunds v6, scheduled-refunds v3,
complaint-submit v12**. Smoke-tested the auth gates (no money can move on a rejected call):
`scheduled-refunds` and `maib-refund` 401 at the platform JWT gate, and `reconcile-refunds`
(`verify_jwt=false`) 401s from its own `requireSharedSecret` — proving the newly deployed bundle
actually executes. RLS re-verified for the new Finance query: `reservation_changes` is readable by
`diana`/`angela` (ADR-057 policy), so `fetchRefundedChangeAmounts` works from the browser.

**Sequencing.** Backend-first is safe here and carries no window of breakage: the frontend additions
are either pure-PostgREST reads (`fetchRefundedChangeAmounts`) or surface a `{ok:false}` payload the
function already returned before this change, and no action signature changed. Until the owner uploads
`?v=2026071801`, the live CRM simply keeps the old (silent-release, differences-omitted) behaviour
against the new backend. **REMAINING: owner TopHost upload** of the `?v=2026071801` frontend, which
bundles the still-pending ADR-095/096/098 admin+guest frontend with this one.

---

### ADR-100 — CRM "adaugă rezervare": dates first with a 25-villa grid, plus temporary holds (1h/3h/8h)

**Motivation.** Two owner requests for the staff booking form. (1) The villa picker was a free-text
box ("3, 11, 18") *above* the dates, and the mini-calendar disabled **every** date until a number was
typed — availability flowed rooms → dates, which is backwards from how a receptionist works ("the
guest wants 22–24 August, what do we have?"). (2) Staff need to block a villa while a client's cheque
or transfer clears, without inventing a fake paid booking that someone must remember to undo.

#### Part 1 — dates → villas

The form order is now Adulți/Copii → vârste → **Perioadă** → **Căsuțe** → conferință → contact →
temporar → total. The text box is replaced by a permanently visible grid of all **25** villas in three
labelled rows (MICI 1–8, MARI 9–15, HOTEL 16–25), 8 columns of ~36px squares inside the 340px sidebar,
each a real `<button aria-pressed>` with a per-group free counter ("5/8") and a status line
("20 din 25 libere" / "2 selectate din 20 libere" / "Nicio cameră liberă").

- **The grid renders from the canonical 1–25 inventory** (`pricing.ROOM_TYPES[type].roomNumbers`),
  not from `fetchRooms()` — that helper returns only ACTIVE rooms, so a deactivated villa would
  otherwise vanish and shift every number after it. A number missing from the DB payload renders in
  place as `is-inactive`. Occupied villas stay visible, struck through: staff navigate by position.
- **`[data-add-room-numbers]` survives as a hidden input** holding the CSV. Every existing reader
  (`getRoomNumbers`, `validateAddForm`, `calculateStaffTotal`, `buildStaffReservationRows`) and its
  tests keep their single source of truth; the grid is only a controller over that field. Because
  setting `.value` fires no `input` event, every write re-renders and re-totals explicitly.
- **`isAddDateSelectable` no longer depends on the villa selection.** A check-in cell is offered when
  ≥1 active villa is free that night; a check-out cell when ≥1 villa is free for the **whole**
  `[check-in, d)` range. Checking the whole range (not each night) is what prevents the false positive
  where villa A is free on night one and villa B on night two but no single villa covers the stay.
- **Perf:** a `room -> stays` index is built once per reservations array (`buildRoomOccupancyIndex`,
  cached on array identity) and queried with two string comparisons per cell — ISO dates sort
  lexicographically. Without it, 42 cells × 25 villas × ~2 years of rows would be re-scanned per render.
- **Beyond the two-year load horizon** (`ADD_RESERVATION_LOOKAHEAD_DAYS`) the grid reports
  "Disponibilitate neverificată" instead of claiming 25 free villas. Staff may still book that far out
  (ADR-086 removed the advance-booking wall) and the exclusion constraint remains the arbiter.
- **A realtime reload reconciles instead of clearing.** The old `refresh()` cleared the *check-out*
  when a selected villa became unavailable; with dates chosen first that would destroy the stay staff
  are typing up. Now the dates stay, the villas that were taken meanwhile are dropped from the
  selection, and an alert names them. Picking a new check-in also clears the selection (a new stay
  makes the old villas meaningless), and completing a range auto-closes the popover to uncover the grid.
- Clicking a villa before any dates exist opens the date picker rather than doing nothing.

#### Part 2 — temporary holds

A hold is an ordinary reservation row, so `reservations_no_room_overlap` blocks the villa exactly as a
real booking does: **`payment_type='office'` + `payment_status='pending'` + `cash_expires_at` set +
`paid_at` null**, with the price still computed. That triple IS the definition of a live hold; every
pre-existing office row is `paid` with a null deadline, so none of them can match it, and every
cash-specific path (`expire-cash-reservations`, the cash-expiry SMS in `send-reminders`,
`reservation-extend-cash`, `confirm-reservation-payment`) is already gated on `payment_type='cash'`
and cannot see a hold. `paid_at` staying null is what keeps expired holds out of the ADR-095 finance
cancellation report, which filters on it.

No new column: `hold_expires_at` would duplicate the "pending row with a deadline" concept the schema
already has, and an `is_hold` boolean can drift out of sync with type/status. If holds later gain
extensions, history or analytics, add a reservation-kind column and a dedicated expiry together.

Migration `20260718210000_temporary_holds.sql`:

1. **`enforce_temporary_hold_expiry`** (BEFORE INSERT). Staff rows are inserted straight from the
   browser, so a laptop with a wrong clock could create an already-expired or multi-day hold. The
   trigger reads the requested duration and re-stamps `cash_expires_at = now() + 1|3|8h` from the
   **server** clock (nearest bucket), and forces `paid_at` null. Clock skew can at worst change which
   button you appear to have pressed.
2. **`confirm_temporary_hold(uuid)` / `release_temporary_hold(uuid)`** — `security definer`, gated on
   `ecovila_app_role() = 'diana'` and called directly by the CRM as `authenticated` (the
   `swap_reservation_rooms` access model, ADR-091). Confirm re-checks `cash_expires_at > now()` inside
   the UPDATE, so the CRM cannot revive a hold in the ≤60s window between its deadline and the next
   cron tick, moves the whole `booking_group_id` at once, and asserts no group row is left pending
   (a partial confirmation rolls back). Not `confirm-reservation-payment`: that function filters
   `payment_type='cash'` and would silently match 0 rows.
3. **`ecovila-expire-temporary-holds`** — a pure-SQL pg_cron job (the `ecovila-expire-maib-sessions`
   pattern), every minute, cancelling with `cancellation_reason='hold_expired'`. Deliberately **not**
   a branch inside `expire-cash-reservations`: that path texts and emails the guest when a hold dies,
   which is wrong for an internal block. Owner decision: expiry is silent for everyone, and confirming
   a hold sends the guest nothing — consistent with existing "din oficiu" bookings.

**Guest self-service (found in review).** A live hold was an active guest reservation to the OTP
lookup: `reservation-lookup-start` counted it, `reservation-lookup-verify` returned it, and
`gestionare.js` would render the normal management panel — so a guest could see, and **cancel**, an
internal staff hold, firing guest cancellation notifications for a booking they were never promised.
Both functions now exclude live holds via a shared `EXCLUDE_LIVE_HOLDS_FILTER` (De Morgan over the
triple; filtering only `verify` would send an OTP and then show an empty list). Confirmed holds
(office + paid) stay visible. For the same reason `reservation-reschedule` skips its "dates moved"
SMS for a live hold.

**CRM surface.** Holds get their own sidebar section, hidden until one exists, so the load-bearing
"Plăți cash în așteptare" panel keeps its exact meaning and behaviour. Each card shows the guest,
villa, price and an hours-aware countdown with **no** grace (`formatHoldCountdown`; the cash
`formatCountdown` keeps its historic +10 min), plus **Confirmă** / **Eliberează**. Calendar cards are
hatched + dashed ochre so provisional never reads as confirmed, and the reservation dialog gains a
"Confirmă rezervarea temporară" action. Realtime reloads are now debounced 400ms — one row event per
villa × seven queries per reload made grouped writes (and now cron expiries) stampede.

**Three bugs found by driving the real form in a browser, not by the unit tests:**

1. `readNumberList('')` returned `[0]` — `Number('')` is 0 and passes `Number.isInteger` — so an empty
   villa field parsed as "villa 0" and the grid announced "Căsuța 0 … a fost deselectată" on load.
   Blank segments are now dropped before `Number()`.
2. The close-on-outside-click listener treated the villa square that OPENS the picker as an outside
   click and shut it in the same tick (`isClickOnRoomSquare` now exempts it, like the picker itself).
3. **`form.reset()` does not clear `<input type="hidden">`** — hidden inputs use the "default" value
   mode where setting `.value` writes the content attribute, so the value is its own default. The
   dates therefore survived every "add reservation" (a pre-existing bug, previously masked because the
   villa text box did clear). `clearAddFormSelection` now clears the stay and the selection explicitly.

**Tests.** +18 in `admin-crm.test.mjs` (grid model incl. all 25 squares/grouping/inactive/occupied/
selected, reconciliation, the cross-night intersection case and half-open boundaries, the unverified
horizon, paid-office vs 1h/3h/8h hold rows with `paid_at === null`, hold duration parsing, the
Chișinău-clock expiry copy, hold card class + countdown, the migration's trigger/RPC/cron predicates
and grants, and the lookup exclusions) plus the three regressions above, then +4 more for the QA
round (hold release vs guest-notifying cancel, occupied-but-not-arriving, finance booking list, the
straddling-horizon case). **node 337 + deno 127 green.**

**Verification.** Driven end to end in a browser against the real modules with a throwaway harness
(deleted after use — it would otherwise have shipped to TopHost): dates → grid → multi-select →
totals → hold submit payload → post-submit reset, plus a side-by-side of the hold/pending/paid card
styles.

**QA round (independent GPT-5.6 pass over the finished diff).** Eleven findings; eight fixed here,
three accepted and recorded:

1. *(fixed)* **The DB allowed an invisible, permanent hold.** Nothing required an `office + pending`
   row to carry a deadline — the trigger returns early on a null one, and the panel, both RPCs and
   the cron all require a non-null one, so such a row would block a villa forever with no way to
   release it from the CRM. New `reservations_live_hold_requires_deadline` CHECK (added `NOT VALID`
   so it cannot fail on legacy rows, but is enforced on every write from now on).
2. *(fixed)* **"Șterge rezervarea" on a hold texted the guest.** The dialog's delete path runs the
   booking-cancellation flow, which ends in `notifyReservationCancellation` — telling a guest their
   booking was cancelled when all they had was a villa being held. `deleteReservation` now routes a
   live hold to the release RPC (still behind the two existing confirmations).
3. *(fixed)* **Filtering the OTP list was not enough.** Manage tokens are phone-scoped, so a token
   holder could still open — and cancel — a hold by id. `reservation-manage-details` and
   `reservation-cancel` now apply the same shared filter, making "a live hold is invisible to the
   guest" true on every rail rather than only the list.
4. *(fixed)* A committed confirm/release could be reported as a failure when the follow-up reload
   failed, and PostgREST rejections (plain objects, not `Error`s) surfaced as "Eroare necunoscută",
   swallowing the RPC's own message. The RPC call and the reload are now separate, `errorMessage`
   reads `.message` off any shape, and the dialog stays open on failure.
5. *(fixed)* **Overlapping reloads could apply out of order**, letting an older response re-offer a
   villa that had just been taken. `loadDashboard` now carries a generation counter and drops its
   own results if a newer load started meanwhile; the debounced realtime reload also has a rejection
   handler instead of an unhandled promise.
6. *(fixed)* **A stay crossing the availability horizon discarded conflicts that were already
   known** — `unverified || isRoomFree(...)` marked every villa free, including one with a loaded
   booking in the near half of the range. Known clashes are now always honoured; "unverified" only
   describes the part nothing was fetched for.
7. *(fixed)* Live holds inflated Finance's "bookings created today" count/list before confirmation.
8. *(fixed)* Live holds counted as arrivals/departures in the dashboard stats while the Situația
   zilnică tab (paid only) showed nothing — staff would chase an arrival that does not exist. Holds
   still count as occupied villas, which is what they are.
9. *(accepted)* `reservation-reschedule` reads the row before writing, so a hold confirmed by
   someone else mid-move would keep its SMS suppressed. The harmful direction (texting about a hold)
   cannot happen; the underlying "RPC updates zero rows and still reports success" is a pre-existing
   ADR-087 gap, tracked separately.
10. *(accepted)* A hold outlives its displayed deadline by up to the cron's one-minute tick — the
    exclusion constraint does not read the timestamp. Confirm re-checks the deadline, so nothing can
    be confirmed late; only the villa's release is up to a minute behind.
11. *(accepted)* An INSERT that waits on an exclusion-constraint conflict longer than the chosen
    duration could commit already expired (transaction-stable `now()`); the next cron tick clears it.

**Deploy — BACKEND LIVE prod 2026-07-19.** Migration `20260718210000_temporary_holds.sql` applied via
`supabase db push --linked` (history was 1:1 aligned through 20260708120000, so plain push was safe —
see the ADR-041 note), together with ADR-101's `20260719100000`. Verified live, not assumed:
`ecovila-expire-temporary-holds` present and active in `cron.job` (every minute); both triggers on
`reservations`; `confirm/release_temporary_hold` SECURITY DEFINER with grants to
authenticated+service_role and `reschedule_reservation_group` back to service_role-only after the
replace. Two **rollback probes** against prod: (1) an insert with a 10-minute client deadline and a
smuggled `paid_at` came back `expiry_minutes=60, paid_at=NULL` — the trigger snapped to the 1h bucket
from server time and forced paid_at null; (2) an `office+pending+NULL-deadline` insert was rejected by
`reservations_live_hold_requires_deadline` (check_violation). Both transactions aborted by design —
nothing persisted. All five functions deployed
(`reservation-lookup-start`, `reservation-lookup-verify`, `reservation-manage-details`,
`reservation-cancel`, `reservation-reschedule`) and smoke-tested: all 401 unauthenticated; with an
anon JWT, lookup-start runs the new validation (`Invalid phone number.` — its 500-instead-of-400
status is a pre-existing `_shared` quirk, flagged separately) and reschedule's staff-role gate
rejects anon. **REMAINING: owner TopHost upload** of `?v=2026071901`, which also carries the
still-pending ADR-095/096/098/099 frontend. Until then the live CRM simply doesn't offer the hold
checkbox or the grid — the backend additions are inert without it (the sequencing constraint —
DB-before-checkbox — is satisfied).

---

### ADR-101 — The reschedule RPC must refuse to "succeed" over vanished rows (ADR-087 follow-up)

**Problem.** `reschedule_reservation_group` (ADR-087) applied each patch as an UPDATE guarded by
`cancelled_at is null and payment_status in ('pending','paid')` and never checked row counts. If a
row was cancelled between the Edge Function's read and the RPC call — a guest cancellation, the CRM
delete, or (since ADR-100) the hold-expiry cron or a hold release — the UPDATE matched **zero rows**,
the RPC returned void, and the CRM reported the move as done. The calendar then showed a move that
never happened; for a partially-cancelled group the surviving rows moved while the dead ones kept the
old dates. Found by the ADR-100 QA sweep (item 9's second half), fixed as its own ADR because it
predates holds.

**Decision.** Migration `20260719100000_reschedule_rpc_row_assert.sql` recreates the function with
`get diagnostics … row_count` after every per-patch UPDATE in **both** phases; a zero-row patch
raises `P0002`, rolling the whole move back — the same all-or-nothing contract the 23P01 path already
had. (Phase 2 cannot actually miss — phase 1's UPDATE row-locks every row inside the same
transaction — but the assert is a cheap invariant.) An independent GPT-5.6 checksum comparison
confirmed the body is byte-identical to ADR-087's outside the asserts, and that duplicate patch ids
cannot fire P0002 spuriously. `reservation-reschedule` maps P0002 to a retriable **409** («Rezervarea
nu mai este activă — a fost anulată sau eliberată între timp»), surfaced in the dialog by the
existing ADR-087 `readInvokeErrorDetail` path.

**Also fixed here (ADR-100 QA item 9, first half):** the hold-SMS suppression was decided on the
pre-move read, so a hold confirmed while the move was in flight — now a real booking — would have
been moved silently. The function now re-reads the opened row's `payment_type/payment_status/
cash_expires_at` after the commit and decides on fresh state. *Accepted residual:* the re-read is not
commit-consistent — a confirm landing in the microseconds between RPC commit and re-read yields an
SMS whose content is nevertheless correct (the just-confirmed booking's real new dates), and the
suppress direction needs that same race plus a failed re-read; making it airtight would mean changing
the RPC's return type (DROP + re-CREATE), which is not worth it for a benign outcome.

**Tests.** +1 source-contract test in `admin-crm.test.mjs` (row-count asserts + P0002 predicates in
the migration, the 409 mapping, and the post-move SMS decision); the existing "guest-facing rails"
test updated for the new guard name. **node 338 + deno 127 green.** `deno check` clean.

**Deployed to prod 2026-07-19** together with ADR-100's backend (same `db push` + function deploy,
verified above). No frontend change — the CRM already surfaces function-provided 409 messages, so the
asset token stays `?v=2026071901`.

---

### ADR-102 — Guest input errors answer 400, not 500

**Problem (found while smoke-testing the ADR-100 deploy).** `POST /reservation-lookup-start` with
`{"phone":"invalid"}` returned the right body — `{"error":"Invalid phone number."}` — with status
**500**. `errorResponse` maps anything that is not an `HttpError` to 500 (`_shared/http.ts:25`), and
several older validation helpers threw a plain `Error`. So every guest typo was filed as a server
fault: 5xx dashboards and any future alerting could not distinguish "our database is down" from
"someone mistyped a phone number". The public booking flow had the same bug on its whole input
block, which is the busiest guest path on the site.

Behaviourally this was invisible — Supabase's `functions.invoke` raises `FunctionsHttpError` for any
non-2xx and the frontends read the error *body* (`readInvokeErrorDetail`, ADR-087), and no frontend
branches on status. This is about honest telemetry, not user-visible behaviour.

**Decision.** Convert caller-fault validation to `HttpError(400, …)` in the three helpers that
predate the convention. This is not a new pattern: `reservationChanges.ts` (ADR-057) and
`pricingGuard.ts` already answer 400/404/409 for exactly these cases.

- `reservationManage.ts::assertValidPhone` and `complaints.ts` (category + description bounds) throw
  `HttpError(400)` directly — both are only ever called with guest-supplied values.
- `reservations.ts::buildReservationRows` maps at the **boundary** instead of per check:
  `normalizeReservationInput` does no I/O and reads no state, so every throw inside it is by
  construction a rejected request body. This matters because its field helpers (`requiredString`,
  `isoDate`, `guestNameField`) are shared with `buildCancellationTokenRows`, where the values are
  SERVER-generated — a failure there is our bug and must keep reporting 500. Converting the helpers
  themselves would have made the inverse mistake and quietly relabelled real server faults as client
  errors.

**Deliberately left as 500:** every DB/provider failure, `pricingGuard`'s "No pricing tiers are
configured" (a server misconfiguration), and all of `maib.ts` — including the callback body check,
because changing what we return to a payment provider's callback can change its retry behaviour.

**Tests.** +2 deno tests asserting the status, not just that something throws: rejected booking
input answers 400 *and* keeps its guest-facing message through `errorResponse`, while
`buildCancellationTokenRows` on a missing id stays 500; the phone guard normalizes spacing but
answers 400 for every malformed shape; the complaints tests now assert `HttpError(400)` too.
**node 338 + deno 129 green.**

**Deployed to prod 2026-07-19** — all 26 functions, not just the 12 that bundle the three changed
modules, so no function can keep serving a stale copy of a shared file (the ADR-099 stance). Verified
live against the real endpoints: the originally reported call (`{"phone":"invalid"}`) and a bare
`+60843453` both answer **400** with their bodies unchanged; the complaint category/description
bounds and three public-booking rejections (`adults:0`, injected `notes`, empty list) likewise.
Regression-checked in the same pass: unauthenticated **401**, anon-on-staff-function **401**,
malformed JSON **400**, `GET` on a POST-only function **405**, and a valid lookup still returns
**200** with a real `lookupId` — which also exercises the ADR-100 hold-exclusion filter in the same
query. No frontend change and no asset-token bump: the token stays `?v=2026071901`.

---

### ADR-104 — Partial cancellation: drop some villas of a booking and refund a typed amount

**Problem.** A guest who booked three villas and gives up one had no path through the CRM. The only
control was "Șterge rezervarea", which cancels the whole booking group and refunds the full payment.
Staff worked around it by hand: patch the pending `maib_refunds` row with the amount and wait for the
reconcile cron (recorded in the 2026-07-27 correction — 2 villas booked by mistake, 850 of 6.000 MDL
returned). That is not something the owner can do unaided, and it leaves no CRM trail.

**Shape.** Opening a reservation now offers **Anulare parțială / restituire**: the booking's live
villas as a ticklist, an empty amount field the owner fills in by hand (their explicit requirement —
the sum is never computed for them), and a typed `anulez` confirmation, mirroring the swap dialog's
`schimba`. Selection starts empty, so a mis-click does nothing. Cash/office bookings get the amount
field disabled — that money goes back over the counter, not through MAIB.

The block restates the consequence in figures as the amount is typed: *"Restitui 3 500 MDL din
12 200 MDL încasați. Restul de 8 700 MDL nu va mai putea fi restituit prin MAIB."* That sentence is
the whole safety design, see below.

**One server call, not three.** `reservation-partial-cancel` (diana-only) validates, cancels,
refunds and notifies in one request. The existing full-cancel path does those as three browser calls
(`updateReservationGroup` → `maib-refund` → `reservation-cancel-notify`), where a closed tab strands
a booking cancelled with the money still taken. Extending `maib-refund` was rejected too: it is a
payment primitive and has no business owning villa selection or guest email.

**Immediate, not on the 60h cooldown.** ADR-096's cooldown exists to blunt *guest* fraud; this is a
deliberate staff action, usually taken with the guest on the phone, and the owner asked for "proceed
and it will cancel and refund". Codex argued for scheduling it instead, since a mistyped amount is
unrecoverable. That risk is real but it is a *typo* risk, and a typo is best caught at the moment of
typing — hence the restated arithmetic and the typed confirmation — not by a 60-hour wait that would
also delay every correct refund. Recorded as a deliberate trade, not an oversight.

**MAIB refunds exactly once per payment.** A partial refund permanently consumes that single refund.
The engine used to hide this: `attemptBookingRefund` short-circuits on an already-succeeded
`maib_refunds` row and answers `{ok:true}` with no money moving. So the preflight refuses:

- a **succeeded** row → 409 naming the amount already returned ("transferă restul manual");
- any other **non-terminal** row (a guest refund cooling down, or one mid-flight) → 409, because
  executing here would overwrite that row's amount and pay out a different sum than the one someone
  else already set in motion. Staff cancel or release it in Finance first.

The same lie reached guests: `reservation-cancel` set `refundScheduled = true` unconditionally, so a
guest cancelling the rest of a partially-refunded booking was told a refund was scheduled that no
cron would ever pay. It now reports honestly, stamps `cancellation_reason` from what actually
happened, and raises a staff alert for the manual transfer.

**All or nothing, inside the transaction.** The first draft cancelled with a guarded PostgREST
UPDATE and compared the returned row count in JavaScript. Codex correctly flagged that as not
atomic: a one-of-two match *commits*, and the 409 arrives too late — one villa cancelled, no refund,
no notice. The `cancel_reservation_rows` RPC (migration `20260811120000`) asserts its own
cardinality and raises P0002, so a mismatch rolls back and the refund is never reached. Same lesson
as ADR-101, with money attached. Cancel still precedes refund: money returned against a booking that
stayed live is the worse failure, and an unconfirmed refund is retried by the 30-minute cron.

**The same transaction also CLAIMS the refund**, which the QA round showed was necessary twice over.
Checking `maib_refunds` in the function and then executing is check-then-act: a guest cancellation
scheduling its own (full) refund in that window would have been overwritten with the staff amount
and paid out immediately, because the staff path passes `allowCancelled`. And a cancellation that
committed before any refund row existed could strand the guest with neither villa nor money if the
row write then failed. `pay_id` is unique, so the insert *is* the lock: the RPC inserts the refund as
`requested` with `eligible_at` ten minutes out, and only a row staff previously *aborted* may be
re-claimed. Normal path, the function executes it a second later; crashed path, the reconcile cron
finishes the payout within the hour.

**Other defects the QA round surfaced and this change fixes.** A payment can be marked `refunded`
with no `maib_refunds` row at all (manual reconciliation does exactly that) — calling MAIB again
returns REVERSED, which the engine reads as success, so the preflight now refuses on the payment's
own status too. `maib-create-payment` inserts its payment row *before* stamping
`payment_in_progress`, so the reservation flag alone left a window where a checkout for the original
amount was already open; the guard now also looks for an unexpired `created`/`pending` payment. The
CRM re-reads the typed confirmation at submit time (a failed attempt re-enabled the button, and the
word could have been cleared meanwhile) and measures the unrefundable remainder against the whole
booking group rather than its live villas, so a villa dropped earlier without a refund still counts
as money stuck on that payment. Ticking *every* villa is a full cancellation that nonetheless
returned a hand-typed sum, so `buildCancellationEmail` and `cancellationConfirmationSms` gained an
optional refund line. `/gestionare` no longer badges a booking "Rambursată" off a partially refunded
payment while the guest still has live villas — that contradicted the confirmation page.

Two pre-existing holes were fixed in passing because this feature makes them reachable: a paid
add-guests difference landing on a change that is no longer pending was only `console.error`-ed,
stranding captured money with nobody told — it now raises a staff alert; and every SMS carrying an
amount was silently UCS-2, because the shared money formatter joins thousands with U+00A0, which is
outside GSM-7. Any sum from 1.000 MDL up cost two or three segments instead of one. SMS now uses a
plain-space formatter, and the tests check the GSM-7 alphabet itself rather than counting characters
(the old length-only assertions passed straight through the bug).

**Money in flight blocks the operation.** A live MAIB/MIA checkout settles at the amount it was
created with, against whatever rows survive — cancelling mid-checkout can charge for three villas
and deliver two. Any live `payment_in_progress` session on the group is a 409. An open "add guests"
change has the same defect (it quotes the old villa count), so the flow calls `supersedeOpenChanges`
before touching inventory. Paid change differences are deliberately **not** swept: the typed amount
is the only money that moves.

**A booking group can now hold cancelled and live rows at once** — a first, and several readers
assumed a group cancels as a unit:

- `reservation-manage-details` loaded every row: `/gestionare` showed the guest a villa they no
  longer had, at the pre-cancellation price, and read the booking's status off the first row — which
  could be the cancelled one. Now returns live rows whenever any survive.
- `reservationChanges` required *every* loaded row to be paid and live, so one cancelled sibling
  locked the guest out of "add guests" for the villas they kept; and the change email listed ghost
  villas.
- `crm-daily`'s group helper fed the "Achitat" total, the repricing quote behind a guest edit, and
  the towel-card writes — all of which counted the dropped villa.
- Finance's bookings-by-day merged the group into one row, summing the cancelled villa back in and
  taking the status from the lowest-numbered villa: a 3-villa booking with one cancellation could
  read "anulată" at the full price. Split into a live entry and a cancelled one.
- Scheduled notifications (arrival reminder, review request) pick the owner from the *filtered*
  active rows, so cancelling the current owner promotes the next villa and sends the guest the same
  message twice. `resolveStableGroupOwnerIds` resolves the dedup key across the whole group
  (cancelled rows are never deleted, so it never moves) — the split `send-checkin-welcome` already
  used.
- The cancellation notice itself keys on rows cancelled by *this* call, so a second partial
  cancellation of the same booking still reaches the guest, and uses a new localized email/SMS that
  names what was dropped, what stands and the refunded sum — the plain cancellation copy would tell
  a still-arriving guest their booking is off.

**Finance now reports the sum actually refunded.** `refunded-groups` returns
`{bookingGroupId, amount}` from the real refund record instead of a bare id list; the cancellations
view used to assume the cancelled villas' full price came back. The payout-fee tier follows the
transferred sum too (850 MDL is the 20 MDL tier, not the 12.200 MDL booking's 40). A group with no
refund record keeps the old estimate, and a plain Set still works, so nothing regresses.

**Not built:** a durable cancellation-event/refund-allocation ledger, which Codex recommended. At
this volume (25 villas, one operator, a handful of partial cancellations a year) `maib_refunds` plus
`cancellation_reason` is enough of a trail. The one known gap it leaves: two partial cancellations of
the same booking in different months would show the same refund amount in both months' Finance
reports.

**Tests.** +24 node (dialog wiring and confirm word, live-villa-only list, the restated arithmetic
and the whole-payment remainder, the RPC's all-or-nothing contract, its refund claim and its
service-role-only grant, the refund refusals including the row-less refunded payment, the partial
guest notice, both in-flight guards, the stale add-guests alert, the guest-page filters and the
manage-page badge, the honest `reservation-cancel` reporting, the 0-versus-garbage amount handling,
the stale-handler and re-confirmation guards, the backward-compatible `refunded-groups` shape, daily
totals ignoring a cancelled villa, Finance's real amounts and the split bookings-by-day row) and +8
deno (partial email names dropped/remaining/refund and omits the refund block at zero, the refunded
full cancellation, the unchanged plain one, SMS one-segment in ro/ru/en checked against the GSM-7
alphabet, unknown-language fallback, and the stable owner surviving the cancellation of its own
villa). **node 362 + deno 137 green.**

**Deployed to prod 2026-08-11.** Migration `20260811120000` pushed with no history drift (local and
remote matched up to `20260719120000`), then **all 27 functions** redeployed — not just the ones that
bundle the changed shared modules, so none can keep serving a stale `notifications.ts` or
`reservationChanges.ts` (the ADR-099 stance).

Verified live rather than assumed. The RPC exists as `security definer` with EXECUTE granted only to
`postgres` and `service_role` — `anon`/`authenticated` are absent. Both of its raises were probed
against the real database: ids that match nothing answer `P0002: Expected to cancel 1
reservation(s), matched 0`, and passing a `pay_id` that already carries a succeeded refund answers
`P0001: A refund already exists for payment …` — after which that real refund row was re-read and
found untouched (still `succeeded`, 3.650 MDL), confirming the raise rolls the whole call back. The
new endpoint answers **401** unauthenticated, **401** with the anon key (not a staff user) and
**405** on GET. Regression-checked on the redeployed guest endpoints, which is what proves the shared
modules resolve: `reservation-lookup-start` **400** on a bad phone, `reservation-manage-details`
**401** on a bad token, `reservation-cancel` and `reservation-change-create` **400** on missing
input — the ADR-102 statuses intact.

Two facts about the existing data, checked before shipping: all 20 refunded payments in production
history have a real `maib_refunds` row, so Finance reads true amounts everywhere and never falls back
to the old estimate; and **no booking group currently holds a mix of cancelled and live rows**, so
the new reader filters change nothing retroactively — they only matter from the first partial
cancellation on.

**Frontend** token `?v=2026071901` → `?v=2026081101`, `dist/tophost` regenerated (22 MB). The owner
uploads it; until then the live CRM runs the old bundle, which is why `refunded-groups` still returns
its plain `groups` id list alongside the new `refunds` array.

---

### ADR-105 — Withhold a 1.4% bank processing commission from refunds

**Problem.** The owner's request, verbatim: "Can you make so that when we refund someone, we withhold
1.4% commission from them. So basically we only refund 98.6% of what they paid us. Bank allowed us to
deduct processing fees." This is a policy number, not an exact pass-through of MAIB's costs. ADR-095
measured the real cost as approximately 0.7% on the inbound payment plus a flat 20/40 MDL payout tier;
1.4% therefore under-recovers below roughly 2.900 MDL and over-recovers above it. The owner knowingly
chose the flat rate because one number can be stated clearly in the Terms and applied consistently,
rather than exposing guests and staff to the provider's two-part fee schedule.

**One quote, made at refund INTENT.** Every authorization fixes three integer-MDL figures — gross,
net and withheld — persists them on the refund row, and every executor sends the stored net. No
executor is allowed to quote again. This is the core invariant because `reconcile-refunds` may retry a
row for up to 60 days and re-enters `attemptBookingRefund` with the stored amount. If execution
treated that stored net as a fresh gross basis, each retry would deduct again; the original attempt
plus three retries would withhold about 5.5%, not 1.4%. The boundary is architectural rather than a
rule future callers must remember: policy belongs to intent creation, while execution only transports
the already-authorized amount.

**Rounding favours the guest: `net = ceil(gross * 0.986)`.** The first draft used `round()` and said
that this could never withhold more than 1.4%. Both reviewers disproved the claim: rounding the net to
nearest also rounds the residual fee to nearest, and that fee can round up. On a 36 MDL gross refund,
it withholds 1 MDL, or 2.78%. Taking the ceiling of the net instead floors the withheld fee, so the
guest always receives at least 98.6%, the withheld amount is never above 1.4%, and the Terms' “cel
puțin 98,6% / până la 1,4%” is literally true rather than approximately true. The deliberate cost is
that sufficiently small refunds withhold nothing at all.

**Whole MDL, not bani.** Codex argued for `numeric(12,2)`, which would preserve the percentage more
closely. Rejected: every money value in this system is integer MDL, and introducing decimals here
would leak them into the MAIB payload, SMS/email formatters and CRM. Codex also flagged “MAIB rejects
decimal refunds” as an unverified provider risk. Taking that live-money risk to recover less than 1
MDL of precision is the wrong trade; guest-favouring whole-MDL rounding keeps the established money
contract end to end.

**Ships inert.** The rate comes from `ECOVILA_REFUND_COMMISSION_BPS`, defaults to 0 and is capped at
140. The zero default protects three real rollout windows. The frontend reaches TopHost days after a
backend deploy, so a live deduction during that gap would take money while the site still promises a
full refund. All 27 functions deploy sequentially while the 30-minute cron continues to run; at rate
0, an old executor and a new executor send the same amount despite seeing different schema and shared
code generations. And rollback is one secret flip rather than another full deploy. “Forgot to turn it
on” is visible and costs EcoVila money; “turned on before disclosure” silently takes money from guests
without notice. The safer failure is therefore off.

**Expand first, contract later.** The first migration draft made `gross_amount` `NOT NULL`. That
would have rejected inserts from the still-deployed old `scheduleBookingRefund`; `reservation-cancel`
catches that scheduling failure while continuing to cancel the booking, leaving a guest cancelled
with no refund. The new quote columns are nullable, and all mixed-version checks tolerate null until a
later contract migration can prove every writer has moved. The same compatibility lesson applies to
`cancel_reservation_rows`: PostgreSQL keys functions by argument types, so `create or replace` with
extra defaulted parameters does not replace the old signature. It leaves both overloads callable, and
the existing eight-key call becomes ambiguous with 42725. The migration must DROP the old function
before CREATEing the expanded one.

**One staff override covers both cancellation paths.** A single checkbox, off by default, governs
full cancellation and partial cancellation. The server default remains `withhold: true`, so an old
cached CRM that does not know the field cannot accidentally grant a full refund. The override exists
because withholding EcoVila's bank fee is indefensible when EcoVila cannot deliver: overbooking, our
own operational error, and circumstances outside anyone's control such as force majeure are distinct
situations, but they share the remedy that the guest is made whole. The choice applies to every
authorization created by that cancellation and is persisted as the audit trail with rate 0 and policy
version `adr-105-override`. Codex proposed a mandatory typed override reason. Rejected as friction
that does not pay for itself in a two-person CRM; the explicit checkbox and persisted policy decision
answer the operational question without manufacturing low-value prose.

**A typed staff amount is the GROSS basis.** The owner chose that meaning: when staff type 1.000 MDL,
they approve 1.000 MDL for restitution before commission, not the amount the guest must receive. The
CRM therefore restates gross, net and withheld as the field changes and names the NET amount on the
submit button. This extends ADR-104's safety design — “the typed sum is restated back literally” —
instead of quietly changing the semantics of its most consequential field.

**The adversarial rounds changed the design, not just the tests.** An early quote assertion required
a complete quote even on ADR-104's already-spent refund slot, breaking the deliberate path that
reports a manual transfer instead of pretending MAIB can refund twice. Another equality check compared
audit labels along with the monetary quote, so equivalent money could be rejected because provenance
text differed. The lesson is to assert the money invariant where money can still move and keep audit
metadata descriptive, not let a new invariant erase an older terminal state.

The same review caught promises being made before authority existed. Guest preview exposed a refund
for spent refund slots and uncaptured payments; both must be excluded before showing a number. A
multi-row quote stamp was not atomic, so a partial write could show the guest 986 MDL and later let an
executor send 2.179 MDL from an unstamped sibling authorization. The quote and every authorization it
governs now commit as one database operation. The CRM also hardcoded 1.4%, which would lie throughout
the intentional rate-0 window; presentation reads the effective quote instead of guessing policy.

Most importantly, this work uncovered and fixed a pre-existing ADR-104 defect. `reconcile-refunds`
swept every paid add-guests difference after seeing a `maib_refunds` row, because its comment assumed
such a row could only mean the whole booking had been cancelled. A partial cancellation leaves the
booking live, so that sweep could refund differences the guest was still using. Refund ownership must
come from the persisted intent, not be inferred from the mere existence of a booking-level row.

**Concurrency is deliberately scoped.** Claims remain non-exclusive. Only the completion write is
conditional, so a concurrent late attempt can no longer downgrade a `succeeded` refund and raise a
false “not finalized” alert after money really moved. A full lease was considered and rejected: a
naive compare-and-set lease would also prevent the cron from recovering genuinely stuck `processing`
rows. The chosen guard closes the observed destructive race without turning an executor crash into a
permanent refund stall.

**Terms describe the approved sum.** Section 12 promises at least 98.6% returned and at most 1.4%
withheld from “suma aprobată spre restituire”, not “suma achitată”: a staff partial refund applies the
rate to the amount staff approved, not necessarily the whole captured payment. Section 23 previously
said the Terms version in force when a booking was made governs that booking, which contradicted
applying this policy to existing bookings. The owner chose an effective-date carve-out in §12 from 1
septembrie 2026, with a pointer in §23. That clause changes the economic treatment of existing
bookings and warrants legal review before publication.

**Deliberately out of scope.** `reservation-cancel` still schedules the refund before cancelling with
an unguarded UPDATE; that ordering and atomicity remain its own ADR rather than being silently widened
here. Terms-version consent stamping was also not added. The effective-date carve-out is the chosen
policy mechanism for this release, not a claim that per-booking consent history now exists.

**Backend LIVE 2026-08-25, and deliberately still inert.** Both migrations were applied with
`supabase db push` (`migration list --linked` showed the histories aligned first, so no repair was
needed) and all 27 edge functions were redeployed. Verified on production, not assumed: all 22
existing `maib_refunds` rows backfilled with `gross_amount = amount + withheld_commission` and zero
violations; `cancel_reservation_rows` left with exactly ONE 12-argument signature, so the overload
ambiguity this ADR warned about cannot occur; `prepare_full_refund_intent` present and its
`P0002 Invalid main refund quote` guard raised against the live database; the
`ecovila-reconcile-refunds` cron still active on its 30-minute schedule; and smoke calls returning
our own `400`/`401` bodies rather than a boot crash.

`ECOVILA_REFUND_COMMISSION_BPS` was **not** set, so the deployed code computes `net = gross` and
withholds nothing.

**Still to do, and the order is the safety property — see below.**

### ADR-105 pending activation (do this after the next TopHost upload)

The 2026-08-25 upload did not reach the host: every live file still returned
`last-modified: Tue, 11 Aug 2026`, `checkout.html` still served the ADR-104 token, and
`termeni-conditii.html` contained no commission clause at all (checked cache-busted). The backend was
therefore left inert on purpose. Activating it against that frontend would have withheld money from
guests while the published Terms still promised a full refund and disclosed nothing — the exact
outcome the inert default exists to prevent.

After any future re-upload, confirm the frontend is genuinely live BEFORE activating. Do not rely on
the upload appearing to succeed:

```bash
curl -sI https://ecovila.md/checkout.html | grep -i last-modified
curl -s https://ecovila.md/checkout.html | grep -o 'v=20260[0-9]*' | sort -u
curl -s https://ecovila.md/termeni-conditii.html | grep -c '1,4%'
```

The date must be recent, the token must match the repo's current `?v=` stamp (whatever
`npm run bump:assets` last applied — it will move again as later features ship), and the Terms grep
must be non-zero. Only then:

```bash
supabase secrets set ECOVILA_REFUND_COMMISSION_BPS=140 --project-ref mckchrviaawdxtsfytut
```

If later work redeploys the functions, the secret persists — it is project-level, not per-function.
To roll back at any time, unset it or set it to `0`; already-stored quotes keep their recorded rate,
so nothing recomputes retroactively in either direction.

The rollout is still not finished at that point. One real low-value refund must be checked against
the maibmerchants statement to confirm MAIB accepts a 98.6% partial refund of a full-value payment.
Unit arithmetic and a successful API response cannot substitute for that provider-side money probe.
The Terms effective-date clause (1 septembrie 2026) also warrants the owner's legal review before it
is relied upon against bookings made earlier.

### ADR-106 — Standalone payment links in the CRM (MIA + card), independent of reservations
- **Date:** 2026-08-26 / 27.
- **Decision:** Diana can mint a **standalone payment link** from a new Diana-only CRM tab
  ("Linkuri de plată"): an amount in integer MDL, a rail chosen at creation (**MIA** or **card
  MAIB**, immutable per link), an optional 120-char label, and an optional expiry
  (`Fără expirare` — the default — / 1h / 3h / 8h). She copies
  `https://ecovila.md/plata.html?p=<uuid>` and sends it herself (WhatsApp/Viber); the payer opens
  it and pays. A link is **single-use** and touches **no reservation**: no availability, no
  booking notification, no `Purchase` analytics event, no reservation refund/cancellation logic.
  New tables `payment_links` + `payment_link_attempts`, new functions `payment-link-admin`
  (staff) and `payment-link-public` (payer), a payment-link branch in both MAIB callbacks, and a
  new guest page `plata.html`.
- **Why standalone (owner's decision, asked explicitly):** the brief gave only amount and expiry.
  Deposits, event advances, restaurant/spa bills and off-platform payments have no booking to
  attach to, and reservations already have a complete automated rail
  (`create-reservation` → `checkout.html`). Binding links to reservations would have re-entered
  the audited settlement/refund path for no gain. Recorded as deliberate scope, not an oversight.
- **The core mechanic — the provider session is minted LAZILY**, only when the payer presses
  "Plătește" (`payment-link-public` action `start`), never when Diana creates the link. Four
  reasons: a MAIB card session lives minutes while a link may never expire; we cannot expire a
  MAIB checkout URL ourselves, so handing the raw provider URL out as "the link" would make
  *Revocă* and the 1h/3h/8h options decorative; a WhatsApp/Viber preview crawler must not burn a
  session; and a MIA QR has its own short provider lifetime, so minting at open time keeps the
  displayed QR fresh. The accepted cost is 1–3 s on the payer's first press, and provider
  misconfiguration surfacing to the payer rather than to Diana — bounded by the recovery paths
  below. Both independent planners (Codex, Gemini) reached this design separately.
- **Claim before mint.** The attempt row is inserted **before** MAIB is called and
  `attempt.id` is the MAIB `orderId`. That ordering is what makes an orphaned provider session
  recoverable: if the process dies after MAIB responds but before `pay_id` is stored, the later
  callback still resolves the attempt by `orderId` and settles it. A partial unique index allows
  one live (`creating|pending`) attempt per link; the loser of a race waits for and reuses the
  winner's session, mirroring `maib-create-payment` (ADR-089). A stale `creating` older than two
  minutes, or a `pending` past its own deadline, is superseded and best-effort cancelled at MAIB.
- **Never trust a callback — both rails re-read MAIB.** MIA uses the existing
  `GET /v2/mia/payments?orderId=`. For card this ADR adds **`GET /v2/checkouts/{id}`**
  (`getMaibCheckout`), verified against docs.maibmerchants.md before being designed in: it
  returns `status`, `amount`, `currency`, `order.id`, `payment.paymentId` and `payment.status`.
  That closes the card callback-loss gap the plan had accepted as a manual-portal fallback — a
  lost card callback is now recoverable authoritatively from the stored `checkoutId`.
  **`POST /v2/checkouts/{id}/cancel`** (`cancelMaibCheckout`) was verified the same way and is
  used on revoke/supersede; MAIB documents that it refuses terminal states, so it can never kill
  a completed payment, and the helper swallows its own errors so cancellation is always
  best-effort.
- **Captured money always wins.** A capture landing after revoke or expiry is still recorded as
  paid and flagged `manual_review` with a staff alert — never discarded, and never shown to the
  payer as "expired"/"revoked". This invariant is enforced twice: in
  `settle_payment_link_attempt` (`late_capture`) and in the read path, where an in-flight attempt
  outranks expiry/revocation and a terminal "no money" answer re-reads MAIB before being
  returned. A MAIB lookup failure holds the answer at `pending` rather than latching a terminal
  state. **This was the review's critical find** — the first implementation ranked link expiry
  above the in-flight attempt, so one transient lookup failure near expiry could tell a payer who
  had already paid that the link expired, permanently, because the page treats that as terminal
  and stops polling.
- **Settlement is one RPC**, `settle_payment_link_attempt`, locking link-then-attempt (the same
  order in every RPC, so deadlock is impossible). It asserts the attempt belongs to the link,
  verifies amount **and** currency against the attempt snapshot, and is status-monotonic. Its
  outcomes are `settled` / `already` / `duplicate_capture` / `late_capture` / `amount_mismatch`;
  a second, different capture is recorded and flagged rather than overwriting the first.
- **`revoked_at` survives a late capture.** The constraint is one-directional
  (`status <> 'revoked' or revoked_at is not null`), because the earlier bi-directional form
  forced the `late_capture` branch to null the column — erasing, on precisely the row that most
  needs an audit trail, the proof that staff had revoked the link before the money arrived.
- **Refunds are recorded, not executed (v1).** Diana refunds in the maibmerchants portal; the CRM
  offers *Marchează ca restituit* (amount + note), which moves no money. This is **required** by
  the Finance decision below, not a nicety: without it the first portal refund would leave the
  Online total permanently overstated with no way to tell retained income from returned money.
- **Finance folds link income into Online (owner's decision, made with the consequence stated).**
  Net per link (`paid_amount − refunded_amount`) is added to `onlineTotal` and `commercialTotal`
  in **`Încasări` mode only** — links have no nights, so they are absent from
  `Nopți în perioadă` — following the existing `changeRows` precedent for paid "add guests"
  differences exactly. Deliberately **not** touched: `occupiedNights`, `roomTypeTotals`, and
  `paidBookings`. **`Valoare medie rezervare` keeps a reservation-only numerator**; dividing the
  link-inflated `commercialTotal` by the unchanged booking count would have silently inflated the
  average. An Online sub-line ("din care N MDL din linkuri") and a separate
  "Plăți din linkuri" block keep the merged figure explainable; link payments are kept out of
  "Rezervări create în ziua selectată", which counts reservation `created_at`, not income.
  Day boundaries reuse the existing `isPaidAtInRange` so links and reservations bin identically —
  including its pre-existing UTC-midnight basis, which is deliberately NOT corrected here (see
  the bugs log) because changing it would move every historical Finance figure.
- **The link id is a plain UUID in a normal query parameter**, not an HMAC-signed token and not a
  URL fragment. 122 unguessable bits already match the `maib-mia-status` precedent (keyed by an
  unguessable server-minted UUID); an HMAC would add a secret, a rotation hazard that would
  silently kill every outstanding never-expiring link, and no protection against the real threat
  (a forwarded or screenshotted link is a bearer capability either way). A fragment would keep
  the id out of the static host's access logs, but fragment survival through messaging-app
  linkification is unverified and **B-17 proves MAIB does not preserve our parameters on the card
  return** — it appends its own `checkoutId`/`checkoutStatus`/`orderId`. Since the worst outcome
  of a leaked id is that someone pays us money, functionality beat log hygiene. The card return
  recovers identity from `?p=` → matching `sessionStorage` → MAIB's `orderId` (which *is* our
  attempt id).
- **Security / access.** Both tables have RLS with a **`diana`-only SELECT** policy and **no**
  insert/update/delete policy at all — every write goes through the service-role Edge Functions.
  All four RPCs are `security invoker` with `set search_path = ''`, fully-qualified names,
  `revoke execute from public` and a `service_role` grant. `payment-link-admin` is
  `requireStaffRole(['diana'])` and, per ADR-103, carries no IP rate limit; `payment-link-public`
  is rate-limited per IP and per link, tighter on `start` than on `status`. Angela cannot see the
  tab and is refused server-side. The public status response exposes only the link's own amount,
  currency, rail, label, expiry and a coarse status — no staff fields, no provider payloads.
- **Guest page.** `plata.html` + `js/plata.js` + `css/payment-link.css`, RO/RU/EN, `noindex`, no
  analytics, no third-party scripts, terms/privacy acceptance line and the payment-brand marks
  (MAIB integration requirement) — an inline acceptance line rather than `checkout.html`'s
  required checkbox, because this page collects no personal data. MIA is **never** navigated by
  script (an async-fired deeplink is blocked on iOS); it renders the QR plus a user-tappable
  anchor, as `plata-mia.html` already does. Card uses `location.assign` with a visible fallback.
- **How it was built.** Planned by two independent agents from a deliberately unbiased brief,
  merged, then stress-tested by both before any code. Implemented in parallel slices against a
  written contract, then **cross-verified — each agent auditing the code the other wrote**. That
  round produced the critical status-precedence find above, a MIA reconcile reading
  `payment.raw.currency` instead of the normalised `payment.currency` (which would have flagged
  valid payments as `amount_mismatch` and refused to settle them), and overlapping browser poll
  chains that could overwrite a "paid" screen with "expired". Two lead-raised concerns were
  **disproved** by verification rather than "fixed": `gen_random_uuid` resolves from `pg_catalog`
  so the migration's absent `search_path` is harmless (checked against the live database), and
  `cancelMaibCheckout` already swallows its own errors.
- **Deliberately not built:** executing refunds, reservation binding, reusable/open-amount/
  partial links, a payer-chosen rail on one link, SMS/email delivery of the link, PDF invoices,
  bulk generation, and an expiry cron — expiry is derived from the timestamp, so there is no
  `expired` row state to drift.
- **QA gate before commit (2026-08-27).** A final two-lens QA — one reviewer on money
  correctness, one on regression/docs, plus the lead's own arithmetic harness over
  `summarizeFinanceRows` — produced seven findings, all fixed before commit. Three mattered:
  (1) **a payment-link table lookup could block a real booking.** Both live MAIB callbacks now
  resolve a payment-link attempt before the reservation path, and the lookup threw on any
  PostgREST error — so a callback deployed ahead of the migration, or a stale schema cache, would
  have thrown before reservation settlement and stranded a paid guest for the expiry cron.
  `findPaymentLinkAttemptForCallbackFailOpen` now swallows lookup failures and falls through to
  the untouched reservation routing: the link path is additive and must fail open.
  (2) **a superseded card attempt that captured was never re-read.** The recheck only fired when
  the LINK was revoked/expired, so an attempt superseded on a still-active link (whose
  best-effort MAIB cancel had failed) could take money that the poll never reconciled.
  `shouldReconcilePaymentLinkAttempt` is now status-agnostic — any attempt holding a `pay_id`
  that is not authoritatively resolved is re-read, bounded to seven days past the checkout
  deadline so a dead attempt is not queried forever.
  (3) **the crash-recovery promise above was not true for card.** Reconciliation returned early
  when `pay_id` was blank, which is exactly the state a death between the MAIB call and
  `persistSession` leaves behind. A signed callback now adopts and persists its `checkoutId`
  before reconciling, making the promise real rather than aspirational.
  Also fixed: the CRM discarded the list cursor, so after 51 links an older paid link fell out of
  the only UI that can record its refund (Finance would have stayed overstated); a second refund
  could not be recorded after a partial one; MIA minted a provider session on page load rather
  than on the payer's press, contradicting the lazy-mint decision above; and two buttons stayed
  Romanian for RU/EN payers.
- **One deliberate divergence from the build contract:** the browser poll cap is 300, not the
  contract's 112. 112 × 3.5 s ends polling at ~6.5 min, before a 15-minute MIA attempt expires;
  300 covers it. The contract number was inherited from `plata-mia.js`, whose session is five
  minutes.
- **Status at commit:** built, reviewed and green — `npm test` → **412 Node + 186 Deno**,
  `deno lint` and `deno fmt --check` clean, asset token bumped to `?v=2026082701`, `dist/tophost`
  regenerated. **NOTHING IS DEPLOYED.** No migration applied, no function deployed, no TopHost
  upload, and the owner has not yet signed off on the deploy. Deploy order when he does:
  migration first (the callbacks now fail open, but the table should exist before they look for
  it), then `payment-link-admin`, `payment-link-public`, `maib-callback`, `maib-mia-callback`,
  then the TopHost upload — which will also finally land the still-pending ADR-105 frontend, so
  the `ECOVILA_REFUND_COMMISSION_BPS` decision belongs in the same session.

**DEPLOY STATUS — FULLY LIVE 2026-08-27** (supersedes the status line above). Migrations `20260826120000` + `20260827120000` applied to prod via `db query --linked` + `migration repair`, ledger aligned; all 30 Edge Functions redeployed (a full redeploy was required because `_shared/notifications.ts`, `paymentLinks.ts` and `reservationChanges.ts` all changed); TopHost upload landed and was content-verified on the live host, not just by version stamp. ADR-105's `ECOVILA_REFUND_COMMISSION_BPS=140` was activated in the same session after its three disclosure gates passed, so the 1.4% withholding is live. Later frontend-only work (B-37, ADR-108/109/110) shipped under `?v=2026082704`, also verified live. **Not yet exercised with real money:** no payment link has been paid and no cross-type move has been billed in production.

---

### ADR-107 — Move one reservation row to another accommodation type; optionally bill the difference through ADR-106

- **Date:** 2026-08-27.
- **Owner decisions / shipped shape:** Diana can move a booking row to another free
  accommodation. A calendar **drag** opens the move flow only when the card represents
  exactly one villa; a contiguous multi-villa card still has one primary drag payload,
  so it stays blocked as ambiguous. Multi-villa bookings are nonetheless fully
  supported through the reservation dialog's new **Mută cazarea** picker, where Diana
  chooses both the exact villa that moves and the free destination for the whole stay.
  Same-type picker moves are allowed without billing; a cross-type move opens the same
  confirmation/billing dialog. Cross-type drops onto occupied rooms remain refused.
  Second owner decision: the move may carry an **optional, hand-typed** integer-MDL
  difference (1..1,000,000) collected through a single-use ADR-106 MIA or card link;
  empty means move without a bill, and no standalone "bill without moving" shortcut was
  added. Third owner decision: **Anunță clientul prin SMS** is a per-move checkbox and
  defaults **off**. The post-commit localized SMS is best-effort and never rolls a room
  move back.
- **Why this was cheap enough to be one operation:** ADR-106 creates only a database
  link row when staff issues a link; the short-lived MAIB provider session is minted
  **lazily**, after the payer presses "Plătește." Therefore
  `move_reservation_accommodation` can move the reservation and insert the optional
  `payment_links` bill in **one PostgreSQL transaction**, with no network call or
  provider session held across a lock. Settlement remains the already-audited
  `settle_payment_link_attempt`; ADR-107 does not fork or edit that money state machine.
- **Binding schema (actual migration wins over the earlier plan wording):**
  `payment_links.purpose` defaults to `standalone` and allows
  `standalone|accommodation_difference`. Standalone rows require all binding fields
  null. A difference row requires `reservation_id` and `room_type`; its
  `booking_group_id` snapshot is stored when present but deliberately remains nullable
  so historical/legacy ungrouped reservations are not rejected. The reservation FK is
  `ON DELETE RESTRICT`; rooms are soft-cancelled, and nulling the FK would risk turning
  booking income into a standalone-looking row. A partial unique index permits at most
  one active difference per reservation; reservation/group partial indexes support the
  CRM reads. `room_type` is the destination snapshot, so a later room edit/move cannot
  rewrite Finance history. Angela gains SELECT only for
  `purpose = 'accommodation_difference'`: she can write Daily `total_price`, so hiding
  these rows would let her recompute against a false base. She still cannot see
  standalone links or attempts.
- **The transaction's assertion order is deliberate:** (1) validate UUID/scalar,
  amount/rail/expiry/label shape before taking locks; (2) lock the reservation row and
  derive group/source state; (3) assert it is still live in the **expected source room**
  supplied by the browser — otherwise a stale tab could move a row that another Diana
  already moved or cancelled; (4) if a bill was requested, require
  `payment_status = 'paid'`, because an unpaid booking has no settled base above which a
  difference can honestly ride; (5) lock the target `rooms` row and derive its number,
  type and active flag server-side, because Diana can edit `rooms.type`/`is_active`
  while another tab is moving; (6) refuse a pending `reservation_changes` add-guests
  row, whose later settlement would apply an old party snapshot to the now-changed
  accommodation group; if issuing a replacement bill, lock the previous active link row
  and assert that no attempt on it is currently `creating` or `pending` (or captured in
  flight), refusing reissue while an attempt is live; then revoke any older active bound
  link for this reservation; (7) vacate `room_id`, assign the locked target, and insert
  the optional link using the server-derived binding; (8) return the authoritative target
  number/type and link id. The vacate/assign ordering leaves the exclusion constraint to
  detect only another booking; `23P01` becomes Romanian HTTP 409 "tocmai a fost ocupată,"
  while stale/dead `P0002` becomes 409 "nu mai este activă." Every failure rolls back both
  inventory and bill.
- **Replacement billing attempt locking:** ADR-106 deliberately converts late captures
  on `revoked` links into `paid`. Therefore, if staff moves an accommodation and revokes
  the previous link to reissue a replacement while a provider attempt on the old link is
  `creating` or `pending`, the guest could pay the old link and also pay the new active
  link — paying twice. The unique partial index did not prevent this because only one
  link was in `active` status at any given time. `move_reservation_accommodation` now
  explicitly locks the prior link (`FOR UPDATE`) and refuses replacement billing while
  any attempt is live.
- **Dialog safety:** the summary names what moves and what stays, source/destination
  type, dates, guest, the whole booking group's effective total and breakdown, any open
  unpaid difference, and a capacity warning that warns without blocking. If the
  difference-link fetch failed, the dialog indicates an unverified effective total
  (`Preț efectiv neverificat`) rather than printing an authoritative figure as fact. The
  label is prefilled from `roomLabel` (`Căsuța #3` / `Camera #18`), never the guest's
  name. The downgrade path disables billing and points staff to **Anulare parțială** for
  money going back; same-type and unpaid rows likewise cannot emit a difference. Buttons
  say `Anulează`, `Mută fără diferență`, and `Mută și emite link (X MDL)`. The
  returned copy URL is built server-side from `ECOVILA_SITE_URL`, not from the browser
  origin.
- **`reservations.total_price` is never mutated. Five independent source-verified
  reasons:** (1) Finance already folds the bound link, so adding the same difference to
  the reservation would double-count it; (2) `Încasări` bins the reservation total by
  the booking's **original `paid_at`**, reporting August difference money in May; (3) an
  online difference on a cash/office booking would be misclassified as cash/office
  income; (4) `saveDailyGuestEdit` is the repo's only post-creation `total_price` writer
  and overwrites the total on a Daily edit, silently erasing an embedded difference;
  (5) guest email totals (`aggregateTotalPrice`) and the `Purchase` tracking value are
  built from it, so mutation would rewrite the original booking receipt/conversion.
  Instead, as with ADR-057 paid add-guests differences, staff sees an **effective
  total**: sum of live booking rows' base `total_price` plus net settled bound links
  (`paid_amount - refunded_amount`). The dialog and calendar/Daily figures show the
  breakdown; an active unpaid link is a separate `Diferență neachitată`, never money
  inside the total. Guest self-service continues to show the base transaction plus its
  separate link receipt.
- **Database trigger enforces "no repricing while a difference exists":** A database
  trigger, `prevent_repricing_with_accommodation_difference` (BEFORE UPDATE OF
  `total_price` ON `public.reservations` FOR EACH ROW WHEN `new.total_price IS DISTINCT
  FROM old.total_price`), rejects any `UPDATE` that changes `reservations.total_price`
  while that reservation carries an `accommodation_difference` link. The client-side
  refusal in Situația zilnică was not concurrency-safe: a Daily tab opened BEFORE the
  link existed passed its own client-side guard and overwrote the price, after which the
  settling link double-counted. The client-side guard is now only the friendly UX message
  and the database trigger is the true, authoritative enforcement point.
- **Finance:** in `Încasări`, an `accommodation_difference` link follows
  `changeRows`, not ADR-106 standalone links: its net amount enters
  `commercialTotal`, `onlineTotal`, the destination `roomTypeTotals`, the
  reservation-average numerator, and booking-group dedupe by its own `paid_at`; it has
  zero nights and appears as a difference card in the one-day detail. It is excluded
  from `linksTotal`, the "din care ... din linkuri" sub-line, and the **Plăți din
  linkuri** block, all of which remain standalone-only. It is deliberately absent from
  **Nopți în perioadă**, exactly as paid add-guests `changeRows` are: there is no safe
  rule for distributing an independently dated difference across historical nights.
  Recorded bound-link refunds are fetched strictly by cancelled `reservation_id` (not by
  booking group), so legacy reservations with no `booking_group_id` whose only refund
  truth is their bound link no longer disappear from the Finance cancellation list, and a
  surviving sibling's difference is never borrowed through `booking_group_id`.
- **Situația zilnică:** `calculateDailySupplement` now subtracts the effective total,
  so reception is not told to collect an accommodation difference a second time.
  `Achitat` shows base + net paid difference and open money stays separate. More
  importantly, Daily **refuses to save any repricing** for a booking that carries an
  accommodation-difference link, and also refuses when the link read failed. Trying to
  reverse a ledger amount into a rewritten base was rejected: an unpaid link could be
  baked into base then counted again on settlement, subtracting paid differences can
  produce a negative value that the current split helper silently clamps to zero, and
  the group save is sequential/non-atomic. Turning Daily repricing into a proper
  collection/ledger transaction is a separate accounting redesign, explicitly out of
  ADR-107. The audit also exposed older B-34/B-35, documented but not fixed here.
- **Mixed-type groups & optimistic add-guests check:** moving one row can make a group
  heterogeneous. The existing add-guests quote priced/capacity-checked every unit as the
  first row's type, so `quoteBookingChange` now rejects more than one live room type with
  localized 409 copy directing the guest to reception. That guard runs before pricing
  reads. Furthermore, `insertChangeRow` in `_shared/reservationChanges.ts` re-reads the
  group's current room types immediately before inserting a pending change row and refuses
  (409) if the accommodation was moved since the quote. This check is **optimistic**: it
  narrows but does not fully close the quote-to-insert window without a shared advisory
  lock, and the move RPC's own pending-change check covers the opposite ordering once the
  insert wins. This rollout therefore redeploys `reservation-change-create`.
- **Cancellation and the owner's refund decision:** the owner chose **flag it, refund
  by hand**, not automatic portal execution. A reservation trigger revokes every
  **active/open** bound link inside the same transaction that changes the row to
  `cancelled`. The trigger performs no provider network call; ADR-106's settlement
  defenses remain the backstop if a capture races that database revocation. The audit
  traced all six repo paths: CRM direct update;
  `cancel_reservation_by_token`; `cancel_reservation_rows` (partial/full); the
  `reservation-partial-cancel` Edge Function that invokes that RPC; cash expiry in
  `expire-cash-reservations`; and temporary-hold expiry/release. All update
  `payment_status` to `cancelled`, so the trigger fires per row. Paid outstanding money
  is shown **before** both destructive CRM flows (`Șterge rezervarea` and ADR-104
  partial cancellation, scoped to the selected reservation ids), in honest RO/RU/EN
  guest cancellation SMS/email, and in staff alerts naming link/balance; failed reads
  use pessimistic copy plus an alert rather than pretending zero. Money comes strictly
  from `paid_amount`: a `status='paid'` link with a missing or invalid `paid_amount`
  (legal under ADR-106 CHECK constraints) is treated as UNVERIFIED and routed through
  pessimistic copy plus staff alert, never falling back to requested `amount`. Finance
  keeps a cancellation visible until the portal refund is recorded. Crucially,
  `prepare_full_refund_intent` still sees only the original `maib_payments` and paid
  `reservation_changes` by design: it neither increases nor claims to return payment
  link money.
- **Two pre-existing ADR-106 defects fixed here:**
  `mark_payment_link_refunded` was not monotonic. A stale CRM tab could submit a lower
  cumulative refund after a newer one and make the removed amount reappear as net
  Finance income. The RPC now locks the paid row and permits only an equal (note
  correction) or greater amount, never a decrease. Also, ADR-106's CRM already
  subscribed to `payment_links`, but the table had never been added to the
  `supabase_realtime` publication, so the subscription could not fire. The migration
  adds it idempotently; dashboard and Finance subscriptions now receive the events too.
- **How it was planned, reviewed, and finalized:** two agents produced independent
  plans; both were subjected to two adversarial passes each (**four before any code**).
  Implementation then ran in slices, with each agent auditing the other's slice. A final
  two-lens QA round surfaced six additional edge cases that were fixed and covered: (1)
  a `prevent_repricing_with_accommodation_difference` DB trigger enforcing the repricing
  ban server-side against concurrent Daily edits; (2) move RPC locking of prior active
  links to prevent double billing when a provider attempt is live; (3) optimistic
  room-type re-reading before inserting pending add-guests changes; (4) strict
  `paid_amount` verification (never falling back to requested `amount`); (5) fetching
  cancellation bound-link refunds strictly by `reservation_id` rather than booking group;
  and (6) move dialog rendering unverified totals when difference reads fail.
- **Status / deploy order:** built, reviewed and green — `npm test` → **426 Node +
  202 Deno**, `deno lint` and `deno fmt --check` clean, asset token
  `?v=2026082702`, `dist/tophost/` regenerated. **NOTHING IS DEPLOYED OR COMMITTED.**
  ADR-106 migration `20260826120000_payment_links.sql` is still undeployed and is a
  hard prerequisite. Roll out: (1) `20260826120000`; (2)
  `20260827120000_payment_link_reservation_binding.sql`; (3)
  `payment-link-admin`, `payment-link-public`, `maib-callback`, `maib-mia-callback`,
  `reservation-accommodation-move`, `reservation-change-create`,
  `reservation-cancel`; (4) TopHost upload of the `?v=2026082702` bundle, which also
  finally lands the pending ADR-105 frontend. **Do not set
  `ECOVILA_REFUND_COMMISSION_BPS`.**

**DEPLOY STATUS — FULLY LIVE 2026-08-27** (supersedes the status line above). Migrations `20260826120000` + `20260827120000` applied to prod via `db query --linked` + `migration repair`, ledger aligned; all 30 Edge Functions redeployed (a full redeploy was required because `_shared/notifications.ts`, `paymentLinks.ts` and `reservationChanges.ts` all changed); TopHost upload landed and was content-verified on the live host, not just by version stamp. ADR-105's `ECOVILA_REFUND_COMMISSION_BPS=140` was activated in the same session after its three disclosure gates passed, so the 1.4% withholding is live. Later frontend-only work (B-37, ADR-108/109/110) shipped under `?v=2026082704`, also verified live. **Not yet exercised with real money:** no payment link has been paid and no cross-type move has been billed in production.

---

### ADR-107 follow-up — the fail-closed state was unreadable on screen (B-37)

- **Date:** 2026-08-27, straight after the prod deploy.
- **Reported:** every card on the live CRM calendar carried a `Total neverificat` badge.
- **Root cause, measured against prod:** `fetchReservationDifferenceLinks` put every reservation
  id of the visible window into one PostgREST `in.(...)` filter, which travels in the URL. 600 ids
  (~22KB) answered 200; **900 ids (~33KB) answered 400**. On a busy calendar the read threw, so the
  ADR-107 fail-closed display was correct to fire — the defect was the query, not the guard. Both
  bound-link reads now chunk ids at 200 per request and merge (regression test: 950 ids must split,
  cover everything, and keep each batch bounded).
- **The design correction that matters more:** expressing "unverified" as a badge on every calendar
  card, a label on every daily card, and a relabelled total in two dialogs was noise, and noise on
  a money screen is its own hazard — staff stop reading warnings that are always present. Display
  now shows the booking price plainly. The guarantee was NOT weakened; it stays where it changes an
  outcome: the daily repricing save is refused outright while the read is unreliable, the cancel and
  partial-cancel preflights still name the amount, and the move dialog still states in words that
  differences could not be verified before staff type a bill against the figure.
- **Rule of thumb this leaves behind:** fail closed on the WRITE, stay quiet on the READ. A guard
  that decorates every row teaches people to ignore it.
- **Surface.** `js/supabase.js` (both chunked reads), `admin/js/crm-dashboard.js` (card badge
  removed, dialog + move-summary totals plain), `admin/js/crm-daily.js` (card shows the price),
  `tests/admin-crm.test.mjs` (chunking guard + the three display tests re-pointed at the new
  intent). Token `?v=2026082703`, `dist/tophost` regenerated. `npm test` → 427 Node + 202 Deno.
  Backend untouched — this is a frontend-only fix and needs a TopHost re-upload.

---

### ADR-110 — A MIA payment link must not be branded as a card payment

- **Date:** 2026-08-27. Owner spotted it on the live payer page.
- **The bug:** `plata.html`'s pre-payment screen (`[data-pay-link-pay]`) is shown for BOTH rails —
  for card it is the whole flow, for MIA it is the screen the payer presses before the QR is minted.
  It carried the maib + Mastercard + Visa marks and a `Plătește cu cardul` button regardless of rail.
  A MIA link is an instant bank transfer, so both told the payer the wrong thing about what was
  about to happen, and it contradicted the MIA QR screen directly below it.
- **Fix:** the pay screen now carries two brand blocks and shows the one matching the rail — for MIA
  the same `MIA + maib` pair the QR screen already uses. The button follows too, reusing the existing
  `payLink.miaButton` string ("Click aici pentru a plăti"), which already exists in all three
  languages — no new copy was written.
- **Why the i18n key is swapped, not just the text:** the button carries `data-i18n`, so a later
  language switch would have restored the card wording on a MIA link. `renderRailIdentity` sets the
  key and the text together.
- **Also fixed in passing:** the failed-start path restored the button label only for the card rail
  (`if (effectiveRail === 'card')`), so a failed MIA start left the button on whatever it last said.
  It now restores whichever rail the link is.
- **Verified** by rendering the real pay section for both rails: a card link shows maib/Mastercard/
  Visa with `Plătește cu cardul`, a MIA link shows MIA + maib with `Click aici pentru a plăti`.
  `npm test` → 430 Node + 202 Deno. Frontend-only; token `?v=2026082704`.

---

### ADR-109 — Calendar loading overlay that does not strobe

- **Date:** 2026-08-27. Owner: the calendar takes a moment to load and said nothing while it did.
- **The constraint that shaped it:** the dashboard reloads on every realtime event and after every
  staff action, and most reloads are quick. A naive spinner would flash many times an hour and read
  as breakage. So the overlay is **armed on a 250 ms delay** and only paints when a load actually
  drags. The exception is the first paint — there are no rooms rendered yet, so waiting would just
  show an empty grid; that one appears immediately.
- **Overlap:** reloads can finish out of order (the pre-existing `loadGeneration` guard exists for
  exactly that). Only the newest load clears the overlay, so an older slower reload finishing second
  cannot dismiss a spinner a newer one is still waiting on.
- **A wrapper was required.** `.crm-calendar` is itself the scroll container, so an absolutely
  positioned child of it rides along with the scrolled grid instead of staying centred. The new
  `.crm-calendar-viewport` exists only to anchor the overlay.
- **It never blocks.** `pointer-events: none` — a background reload must not swallow a click or stop
  staff scrolling the grid already on screen. `aria-busy` is toggled on the calendar instead of
  adding visible text. Reduced-motion keeps the spinner turning slowly rather than freezing it, since
  a stopped spinner reads as a hung screen.
- **Verified** by rendering the real calendar markup against the real stylesheet and measuring:
  the overlay's box matches the calendar's exactly, `pointer-events` computes to `none`, and the
  spinner animates. `npm test` → 428 Node + 202 Deno. Token `?v=2026082704`; frontend-only.

---

### ADR-108 — Reservation dialog: regrouped, nothing added

- **Date:** 2026-08-27. Owner asked for better UX on the `data-reservation-dialog` popup with two
  hard constraints: **no new text and no new buttons**. Planned with Gemini reviewing the dialog
  independently; both passes reached the same four findings.
- **Deleted:** `Prețul nu se recalculează automat la mutare — ajustează-l din Situația zilnică dacă
  e nevoie.` (owner's call — the move flow now has its own dialog, so the hint had outlived itself).
- **Payment status and money move into a header row.** They previously sat *below* a three-row
  notes textarea, so the two facts staff check first were the last ones they reached. Identity left,
  `data-edit-total` right at 1.18rem; the `data-edit-total-breakdown` line stays rendered but recedes
  to 0.76rem muted. It is deliberately NOT hidden when it repeats the total: the same node carries
  the real calculation once a difference is paid, and suppressing it would mean touching money
  rendering that had just cleared a QA gate.
- **Field order follows a phone call** — Nume/Telefon, then Check-in/Check-out, then Adulți/Copii,
  then Note. Name and phone were full-width rows in a ≥560px panel; pairing them removes roughly
  three rows of height.
- **The two rare operations share one divider** in `.crm-dialog__ops`, side by side while collapsed.
  Whichever is opened spans the full width via `:has()`, with an `@supports not selector(:has(*))`
  fallback that simply stacks them — the first use of `:has()` in this codebase. Move comes first so
  the destructive operation sits next to the danger zone.
- **`data-refund-full-override` was an orphan and visually broken.** It sat between "Mută cazarea"
  and the delete zone, wrapped in `.crm-field` — a grid with `input { width: 100% }`, which rendered
  the checkbox as a block *above* its own label. It now uses the existing `.crm-check` row (flex,
  aligned) and sits with the cancellation controls it actually modifies. Still exactly one instance:
  both destructive paths read it, and a contract test asserts the count.
- **The danger zone reads as one** — tinted panel with its own border instead of just being last in
  the column.
- **Not changed:** every `data-*` hook, every button, every behaviour, and all JS. The redesign is
  markup grouping plus CSS.
- **Verified** by rendering the real dialog markup against the real `css/crm.css` and measuring the
  result in a browser: an opened section reports the same width as its container (522px = 522px), and
  the override row computes `display: flex` with input and label on one line. `npm test` → 427 Node +
  202 Deno. Token `?v=2026082704`, `dist/tophost` regenerated. Frontend-only.

---

### ADR-111 — Guest dossier: notes about a person, flag markers, returning-guest alert

- **Date:** 2026-08-31. Owner asked for notes attached to customers (including past ones), an email
  when a noted customer books again, a colour + exclamation marker on the calendar, and the same
  signal on both halves of Situația zilnică. Planned with Codex and Gemini proposing independently,
  then both attacking the merged plan; several of their findings changed the design materially.
- **Identity is the contact pair, not one field.** A note carries `guest_phone` and/or
  `guest_email`, and a reservation is flagged when EITHER matches — the owner's own requirement:
  "if a problematic guest books with someone else's phone but still uses their email, we get
  flagged". Phone is canonical on every path (`normalizeInternationalPhone`, and the byte-identical
  `normalizeStaffPhone`); email is optional (ADR-065) so it cannot be the sole key. The office
  contacts `+37360120220` / `office@ecovila.md` sit in `guest_flag_exclusions`: they can neither
  collect a note nor raise a flag, because walk-ins are sometimes booked under them.
- **The phone CHECK mirrors the LIVE database (`^\+[0-9]{8,15}$`), not ADR-081.** ADR-081 tightened
  the application guards without a backfill, so historical rows can hold values its stricter pattern
  rejects. Using it here would have made "leave a note on a past guest" fail with 23514 on exactly
  the guests this feature exists for.
- **Notes are an append-only log, not one editable textarea.** Two staff writing into a shared field
  would clobber each other; an INSERT cannot. The body is immutable — a correction is an archive
  plus a new note — and there is no DELETE grant for any role, so "never hard delete" is structural
  rather than a convention. A BEFORE INSERT trigger FORCES `created_by`/`created_by_role` from
  `auth.uid()`/`ecovila_app_role()`, so Angela cannot post a note as Diana; a BEFORE UPDATE column
  guard (the ADR-056 pattern) allows only `archived_at`/`archived_by`, and forces those too.
- **`ON DELETE SET NULL` had to be carved out of both.** `source_reservation_id`, `created_by` and
  `archived_by` are all nullable FKs. A both-or-neither archive pair check would have aborted the
  deletion of any staff user who had archived a note, and a blanket immutability guard would have
  aborted the deletion of any reservation a note pointed at. The pair check is now one-directional,
  and the guard exempts an FK-null only when it is the ONLY column that moved — a referential action
  changes exactly one, so a client UPDATE cannot launder a wipe through the exemption.
- **Three severities, one switch.** `info` shows in the popup only; `attention` and `vip` mark the
  calendar and trigger the email. A separate `alert_on_return` boolean was rejected as two controls
  for one decision. The default is `info`, deliberately: defaulting to `attention` would turn every
  note typed without a thought into a red marker and a future email.
- **The alert is a cron sweeper, not a hook in `create-reservation`.** That choice fixed three
  problems at once. `create-reservation` is the synchronous checkout path and its writes are several
  separate commits, so awaiting Resend there can strand a booking that already exists behind a
  failed HTTP response. Staff bookings are a direct table insert (`js/supabase.js` ←
  `crm-sidebar.js`) and would have been missed entirely. And a one-shot caller can never retry,
  while a per-minute cron re-entering `dispatchScheduledNotificationOnce` does. `create-reservation`
  is untouched by this ADR.
- **Delivery is at-least-once and the ADR says so.** The provider send happens before the event is
  marked sent, exactly like every other notification here. No exactly-once claim is made anywhere.
- **Three guards that each close a specific hole:** (1) with no recipient configured the sweeper
  returns without reserving anything — `providers.ts` resolves an empty recipient as a successful
  `{skipped:true}`, which would have marked the event `sent` and consumed the dedup slot forever;
  (2) the 6-hour per-contact cooldown counts only `delivery_status = 'sent'` rows, so a provider
  hiccup cannot mute a guest for six hours by masquerading as a delivered alert; (3) dedup is keyed
  on `resolveStableGroupOwnerIds`, so a partial cancellation (ADR-104) inside the 24h window cannot
  promote a new owner and re-send.
- **The email carries no money for previous stays.** `reservations.total_price` excludes ADR-057
  add-guests and ADR-106/107 difference links, so any historical figure would be wrong; the owner
  asked for dates and party size, not totals. Previous stays are grouped by `booking_group_id` — a
  row-level `limit(3)` would have returned three villas of one booking as three stays. Notes are
  ordered by severity before recency, so five recent `info` notes cannot push the attention note
  that actually raised the alert out of the five shown, and the subject names both the severity and
  the guest so the inbox line is useful on its own.
- **The colour channel was already full, so the flag uses a different one.** Card backgrounds
  already mean pending / paid-cash / paid-card / cancelled / hold plus five group accents that
  override the status fill, and Situația zilnică's `border-left-color` already means
  check-in / check-out / complete. The flag is therefore a composed `box-shadow` (the existing
  elevation PLUS a 2px inset ring) and an 18px badge ringed in `--crm-panel` so it reads on all ten
  fills. `--crm-flag-vip` is ink, not green: a green badge on the green `--crm-paid-card` fill reads
  as a payment tick. Attention beats VIP for the ring, both badges render when both exist, and the
  tooltip shows the newest note OF THE REPORTED SEVERITY — never the newest overall, or a fresh
  compliment under a red badge would make staff dismiss a real warning.
- **Angela can add notes but not edit or archive them** (owner's call). Her read-only lock in the
  dialog had to be narrowed: `qsa('input, textarea', dialog)` would have disabled her own composer.
  The scoped selector lists the reservation fields explicitly; the partial-cancel and move sections
  are already `hidden` for her, and the refund override has its own disable.
- **Verified** by rendering the real card and dialog markup against the real `css/crm.css` in a
  browser and measuring: a flagged card computes
  `rgba(39,48,39,.1) 0 8px 14px, rgb(168,50,50) 0 0 0 2px inset` (elevation preserved), the 18×18
  badge sits fully inside the 126px card with the price clear of it, two badges sit 3px apart
  without overflowing, the dossier list caps at 180px and scrolls, and neither the dossier nor the
  640px panel overflows horizontally. `npm test` → 440 Node + 214 Deno. Token `?v=2026083101`,
  `dist/tophost` regenerated.
- **Preflight against production (2026-08-31), before anything was applied:** 2,796 reservations,
  **0** phones failing `^\+[0-9]{8,15}$` and **0** mixed-case emails, so the new CHECK is safe on
  historical data. The `notification_events` constraint check found something worse than the
  expected drift — see B-39: `review_request` is absent from the LIVE constraint too, `0` such rows
  exist, and ADR-082's review email has therefore never sent since 2026-06-23 (552 eligible booking
  groups missed). This migration's allowlist repairs it. Owner's call: let review requests resume
  from the next evening's checkouts, and work out a catch-up proposal for the 552 separately rather
  than mailing them.

**DEPLOY STATUS — BACKEND FULLY LIVE 2026-08-31.** Migrations `20260831120000`, `20260831123000`
and the follow-up `20260831130000` applied via `db query --linked` + `migration repair`; history
aligned. All 31 Edge Functions redeployed (`_shared/notifications.ts` changed), `send-guest-flag-alerts`
live at v1, cron `ecovila-guest-flag-alerts` active on `* * * * *` and confirmed firing. Verified in
production: the constraint now carries all ten event types (B-39 repaired), `guest_flag_markers` is
`security_invoker=true`, RLS is on, both exclusions are seeded, and both triggers exist. Trigger
behaviour probed inside a self-rolling-back block — a note posted as `created_by_role='angela'` came
back as the real actor, and updates to `body` and `guest_phone` both raised 42501; nothing persisted
(`guest_notes` is empty). The endpoint answers `{"scanned":0,...}` with the shared secret and 401
without it. `ECOVILA_GUEST_FLAG_EMAIL` is deliberately unset — alerts fall back to the configured
`ECOVILA_ALERT_EMAIL`, per the owner.

**A gap the post-deploy probe caught:** granting service_role only `select, insert, update` did NOT
remove the `DELETE` that Supabase's default privileges on new `public` tables had already conferred,
so the documented "no role the application uses can hard-delete a note" was false until
`20260831130000` revoked it explicitly. Only `postgres` holds DELETE now — a genuine erasure request
should need a privileged connection, not an application path.

**REMAINING: the owner's manual TopHost upload of `?v=2026083101`.** Until then the CRM keeps
serving the previous bundle: the tables and the cron exist, but no marker, dossier or note-writing UI
is on screen, so nothing can become flagged and the sweeper stays a no-op.

### B-39 catch-up — a one-off backfill for the guests the outage missed

- **Date:** 2026-08-31. Owner's decisions: last 30 days only, one email per person, spread over
  ~4 days, exclude anyone who filed a complaint, and one live test email first.
- **Scope, measured twice.** 552 bookings were missed overall, but they collapse to 303 people;
  within 30 days it is 225 booking groups → **146 people → 144 after excluding complainers**. A
  per-booking send would have asked repeat guests three or four times in one week.
- **Why 30 days and not all of it.** Review conversion falls off sharply with delay and a request
  about a stay from late June invites "why now?". The older 157 people are deliberately left alone.
- **Why paced.** ~36/day against a domain that otherwise sends a trickle of confirmations. A single
  burst of 144 to addresses that have not been mailed in weeks is the classic pattern that gets a
  domain throttled — which would then damage booking confirmations, a far worse outcome.
- **Eligibility is not restated, it is reused.** `selectBackfillRecipients` runs the live
  `selectReviewRequestGroups` first, so a guest qualifies only if the real flow would have picked
  them: actually marked checked out in situația zilnică, and no checkout note anywhere in the
  booking. Anything looser would mail people the normal flow deliberately stays quiet about.
- **The dry run earned its keep.** It reported 144 where an independent SQL count said 145 — a
  one-person gap that turned out to be a real defect, not arithmetic: complaints were excluded per
  BOOKING, so a guest who complained about one stay would still have been invited to review a
  different one. Exclusion is now per PERSON, with a regression test. Both numbers agree at 144.
- **The test send records nothing.** `mode=test` renders a real recipient's email and redirects
  delivery, so the guest it was rendered from still receives their own copy in a later run —
  otherwise the preview would silently retire them.
- **`recordNotificationEvent` runs only after a successful send,** so a provider failure leaves the
  guest eligible for the next run instead of quietly retiring them. That also makes the batches
  self-sequencing: each run takes the next N without an event.
- **Run 1 sent 2026-08-31:** 36 sent, 0 failed, 108 remaining; verified in the database, not from
  the response — 36 `review_request` rows, all `delivery_status = 'sent'`, all tagged
  `metadata.backfill = true`, delivered in 7 seconds.
- **The remaining three runs are paced by a BOUNDED cron** (`20260831140000`), at the owner's
  request so this needs no hand-running. `'0 10 1-4 9 *'` fires at 10:00 UTC (13:00 Chișinău) on
  1-4 September and then never again — an open-ended daily job would keep calling a function whose
  work is finished and would outlive anyone's memory of why it existed. Three runs clear the 108;
  the fourth is a deliberate spare, expected to return `{"sent":0}`, which is the intended end
  state rather than a fault. A failed run simply leaves the backlog for the next day, because the
  event is written only after a successful send.
- **The backfill and the live flow cannot double-send.** The backfill window includes yesterday's
  checkouts, which the normal 18:30 job also targets. Both key their dedup on the booking group's
  stable owner id, so whichever runs first makes the other skip — and the schedules do not share a
  window in any case (10:00 UTC vs 15:00-16:59 UTC).
- **This function is disposable.** `backfill-review-requests`, its cron job
  `ecovila-review-backfill`, and `20260831140000` are all to be deleted once the runs finish.

---

### B-38 — Opening a past reservation from search wiped its guest counts and notes (High) — Fixed 2026-08-31

`searchReservations` selected only summary columns, so clicking a result opened the dialog with
`adults` 0, empty child ages, empty notes and no `booking_group_id`. Pressing **Salvează
modificări** then called `rescheduleReservation` with `adults: 0`, `kidsAges: []` and `notes: ''`,
all of which the server accepts (`reservation-reschedule/index.ts` validates `adults >= 0` and
maps an empty note to `null`). A real reservation silently lost its party size, child ages and
Diana's own note. Pre-existing, and found while making search the main route to a past guest.
Fixed by selecting the full admin column set AND hydrating the whole booking group through
`fetchReservationGroupById` before the dialog opens — a wider SELECT alone is not enough, because
`openReservation` derives group membership and money from `activeState.reservations`, which never
contains out-of-window history.

---

### ADR-113 — A booking that loses its villa must say so, not fail

**Reported symptom.** "Some users cannot book. When pressing continue on the final page it doesn't
take them to the payment page. Not everyone, about 10-30%."

**Root cause, confirmed against production.** `js/booking.js` calls `loadBookingData()` exactly
once (line 1438) — no polling, no refetch on focus or visibility change — so a guest's availability
is a single snapshot taken when the booking page loaded. `js/checkout.js` never re-checked it. When
inventory moved underneath the guest, the insert hit `23P01 reservations_no_room_overlap`, which
`_shared/reservations.ts:207` rethrew as a plain `Error`; `_shared/http.ts errorResponse` maps
untyped errors to 500, and checkout rendered `checkout.errorCreate` — *"Rezervarea nu a putut fi
creată. Verifică datele și încearcă din nou."*

That copy was the real damage. It told the guest their details were wrong and to retry, when their
details were fine and retrying could never succeed. Edge logs show the consequence exactly: runs of
5-7 consecutive 500s from one device over a few minutes, then a 429 as the guest hit the rate
limiter, then silence.

**Measured, not estimated.** Counting devices rather than requests: 2026-09-03 had 5 failing
sessions against ~10 that succeeded; 2026-09-02 had 1 against ~11. Six failing sessions out of ~31
is ~19%, inside the reported band. One instance was reconstructed end to end: on 09-02 at 10:36 UTC
a staff hold took room 25 (hotel) for 13-14 Sep; at 10:49 a guest began seven consecutive 500s and
was rate-limited at 10:54. Occupancy for that night at that moment was small 8/8, large 7/7,
hotel 9/10 — the hold had taken the last room on the property, and the guest's page, loaded before
10:36, still showed it free.

**Decisions.**

- **An explicit villa pick is sacred.** The owner rejected silent substitution outright. When a
  guest ticked a specific villa and it is gone, the server never swaps them onto another unit — it
  answers 409 and names the villas of that type that are still free so the guest chooses again.
  Rows with `room_explicitly_selected = false` keep ADR-054 auto-assignment untouched. 33% of guest
  bookings (305 of 929 over 60 days) are explicit picks, and they previously had no fallback of any
  kind: they failed even when identical villas stood empty.
- **The preflight is a courtesy, never a lock.** `findRoomAvailabilityConflict` runs immediately
  before the insert, on the final room ids, after assignment and pricing. It is not transactional
  and is not claimed to be. The DB exclusion constraint remains the arbiter, and a 23P01 from the
  insert produces the identical 409 body via the same code path — the preflight only buys a better
  message in the common case.
- **`HttpError` carries a structured detail.** `errorResponse` spreads it into the body but `error`
  is written last, so a detail key can never overwrite the message the browser localizes against.
- **The checkout re-check is advisory and must fail open.** It runs after first paint and swallows
  every error: a booking must never be blocked because a convenience read timed out.
- **Returning to the booking page uses query parameters, not stored state.** `rezervari.html`
  currently never restores a previous selection, and quietly changing that would alter behaviour for
  every visitor on the highest-traffic page of the site. The parser is fail-closed — any malformed,
  duplicated, past-dated or out-of-range parameter discards the whole set and the page behaves
  exactly as it does today.
- **Failures are now visible.** `create-reservation` logs a structured line carrying the SQLSTATE and
  writes a `booking_failures` row, surfaced as a 7-day count at the top of the CRM's Probleme tab.
  It deliberately does not feed that tab's unread badge, which means "a guest is waiting for a
  reply". The table holds no guest PII by design — it is a diagnostic counter, not a shadow guest
  table.

**Two latent bugs fixed in passing, neither of which caused this outage — stated plainly so the
record is not overclaimed.**

- `fetchAvailabilityBlocks` was the only guest-facing read in `js/supabase.js` that was unpaginated
  and could outgrow the PostgREST 1000-row cap; `unwrapAllSupabaseRows` had been written for exactly
  this problem (ADR-092, B-37) and applied only to the CRM reads. Reconstructed week by week, the
  guest window has peaked at ~662 rows, so it has **never actually truncated in production** — but it
  climbs every season. The RPC gained `order by room_id, check_in` because paging without a total
  ordering can skip or repeat a row; the live definition was read with `pg_get_functiondef` before
  being recreated, and showed no drift (the B-39 lesson).
- `createReservationId` fell back to `reservation-<ts>-<rand>`, which is not a UUID, so any browser
  without `crypto.randomUUID` would have been rejected with `22P02` forever. Every failing user agent
  observed was modern (Chrome 152, iOS 26, CriOS 151/152), so this was latent, not the cause. The
  fallback now emits a real v4 UUID, and `22P02` maps to 400 rather than 500.

**What adversarial QA changed before this shipped.** Three defects were found by review and fixed
before deploy, all of them in the new code rather than the old:

- The load-time availability check was disabling the submit button, which contradicted the invariant
  this ADR states about itself. A guest whose villa was held transiently at page load was hard-locked
  with no polling and no retry. Advisory and authoritative are now separate: the load-time check only
  renders the notice, and ONLY the server's 409 sets `soldOutConfirmed` and locks the button — the
  one case where retrying genuinely cannot succeed. This also closed a race where an advisory result
  arriving mid-submit could freeze the button after an unrelated network error.
- The 23P01 backstop fabricated which villa collided. When the re-read could not see the winning row
  it blamed `rows[0]` and could offer back the unit that actually collided. The insert is atomic, so
  a failed booking now returns none of its own rooms as free.
- A 429 was recorded as `invalid_request` and rendered as "Date invalide", telling the owner a
  throttled guest had sent bad data. `rate_limited` is now its own reason, and a test fails if
  `failureReason`'s possible returns and the migration's CHECK allowlist ever drift apart — the B-39
  failure mode, guarded mechanically rather than by memory.

**One QA finding was rejected on evidence.** Review reported a critical infinite loop in the paged
availability read, reasoning that `.range()` sends a `Range` header which PostgREST ignores on POST,
so every page would return the same 1000 rows forever. The reasoning is correct in general and wrong
here: the vendored client implements `range()` with `offset`/`limit` query parameters. Measured
against production, the pager returns 1,415 rows where the old code returned exactly 1,000, with zero
duplicates and a stable total ordering across page boundaries. An explicit `.order()` was added on
the client anyway, because the inner ORDER BY of a `SECURITY DEFINER` function is not guaranteed to
survive PostgREST's LIMIT/OFFSET.

**Deploy ordering.** The migration must go first — it creates the table the functions write to and
the ordering the pager relies on. After that the order is free: functions before frontend means the
new 409 falls through to today's generic message, frontend before functions means the page never
sees a `rooms_unavailable` code and behaves as it does now. Neither half can strand the site, which
matters because the frontend upload to TopHost is a manual step.

---

### ADR-114 — Reclaim and maintain background bookkeeping tables

**Date:** 2026-09-29.

**Problem.** On the 950 MB Supabase Micro instance (about 262 MB available RAM and 347 MB swap used), the 1,770 MB database held 1,417 MB of `cron.job_run_details` (~740k rows) and a 290 MB `net._http_response` heap for ~1,050 live rows; `reservations` used only 3 MB. Long-lived pg_cron/pg_net workers left `n_ins_since_vacuum = 0` while IDs kept climbing, so autovacuum never ran on either table. pg_net's TTL DELETE re-read 1,221 MB in 309 seconds, about all data-disk reads, at 63.6–68.7 ms per read. A cold 1,000-row CRM calendar page took 3,935 ms plus 381 ms planning versus 50 ms warm; guest availability took 2.31 s first call versus about 0.15 s after.

**Decision.** The owner chose one-off TRUNCATE for timer run logs and transient HTTP replies; historic run details are lost by decision, and no bookings, payments or messages are in those tables. `supabase/ops/20260929_reclaim_bookkeeping_tables.sql` has preflights 0a–0e, bounded truncate blocks and post-checks 3a–3c/4a–4b. `supabase/migrations/20260929120000_bookkeeping_table_maintenance.sql` unschedules the finished `ecovila-review-backfill`, schedules `ecovila-prune-cron-history` at `17 3 * * *` with seven-day retention on `coalesce(end_time, start_time)`, `ecovila-vacuum-cron-history` at `27 3 * * *`, and `ecovila-vacuum-pgnet-responses` at `7 * * * *`.

**Alternatives rejected.** Relying on autovacuum leaves these worker writes invisible to its statistics. A large row-by-row cleanup would prolong I/O pressure and keep heap bloat. The claim that TopHost had no compression was refuted: Brotli and HTTP/2 are enabled.

**Surface:** the runbook and maintenance migration above. **Status:** written, NOT applied / NOT uploaded yet. **Deploy order:** with owner sign-off for each step, run preflights at 03:00–05:00 Europe/Chisinau, Block 1, check 3a, Block 2, checks 3a/3b/3c; apply the migration with `supabase db query --linked -f` and repair ledger version `20260929120000`; after first runs, complete checks 4a/4b and confirm every run succeeded. Then ADR-115, then the ADR-116 upload, then cold remeasurement.

**DEPLOY STATUS — LIVE 2026-09-30 (commit 4d5b018 on main)** (supersedes the status line above). Runbook executed 09:33–09:43 Europe/Chisinau. Preflights: 2 failed timer replies found and saved before truncating (05:40 UTC pg_net DNS timeout; 06:27 UTC HTTP 503 SUPABASE_EDGE_RUNTIME_SERVICE_DEGRADED — platform blips, the next minute's run covered both); 0 replies older than 7 h; no holds expiring within 15 min. `net._http_response` 338 MB → 144 kB; `cron.job_run_details` 1,453 MB → 144 kB (~1.8 GB reclaimed). Cron kept logging every job 'succeeded'; pg_net kept writing fresh replies. Migration 20260929120000 applied via `supabase db query --linked -f` and recorded with `supabase migration repair --status applied 20260929120000 --linked`; jobs 12 ecovila-prune-cron-history, 13 ecovila-vacuum-cron-history, 14 ecovila-vacuum-pgnet-responses active; ecovila-review-backfill removed. First scheduled `vacuum (analyze) net._http_response` ran 07:07 UTC and succeeded (~50 ms). The daily prune/vacuum of cron history first runs 03:17 / 03:27 UTC on 2026-10-01. One Block 2 attempt failed before connecting because this machine briefly lost DNS for api.supabase.com; nothing reached the database; the retry succeeded. Measured after: data disk utilisation 0.2% (was saturated), 0 reads/s, CPU iowait 0.2%; pg_net cleanup ~0.01 ms per call with 0 blocks read (was ~110 s and ~291 MB per call); guest booking availability RPC 0.13 s on first call (was 2.31 s).

---

### ADR-115 — Evaluate RLS role helpers once per statement

**Date:** 2026-09-29.

**Problem.** Thirty-two live policies call `public.ecovila_app_role()` (one also calls `auth.uid()`) per row; its `SET search_path` prevents inlining. Warm RLS roughly doubles DB time. Emulating an InitPlan changed a calendar page from 48 to 24 ms, a two-year page from 33 to 10 ms, row estimate from 26 to 2,639 (2,518 actual), and plan buffers from 2,454 to 183.

**Decision.** Wrap helper calls as `(select public.ecovila_app_role())` and `(select auth.uid())`. `supabase/migrations/20260929130000_rls_role_helper_initplan.sql` carries 29 ALTER POLICY statements generated from the live dump. The three `storage.objects` policies stay unchanged because `supabase_storage_admin` owns the table and `postgres` cannot alter them. The migration uses 2 s lock, 30 s statement and 15 s transaction timeouts, verified on Postgres 17.6 to abort the whole transaction. All 44 new expressions were EXPLAIN-parsed on production. `supabase/ops/20260929_rls_role_helper_initplan_rollback.sql` includes ledger repair; `tests/fixtures/live-rls-policies-2026-09-29.json` and `tests/rls-role-helper-initplan.test.mjs` enforce parity.

**Alternatives rejected.** Changing access rules or rewriting storage policies is unnecessary and exceeds ownership. The apparent 23× slowdown from ADR-113's availability `ORDER BY` was a pg_stat_statements time-period artefact: both forms took about 2.2 ms warm.

**Surface:** the migration, rollback runbook, fixture and test above. **Status:** written, NOT applied / NOT uploaded yet. **Deploy order:** after ADR-114, obtain owner sign-off, apply `20260929130000` at a quiet time via `supabase db query --linked -f`, repair its ledger version, verify `pg_policies` has no unwrapped helper among owned policies, and probe anon/Diana/Angela inside rolled-back blocks. ADR-116 upload follows.

**DEPLOY STATUS — LIVE 2026-09-30 at 09:54 Europe/Chisinau** (supersedes the status line above). Migration 20260929130000 applied on the first attempt (no lock timeout), recorded with `supabase migration repair --status applied 20260929130000 --linked`. Post-checks: the same 32 policies exist; no public policy calls the helper unwrapped; no command/role/clause change; the 3 storage.objects policies are unchanged. Per-role visibility probe (anon, diana, angela, unrelated authenticated role, 19 tables, rolled back) identical to the pre-migration baseline except crm_daily_statuses 2,870 → 2,885 for both staff roles, confirmed by a direct count to be live data written between the two probes. Calendar page as Diana: first run in a new session 1.9 ms planning + 25.2 ms execution (was 381 ms + 3,935 ms on 2026-09-28); warm 24.6 ms (was 50 ms); plan now a sequential scan with the role check as an InitPlan (~234 buffers instead of 2,454).

---

### ADR-116 — Lazy CRM tabs and explicit add-form availability state

**Date:** 2026-09-29.

**Problem.** Login fired about 50 HTTP requests because every CRM tab initialized together. The calendar waited for the two-year add-form scan (1,207 rows, 631 cancelled). A hidden dashboard reloaded on realtime events and read `scrollLeft = 0` from a `display:none` calendar, resetting its position.

**Decision.** `admin/js/crm-app.js` initializes tabs on first activation; the complaints badge initializes at login, and pre-auth clicks only toggle classes. The dashboard calendar loads all window rows as before, while its two-year add-form scan runs separately for active rows only (`activeOnly: true`), with its own generation and idle/loading/ready/error state. Month navigation skips that scan. Hidden realtime marks the dashboard stale for a visible return; finance, payment links and towels also skip hidden realtime reads and refresh on entry. The add form never treats an unloaded/default-empty snapshot as free: the grid waits, quote is zero, submit refuses, and retry is explicit; successful/conflicting submits await a fresh snapshot. `js/supabase.js` adds `fetchAdminReservations` `activeOnly`; `tests/admin-crm-lazy.test.mjs` covers the lifecycle. Asset token is `?v=2026092901`; `dist/tophost` was regenerated.

**Alternatives rejected.** Initializing all modules at login keeps the request burst. Falling back to calendar rows for add-form availability would make a partial snapshot look authoritative. Hidden reloads recreate the scroll reset.

**Surface:** `admin/js/crm-app.js`, `crm-dashboard.js`, `crm-sidebar.js`, `crm-finance.js`, `crm-payment-links.js`, `crm-towels.js`, `js/supabase.js`, `tests/admin-crm-lazy.test.mjs`, the asset token and `dist/tophost`. **Status:** written, NOT applied / NOT uploaded yet. **Deploy order:** after ADR-114 and ADR-115 checks and owner sign-off, upload `dist/tophost` (`?v=2026092901`), content-verify on the live host with a cache-buster; then remeasure a cold calendar page and disk read latency.

**DEPLOY STATUS — FULLY LIVE 2026-09-30** (supersedes the status line above). On 2026-09-30 the owner uploaded dist/tophost (?v=2026092901) to TopHost. Content-verified on the live host with cache-busters: all 60 shipped HTML/JS/CSS files are byte-identical (SHA-256) to dist/tophost (site.html intentionally skipped — it 301-redirects to /); admin/dashboard.html carries 18 references to ?v=2026092901 and none to the old token. In a real browser the live CRM ran the new code (a #finance deep link redirected cleanly to login with no console errors) and the live booking page loaded with no console errors; its own availability loader fetched 573 blocks in 226 ms (2.31 s first call on 2026-09-28).

---

### ADR-117 — Tests derive or pin time; handlers take no injected clock

**Date:** 2026-09-30.

**Problem.** Fixed fixture dates made five Deno cases fail on 2026-09-30, one Node pricing case fail from 2026-10-01 local time, and an ADR-106 payment-link lookup test pass without reaching its gated provider call. `2099-01-01` sentinels only postponed failure. Two code-reading reviews missed the Node case; a shifted-clock run found it.

**Decision.** Capture `Date.now()` once per time-sensitive fixture and derive all related timestamps with margins based on the business constant and timelines that preserve production invariants, including an attempt session ending no later than its link. The cancellation mock checks in at `isoDaysFromNow(REFUND_ADVANCE_DAYS + 20)`, has a booking created 30 days ago, a token valid for 24 h and a refund ETA 60 h ahead. Pin today through an existing seam when appropriate: the two CRM pricing tests use a stubbed `EcoVilaPricing.todayISO` returning `'2026-08-15'`. Assert that a time-gated branch actually ran; both payment-link cases check that the MAIB checkout lookup was requested. No production code, business rule or assertion was weakened.

**Alternatives rejected.** Threading a clock through `handleCancelReservation` and `handleStatus` would change two deployed handler signatures purely for tests and diverge repo source from deployed code; preserving behavior would also require keeping each former `new Date()` read separate. No Edge Function handler currently takes a clock. A global fake `Date` could leak across async tests that already swap `fetch` and environment variables. Moving literals to a later year would repeat the failure.

**Surface:** `supabase/functions/tests/paymentLinks.test.ts`, `supabase/functions/tests/guestCancellationHonesty.test.ts`, and `tests/admin-crm.test.mjs`. **Status:** committed and pushed to main with this entry; test-only, nothing to deploy. `npm test` passed both suites. Both suites passed shifted-clock runs hourly over 48 h, daily from −60 to +400 days, and at +1,000, +3,650 and +27,000 days, with zero failures.

---

### ADR-118 — Entrypoints that tests import start their server only as the main module

**Date:** 2026-09-30.

**Problem.** Since ADR-107 (`d4cf7a5`, 2026-08-27), `guestCancellationHonesty.test.ts` imports `handleCancelReservation` from `reservation-cancel/index.ts`, whose last line called `Deno.serve` unguarded, so every Deno suite run bound port 8000 until it ended. In three of three concurrent pairs, one run failed with `AddrInUse`; without network permission the import failed with `NotCapable`. The failure was loud, limited to test runs, and a rerun passed. Four other entrypoints that tests import already started their server only under `import.meta.main` (ADR-106, ADR-107, ADR-113), but no doc recorded the pattern.

**Decision.** Use `if (import.meta.main) Deno.serve((request) => handleCancelReservation(request));`, preserving the wrapper because Deno passes `(request, info)` and the handler's second parameter is an injected client. Any entrypoint a test imports, for any reason, gets the same guard, added by the change that first exports from it or imports it into a test (conventions). The Deno test task no longer grants `--allow-net` (owner decision, 2026-10-01): the suite needs no network, so a future import-time listener or real network call from a test fails on every run instead of only when runs overlap. Leave the other 27 unguarded entrypoints unchanged: none exports anything or is imported by tests, and editing deployed files without gain would put repo source ahead of production. There is no dedicated deploy; this behavior-identical change rides the next routine `reservation-cancel` redeploy. After deployment, require a live OPTIONS preflight from `https://ecovila.md` to return 200 with the matching `Access-Control-Allow-Origin`, or roll back. A local `supabase functions serve reservation-cancel` smoke is optional.

**Alternatives rejected.** A separate handler module changes more production code; a random port retains the import side effect and network need; a test-run lock treats the symptom; stubbing `Deno.serve` before the import is an order-dependent global mutation that hides the problem; guarding all 27 unimported entrypoints puts more deployed files ahead of production. The owner declined a Node contract test requiring exported entrypoints to carry this guard (2026-10-01): it misses side-effect-only imports, and the permission change already catches any import-time listener.

**Surface:** `supabase/functions/reservation-cancel/index.ts:626` and the `test` task in `supabase/functions/deno.json`. **Status:** committed and pushed to main with this entry after owner sign-off on 2026-10-01; not deployed, it rides the next routine `reservation-cancel` redeploy. `npm test` passed both suites; five concurrent pairs passed 10/10, four concurrent runs passed 4/4, and the Deno suite passed 232/232 without `--allow-net`.

---

### ADR-119 — SPA CRM login: Ștergare and Probleme only, enforced in RLS

**Date:** 2026-11-10.

**Problem.** The SPA attendant needs to count towels in the CRM and see guest complaints, without reaching reservations, finance, payment links, guest notes, photos or pricing. The only staff roles were `diana` (everything) and `angela` (read-only dashboard + daily + towels + Probleme).

**Decision.** A third role, `spa`, with login `spa` (auth user `spa@crm.ecovila.local`, `app_metadata.role = 'spa'`, created 2026-11-10 via the admin API, id `26b09dd6-c09d-4815-af0b-298b22f96004`). `admin/js/crm-auth.js` lets `diana`, `angela` and `spa` in (`CRM_ROLES`) and signs any other role out. `admin/js/crm-app.js` gives `spa` the tabs `['towels', 'probleme']`; the first listed tab is now each role's landing tab (`defaultTab()`), so SPA opens on Ștergare and every other tab, hash or click clamps there (previously the clamp was hard-coded to the dashboard). The landing tab keeps a clean URL. The top-bar label comes from `ROLE_LABELS`; the Probleme badge starts at login only for roles that can open that tab; `dashboardReadOnly` is now "anyone but Diana" so a future role given the dashboard cannot manage it by default. **Server-side**, migration `20261110120000` adds eight separate "SPA …" policies, additive only: read `rooms` (the anon read policy does not cover logged-in users); read, add and update `crm_towel_counts` with `updated_by = auth.uid()` and no delete; read `complaints`, and update one only from `new` to `solved` with `solved_by = auth.uid()`; own `complaint_read_state` row; read `booking_failures` (the failed-bookings list on Probleme; no guest identity in it).

**Why.** UI hiding alone is cosmetic (ADR-056). Every existing authenticated policy names `diana`/`angela` explicitly, storage policies are role-gated, every staff edge function uses a `requireStaffRole` allowlist that omits `spa`, and the SECURITY DEFINER RPCs that skip role checks are all guest-facing and already open to anon. So a new role starts with zero access, and the migration only has to grant what the two tabs use (audited live 2026-11-10). Separate policies mean withdrawing SPA is a matter of dropping them (`supabase/ops/20261110_crm_spa_role_rollback.sql`) without touching the other two roles.

**Consequence.** SPA sees complaint text, guest first name and phone, inherent to the Probleme tab (Angela sees the same). Unlike Diana and Angela, SPA cannot reopen a solved complaint or solve one in someone else's name. A crafted API call could still change other complaint columns while solving one (a policy cannot compare old vs new per column; ADR-056 needed a trigger for that). Accepted for now as the UI never edits complaint content.

**Surface:** `admin/js/crm-auth.js`, `admin/js/crm-app.js`, `admin/dashboard.html` + `admin/index.html` (asset token `?v=2026111001`, admin pages only), `supabase/migrations/20261110120000_crm_spa_role.sql`, `supabase/ops/20261110_crm_spa_role_rollback.sql`, `tests/admin-crm-lazy.test.mjs`, `tests/admin-crm.test.mjs`. **Status:** written; the auth user exists. The live CRM still rejects role `spa` and the live database grants it nothing until both remaining steps are done. **Deploy order (either order is safe):** with owner sign-off, apply the migration via `supabase db query --linked -f` after a rolled-back dry run that probes the `spa` JWT (towel upsert passes, delete is refused, reservations/guest notes read empty), then `supabase migration repair --status applied 20261110120000`; the owner uploads the `admin/` folder from `dist/tophost`.

**DEPLOY STATUS — migration LIVE 2026-11-10; `admin/` upload pending** (supersedes the status line above). After owner sign-off, a dry run (migration body + `spa` JWT probe, aborted) and then the real apply via `supabase db query --linked -f`; ledger repaired (`20261110120000` applied, history aligned). Live: 8 SPA policies, 46 in total. Probe as `spa` against the live rules, rolled back: reads rooms 25, towel counts, complaints 16, booking failures 80; reservations, guest notes, payment links, daily statuses, photos, notification events and reservation changes all 0; towel upsert insert and update 1 row each, forged `updated_by` 42501, delete 0 rows; complaint solve as self 1 row, forged `solved_by` 42501, reopen 0 rows; own read state 1, another user's 42501; reservation and room updates 0 rows. (No complaint was open, so the probe reopened one inside the aborted transaction; complaints have no triggers.) Diana and Angela unchanged (rooms 25, towels 8, complaints 16, reservations 5,645 each). The login works once the owner uploads `admin/` (`?v=2026111001`).

---

### ADR-120 — Pricing periods: compiled projection, Diana-only RPCs, and Prețuri CRM rewrite

**Date:** 2026-11-13 (decisions made 2026-11-12 following incident B-50).

**Problem.** On 2026-11-11 evening (Chisinau time 20:06–22:58), a receptionist entered seasonal pricing for 28.02–08.03.2027 in the old Prețuri editor by saving one `effective_from` per day, believing each save priced only that specific day. Because `pricing_tiers` had no end date, no delete mechanism, and the UI always displayed today's prices, the high-season tariffs (adult 1500 weekday / 1800 weekend / 1250 for 2+ nights, kid 650) took effect for every night from 08.03.2027 onward indefinitely. Guests can book 210 days ahead. On 2026-11-12, with owner approval, the lead inserted six rows effective 2027-03-09, an exact copy of the 2027-01-16 standard set (1300 / 1550 weekend / 1100 for 2+ nights, kid 600), and verified it with `js/pricing.js` against the live rows. No booking was affected (all bookings with nights in 2027 were staff-created before 11.11). Undo = delete the rows effective 2027-03-09. Logged as bug B-50 (High) — data fixed 2026-11-12; root cause addressed by ADR-120 (pending).

**Owner decisions (2026-11-12):**
1. "3–8 March" means nights 3..8 inclusive, last departure 9 March.
2. After a special period ends, the CURRENT standard resumes automatically (not a frozen historical copy).
3. The 28 February–8 March 2027 schedule stays exactly as staff entered it (imported deterministically as five adjacent special periods spanning 2027-02-28–2027-03-08; staff may merge them later in the new UI).
4. SQL is tested locally with PGlite 0.5.12 (scratchpad, not a repo dependency) plus one rolled-back dry run on production after sign-off.

**Decision.**
1. **Model periods, not raw date snapshots:**
   - `base` = "Tarif standard" (permanent): applies from `first_night` until the next base period starts. `last_night` is NULL.
   - `temporary` = "Perioadă specială": applies to nights `first_night`..`last_night` INCLUSIVE (up to 366 nights; native range GiST exclusion constraint prevents overlapping active temporary periods).
   - Night resolution: covering active temporary wins; otherwise active base with greatest `first_night <= d`. When a temporary ends, the current underlying standard resumes.
   - Every period carries all six rates: `nights_tier` (1, 2, 3+) × `day_type` (`weekday`, `holiday`), with `adult_price` (1..100000) and `kid_price` (0..100000).
2. **`pricing_tiers` as a compiled projection:**
   - The booking engine `js/pricing.js`, `supabase/functions/_shared/pricing.js`, `pricingGuard.ts`, all Edge Functions, and all public pages remain **UNCHANGED**.
   - `public.pricing_tiers` remains what everyone reads; it becomes a COMPILED PROJECTION of active periods for dates >= the Europe/Chisinau business day (`cutoff` = `(clock_timestamp() at time zone 'Europe/Chisinau')::date`). Rows with `effective_from < cutoff` are immutable history and are never modified or deleted.
   - New database tables: `public.pricing_periods`, `public.pricing_period_rates`, `public.pricing_schedule_state` (single-row revision tracking), and `public.pricing_schedule_log` (audit log of operations, revision, cutoff, actor, periods before/after, projection before). All four tables have RLS enabled, NO policies, and privileges revoked from `public`, `anon`, `authenticated`.
   - `pricing_tiers` hardening: direct DML (`insert, update, delete, truncate`) is revoked from `anon` and `authenticated`. The old policy "CRM staff can manage pricing_tiers" is dropped; a SELECT-only policy "CRM staff can read pricing_tiers" is added for authenticated `diana` and `angela` (initplan form). Anon retains "Public can read pricing_tiers". Constraint `pricing_tiers_adult_price_positive check (adult_price > 0)` is added.
   - **ADR-056 note:** in ADR-056 the owner had kept Angela's hidden write access to `pricing_tiers`; ADR-120 removes it as a side effect because the compiled projection must have a single writer. (Holidays retain the both-roles manage policy).
3. **SECURITY DEFINER RPCs (Diana-only):**
   - Two public RPCs with `set search_path = ''`, schema-qualified references, execute granted to authenticated, and gated strictly to `public.ecovila_app_role() = 'diana'` (errcode 42501; Angela, SPA, anon, or unauthorized users are denied):
     - `public.pricing_schedule_snapshot()`: returns `{revision, cutoff, holidays_digest, periods:[...]}` built in a single query under READ COMMITTED.
     - `public.pricing_schedule_apply(p_ops jsonb, p_expected_revision bigint, p_expected_cutoff date, p_expected_holidays_digest text, p_dry_run boolean)`: acquires `share row exclusive` lock on `pricing_tiers`, `pricing_periods`, `pricing_period_rates`, and row lock on `pricing_schedule_state`; validates optimistic revision, cutoff, and holidays digest; runs non-destructive divergence check (raises `schedule_diverged` if projection and periods disagree on any date >= cutoff); applies operations (`create`, `update`, `archive`), recompiles projection boundaries, logs audit entry, and bumps revision. If `p_dry_run = true`, rolls back all mutations via sentinel SQLSTATE `PDRY1` while returning calculated segments and changed ranges.
     - Strict non-null checks on all parameters (`p_dry_run` NULL is rejected).
     - Authorization failures use SQLSTATE `42501` with hint `not_allowed`; validation failures use `PT400`, and conflicts use `PT409`. Exceptions carry a Romanian staff message and machine `hint` (validation/conflict codes: `invalid_input`, `rates_invalid`, `date_in_past`, `date_too_far`, `period_too_long`, `period_not_found`, `period_started`, `period_completed`, `period_overlap`, `base_date_taken`, `revision_stale`, `cutoff_changed`, `holidays_changed`, `schedule_diverged`).
     - `pricing_schedule_apply` accepts direct commits with `p_dry_run = false` without requiring a preceding dry run; mandatory period review is enforced by the CRM workflow.
4. **Deterministic import & rollback:**
   - Migration `20261113120000_pricing_periods.sql` imports existing rows without hardcoded dates. The live-data import creates one standard period (matrix in force on cutoff, 2026-11-02 STD) and six special periods: 2026-12-20–2027-01-15, 2027-02-28, 2027-03-01, 2027-03-02–05, 2027-03-06, and 2027-03-07–08. Asserts exact per-date equivalence for every date >= cutoff via divergence check before commit. Does not rewrite `pricing_tiers`. Initial state revision = 1.
   - Rollback script `supabase/ops/20261113_pricing_periods_rollback.sql` restores old policy and grants, and drops new objects.
5. **CRM UI rewrite (`admin/js/crm-pricing.js`, `admin/dashboard.html`, `css/crm.css`):**
   - Panel header: "Prețuri", subtitle "Perioadele de preț și tarifele pe noapte. Prețurile se aplică fiecărei nopți după data ei."
   - Sub-views (role=tablist): "Perioade" (default) · "Verifică un sejur" · "Sărbători anuale".
   - "Perioade": active tariff card today, scheduled periods list, ongoing/future cards with rates and automatic fallback notes, collapsible completed periods `<details>`.
   - Dialog modes: create-special, create-standard, edit (future), split (ongoing → change prices from today), end (ongoing special → change last night), archive.
   - Period saves and archives require a dry-run review (`p_dry_run = true`) before confirmation (`p_dry_run = false`). Holiday additions and deletions execute directly without a dry-run review. The review displays changed rates and resumption notes, plus a positive count of overlapping, non-cancelled reservation rows when available. A failed count displays an unavailable message and does not block confirmation.
   - "Verifică un sejur": test stays with accommodation type, dates, adults, kids ages, and units using `EcoVilaPricing.calculateStayPrice`.
   - Cross-tab sync: dispatches `document.dispatchEvent(new CustomEvent('ecovila:pricing-changed'))` and `BroadcastChannel('ecovila-pricing').postMessage({type:'changed'})`. A change in another tab reloads the pricing snapshot. Dashboard tiers refresh when visible, with hidden dashboards deferred until activation and at most one dashboard reload per pricing change. Broadcasts reach only tabs within the same browser profile; other devices or profiles can retain stale tiers until another reload (B-52).
   - Admin asset token stamped `?v=2026111301` (public pages unchanged).

**Review fixes.** Server conflict details now open the conflicting period through "Deschide perioada". Cross-tab changes reload the snapshot, and each pricing change triggers at most one dashboard reload. The review diff shows only changed cells as "old → new"; single-night periods display as one date. Count copy uses Romanian plurals and "de", and the 1 March holiday eve displays "28 februarie (29 în anii bisecți)". Dialog scrolling/sticky footer, AA contrast, and focus rings were fixed in `css/crm.css`.

**Verification.** `npm run test:node`: 544 tests, all passing. The separate, opt-in PGlite SQL suite: 16 scenarios, all passing. Production dry run PASSED on production 2026-11-12 (owner signed off on the code): the migration ran inside a rolled-back transaction; the import produced 1 standard + 6 special periods with zero mismatched nights through 2028-01-01; snapshot, dry run and an in-transaction apply worked as `diana` (revision 1→2, prices 30.04–02.05.2027 changed, standard resumed 03.05); `angela`, `spa` and direct `pricing_tiers` writes were refused (42501). Production was verified byte-identical afterwards (126 rows, same checksum, old policies, no new objects, migration not in the ledger).

**Why.** Staff naturally think in periods ("3–8 March holiday season"), not unbounded future steps. Storing raw open-ended rows made accidental infinite price leaks almost inevitable. A compiled projection preserves complete compatibility with the existing, tested booking engine while establishing strict schema-level guarantees, audit logging, and dry-run safety.

**Consequence.** `pricing_tiers` is strictly a compiled projection; direct manual SQL writes to `pricing_tiers` are prohibited (the divergence guard blocks CRM saves until resynced); to change prices by hand, insert/update periods and recompile as postgres. Angela can no longer write pricing rows. Pre-existing latent bugs B-51, B-52, B-53 were discovered during review and logged as open.

**Surface:** `supabase/migrations/20261113120000_pricing_periods.sql`, `supabase/ops/20261113_pricing_periods_rollback.sql`, `tests/sql/pricing-periods.sql-test.mjs`, `tests/pricing-periods-migration.test.mjs`, `admin/js/crm-pricing.js`, `admin/dashboard.html`, `admin/index.html`, `admin/js/crm-app.js`, `admin/js/crm-dashboard.js`, `css/crm.css`, `tests/admin-crm.test.mjs`, `tests/admin-crm-pricing.test.mjs`, `tests/admin-crm-lazy.test.mjs`.

**Status:** code written; migration APPLIED to production 2026-11-12 23:03 (Chisinau) after the owner's go-ahead, recorded with `migration repair` (live DB verified: 126 price rows unchanged, 7 periods, revision 1, no divergence, public reads and quotes unchanged, anon writes refused); admin/ + css/crm.css upload to TopHost PENDING (6 files differ from live: admin/dashboard.html, admin/index.html, admin/js/crm-app.js, admin/js/crm-dashboard.js, admin/js/crm-pricing.js, css/crm.css). Until it lands, the old CRM price editor cannot save (safe refusal).

**Deploy order:**
1. Owner sign-off.
2. Run the locally validated production dry run: migration inside a rolled-back transaction, snapshot/dry-run/apply as `diana`, and refusals for `angela`, `spa`, and direct writes.
3. Apply migration `20261113120000_pricing_periods.sql` in one transaction outside business hours via `supabase db query --linked -f` + `supabase migration repair --status applied 20261113120000` (never `supabase db push`, ADR-023).
4. Upload `css/crm.css` and `admin/` (assets before HTML, `?v=2026111301`). Note: this upload also ships the pending ADR-119 SPA CRM frontend. Public pages remain untouched.
5. Diana reloads CRM and performs smoke test with a dry run only.

---

### ADR-121 — A MAIB answer counts only when it says `ok: true`; failed refunds keep MAIB's evidence

**Date:** 2026-11-25.

**Problem (found in prod, B-54).** On 2026-11-24 the CRM cancelled a 2,600 MDL MIA booking and refunded 2,564 MDL (1.4% withheld, ADR-105). MAIB answered the refund call with HTTP 2xx and `{"errors":[{"errorArgs":null,"errorCode":"maib.common-2","errorMessage":"Technical error occurred in the system. Call system administrators."}]}`: no `ok`, no `result`, no money moved. The engine recorded the refund `succeeded`, flipped the payment to `refunded`, sent no staff alert, and the reconcile cron never retried it because it skips succeeded rows. A database sweep found one earlier case (5,522 MDL, 2026-10-12, reconcile cron). Two flaws stacked. All eight MAIB helpers treated only `!response.ok || body.ok === false` as failure, so an `errors` body without `ok` passed. And `interpretMaibRefundResponse` kept ADR-088's "empty status = completed" default; a test even pinned `{}`, `null` and malformed bodies as completed. The owner reports (2026-11-25) that the maibmerchants portal no longer allows refunds, so the API is the only refund route and a swallowed error has no manual fallback except a bank transfer to the payer's IBAN.

**Decision.**
1. **One success test for every MAIB call** (`readMaibResponse` in `_shared/maib.ts`). A call fails on a non-2xx status; a body that is not a JSON object (empty, invalid JSON, HTML, `null`, an array); `ok: false`; or a non-empty `errors` list without `ok: true`. The **refund call is strict**: anything but `ok: true` with no errors fails. Every failure throws `MaibApiError` (`httpStatus`, parsed `body`, `codes`, and `toPayload()`, always a JSON object).
2. **Non-refund calls stay tolerant where a refusal would hurt a guest.** An errors list next to `ok: true` still passes on sessions and reads, so an advisory warning can never block a guest from paying (none has been seen). The two reads and two cancels (`allowEmpty`) keep treating an empty 2xx body (e.g. 204) as a no-op, exactly as before. Refunds, sessions and the token never accept an empty body.
3. **`interpretMaibRefundResponse` needs explicit evidence.** OK, CREATED and REVERSED count only with `ok: true` and no errors; an empty status completes only with a `refundId`; anything else stays unresolved. A false "unresolved" is the safe direction: MAIB allows one refund per payment, so the cron's retry resolves it (REVERSED) or keeps alerting staff.
4. **A failed attempt keeps MAIB's answer.** The catch path stores `MaibApiError.toPayload()` in `response_payload` (MAIB's keys at the top level, plus `httpStatus`), clears a stale `provider_status`, and records `maibErrorDetail(error)` ("maib.common-2: Technical error…") as `error_message`. The staff alert carries the same text. `MaibApiError.message` itself stays MAIB's bare text, because some payment endpoints already pass 5xx text to the guest (B-57); this change does not alter guest-visible wording.
5. **The existing-row claim counts the attempt again** (`attempts`, `last_attempt_at`, `updated_at`, cleared `error_message`). ADR-105 (`e617322`) had narrowed the claim to `status` alone so it could never rewrite the stored quote, which also dropped these; prod rows attempted twice still read `attempts: 0`. The claim still writes no money column. The claim also skips a row another executor already settled (`.neq('status','succeeded')`); when nothing is claimed it re-reads the row and returns success if it was settled, otherwise the existing staff-abort refusal. A competing quote is refused before the claim touches the row; the RETURNING check stays.

**Alternatives rejected.** Refund-only checking: the read paths had the same hole, and a 2xx errors body on the MIA status read returned "no payment" instead of a lookup failure. Requiring `result` on the two reads: MAIB's exact "no payments yet" shape is unverified, and a wrong guess would flip every unpaid payment-link poll to `lookupFailed`. Throwing on any errors list everywhere: it adds a guest-blocking failure mode on checkout for no observed benefit. Putting MAIB codes in `MaibApiError.message`: it would change the text a guest sees on `plata.html`.

**Team process.** Gemini 4 Hydrogen (XHigh) through agy proposed its own fix, critiqued the draft (its findings shaped decisions 3–5: refundId evidence, non-null evidence payload, attempt counting, the settled-row guard), then QA'd the implementation twice. The QA's five findings were all checked against the code: three were fixed in this change (guest text, empty bodies, pre-claim quote check), test gaps were filled, and one (difference-refund alerts) is logged as B-55. Codex was unavailable: every "sol" model was refused on the account, and `gpt-6-luna` reported its usage limit until 2026-12-25 and asked for a Plus upgrade.

**Out of scope, logged.** B-55: failed add-guests difference refunds are retried by the reconcile sweep with no staff alert, no age bound and no ordering. B-56: `maib-refund` has no `payment.status === 'refunded'` preflight. B-57: `plata.html` shows a 5xx error's text to the guest.

**Surface:** `supabase/functions/_shared/maib.ts`, `supabase/functions/_shared/refunds.ts`, `supabase/functions/_shared/reservationChanges.ts` (catch message only); tests in `supabase/functions/tests/{maib,refunds,refundCooldown,reservationChanges}.test.ts`; `tests/edge-functions.test.mjs` (the ADR-105 contract now checks that the claim never writes a money column, instead of matching its exact text). No migration, no frontend, no TopHost upload. `npm test`: 544 Node + 251 Deno pass; `deno fmt --check`, `deno lint` and `deno check` clean. All 7 new behaviour tests fail on the pre-change code.

**Status:** owner signed off 2026-11-26; committed to main as `8cbf825`; LIVE (see DEPLOY STATUS below).

**Deploy order:**
1. Owner sign-off on the written code (given 2026-11-26); commit to main.
2. Redeploy the 14 functions that bundle the changed modules together, so no stale bundle keeps the old rules: `maib-callback`, `maib-create-payment`, `maib-mia-callback`, `maib-mia-status`, `maib-refund`, `payment-link-admin`, `payment-link-public`, `reconcile-refunds`, `reservation-cancel`, `reservation-cancel-notify`, `reservation-change-create`, `reservation-change-status`, `reservation-partial-cancel`, `scheduled-refunds`.
3. `reservation-cancel` also carries ADR-118's `import.meta.main` guard. Run its live OPTIONS preflight from `https://ecovila.md` (200 with the matching `Access-Control-Allow-Origin`), or roll back.
4. Safe smoke tests (no money moves): an unauthenticated POST to `maib-refund` returns 401; `reconcile-refunds` returns 401 without the cron secret. Watch the next real refund's row: `response_payload` should hold `ok: true` and `attempts` should be 1 or more.

**Data repaired by hand on 2026-11-25 (owner-approved, before this code).** Romanenco (`pay_id 61b3dc19…`): rows backed up, the refund reset to `requested` with a 7-day `eligible_at` and the payment to `paid` in one guarded transaction. The owner pressed "Eliberează acum" in Finance → Restituiri programate, and MAIB answered `{"ok":true,"result":{"refundId":"381fac97-2703-4297-98a5-5922470e7b62","status":"Created"}}`. Mititelu (`pay_id fd1eca47…`): the owner had already refunded it by hand in the portal in October; the row stays `succeeded`, holding the original error body.

**DEPLOY STATUS — LIVE 2026-11-26 00:05 Chișinău (22:05 UTC on 2026-11-25)** (supersedes the status line above). Owner signed off 2026-11-26; committed `8cbf825`. Preflight: the 14 functions were last deployed 2026-09-03 19:19 UTC, two minutes after the last commit touching their shared code, and the live `maib-refund` bundle matched HEAD byte for byte (16 files); live `reservation-cancel` differed from HEAD only by ADR-118's one-line guard. Deployed with `supabase functions deploy <name> --use-api`: maib-callback v38, maib-create-payment v32, maib-mia-callback v22, maib-mia-status v20, maib-refund v28, payment-link-admin v4, payment-link-public v4, reconcile-refunds v14, reservation-cancel v35, reservation-cancel-notify v19, reservation-change-create v19, reservation-change-status v19, reservation-partial-cancel v7, scheduled-refunds v11 (each +1; `verify_jwt` unchanged; all ACTIVE; no other function touched). The live `maib-refund` bundle now matches `8cbf825` byte for byte. Smoke (no money moved): `reconcile-refunds` without its secret → 401 from its own check; `maib-callback` GET → 405; `maib-mia-callback` GET → 405, POST `{}` → 400 "Missing MIA order or qr id."; `maib-refund`, `scheduled-refunds`, `reservation-partial-cancel`, `payment-link-admin` without auth → 401; OPTIONS preflight from `https://ecovila.md` → 200 with the matching `Access-Control-Allow-Origin` on all seven guest-facing functions, including `reservation-cancel` (so ADR-118 is LIVE too). The first reconcile cron run on the new code (22:30 UTC) got HTTP 200 `{"ok":true,"checked":0,"resolved":0,"outcomes":[],"orphanResults":[]}`: nothing unresolved. Rollback: redeploy these 14 from `e4fa692`.


### ADR-122 — Guest SMS failures are recorded truthfully and retried; OTP attempts are claimed atomically

**Date:** 2026-11-28.

**Problem.** A review of the whole SMS flow found eight defects (B-58…B-65). The serious ones: a full CRM cancellation after a partial one could skip the guest's cancellation SMS as a "duplicate" (B-58); the 5-try OTP cap could be bypassed with parallel guesses (B-59); a card/MIA payment confirmation or cash-expiry SMS that failed once was never sent again (B-60, B-62); and cancellation notices were recorded `sent` even when the SMS failed, with no CRM warning (B-61).

**Decision.**
1. **One claim/retry path for guest notifications.** `dispatchScheduledNotificationOnce` accepts a message factory (built only once the claim is won, so a duplicate settlement mints no manage token) and remembers per attempt whether the email went out (`provider_response.email_delivered`); a retry then sends the SMS alone (B-64). `dispatchImmediateNotificationOnce` wraps it for staff/guest actions that have already committed: it returns the failure instead of throwing. The three cancellation functions and `bookingSettlement` now use it, so a failed SMS is `failed` (re-claimable, 3 attempts max), never `sent`.
2. **Retry sweep** (`_shared/notificationRetries.ts`), run last in the every-minute `expire-cash-reservations` cron: `payment_confirmation` and `cash_expired` rows that are `failed` (or a crash-left `reserved`), under 3 attempts, attempted 5 min–24 h ago, 20 per run. A payment confirmation is resent under its original dedup id with the group's currently paid villas; a cash-expiry notice is dropped (marked `abandoned`) if the booking is no longer `cancelled / cash_expired` (the settlement backstop reinstated it) or nothing is paid any more. Reminders, review requests and the check-in welcome already retry through their own triggers and are not swept.
3. **Partial-cancel collision.** `reservation-cancel-notify` leaves out rows whose `cancellation_reason` is `PARTIAL_CANCELLATION_REASON` (now a shared constant used by `reservation-partial-cancel`). No new event type, so no migration.
4. **CRM warning.** Full and partial cancellations show "Clientul NU a putut fi anunțat automat — sună-l." (or "SMS-ul către client NU a plecat (doar emailul)") when the owner's result carries an error. Non-owner villas come back as plain skips and are not failures.
5. **OTP.** `claimVerificationAttempt` spends an attempt by compare-and-swap (`update … where attempts = <read value>`) before the code is compared, retrying the swap up to 5 times when another request won; at most 5 comparisons per code. Done in PostgREST, so no RPC/migration.
6. **sms.md 200-with-error** (`smsBodyFailure`): only explicit markers fail (`success`/`ok` false, `status` error/failed/fail/rejected, non-empty `error`/`errors`). Unverified against a real sms.md error body; the marker list is deliberately narrow so an unknown success shape is never resent.
7. **Small fixes.** Arrival reminders go out 10:00–21:00 Chișinău (`ARRIVAL_REMINDER_END_LOCAL_HOUR`, 21 chosen by the implementer; a booking made later still has its confirmation SMS). `todayIso` in the OTP lookup uses the Chișinău date. RU SMS bounds are ≤ 134 characters (two UCS-2 segments of 67) in tests and comments; current copy already fits.

**Alternatives rejected.** A separate `partial_cancellation` event type: needs a check-constraint migration and still lists already-cancelled villas in the final email. An RPC for the OTP increment: a migration for what a compare-and-swap does. A new cron for the sweep: the expiry cron already runs every minute with the shared secret.

**Surface:** `_shared/{notifications,bookingSettlement,notificationRetries (new),providers,reminders,reservationManage,reservations}.ts`; `expire-cash-reservations`, `reservation-cancel`, `reservation-cancel-notify`, `reservation-partial-cancel`, `reservation-lookup-verify`; `admin/js/crm-dashboard.js`. Tests: new `tests/smsFlowFixes.test.ts` (9) and `tests/notificationEventsStore.ts` (in-memory `notification_events` mock), a retry test in `bookingSettlement.test.ts`, a reminder-window test, a CRM warning test in `tests/admin-crm.test.mjs`; mocks and two source-text assertions updated for the shared path. `npm test`: 545 Node + 261 Deno pass; `deno fmt --check` and `deno lint` clean; `deno check` clean except `backfill-review-requests`' 5 pre-existing errors. The retry, reminder-window and CRM-warning tests fail on the pre-change code; the others exercise new exports. No migration.

**Status:** written 2026-11-28, not committed, not deployed.

**Deploy order (when the owner approves):**
1. Commit; redeploy every function bundling the changed shared modules (`notifications.ts` and `providers.ts` are in almost all of them): backfill-review-requests, complaint-submit, confirm-reservation-payment, create-reservation, expire-cash-reservations, maib-callback, maib-create-payment, maib-mia-callback, maib-mia-status, maib-refund, payment-link-admin, payment-link-public, reconcile-refunds, reservation-accommodation-move, reservation-cancel, reservation-cancel-notify, reservation-change-create, reservation-change-status, reservation-extend-cash, reservation-lookup-start, reservation-lookup-verify, reservation-manage-details, reservation-partial-cancel, reservation-reschedule, scheduled-refunds, send-checkin-welcome, send-email, send-guest-flag-alerts, send-reminders, send-review-requests, send-sms (`verify_jwt` unchanged).
2. Upload `admin/js/crm-dashboard.js` to TopHost.
3. Smoke: the next `expire-cash-reservations` response carries `notificationRetries` (normally `[]`); an OTP lookup still verifies with the right code and returns 429 after 5 wrong ones.

---

## Open questions for the owner (decisions not yet made)

- Should the owner-retained unused media (`ecovilavideo.mp4` HEVC master,
  `assets/logo_small.png`) stay in the repo even though they are not referenced or deployed?
  (`ecovilavideo-web.mp4` now has a defined role — the hero re-encode master, ADR-074.)
- Should dependency pinning/security scanning stay manual because this is a no-build
  static site, or should CI/security tooling be introduced before launch?
