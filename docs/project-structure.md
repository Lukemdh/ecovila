# Project Structure — EcoVila

Audit snapshot of the repository (excluding `node_modules`, build artifacts, large
binaries, and gitignored `.superpowers/` / `.claude/`). Updated after the 2026-08-27
ADR-107 accommodation-move implementation.

## Annotated tree

```
ecovila/
├── index.html                  # Romanian canonical homepage served at /
├── ru/index.html               # Russian localized homepage served at /ru/
├── en/index.html               # English localized homepage served at /en/
├── site.html                   # Legacy transition source; .htaccess redirects /site.html -> /
├── robots.txt, sitemap.xml, llms.txt, .htaccess
├── rezervari.html              # Booking page (party + dates + accommodation + room selection)
├── checkout.html               # Checkout: summary, guest form, GDPR, cash/card
├── confirmare.html             # Celebration-only confirmation: countdown, stay card, room tag, facilities (ADR-027)
├── gestionare.html             # Reservation management: cash countdown, extend, online cancel, refund (ADR-027)
├── anulare.html                # Token + phone self-service cancellation policy
├── plata.html                  # Standalone + accommodation-difference payment page: ?p=<uuid> (ADR-106/107)
├── politica-confidentialitate.html  # Privacy policy (legal)
├── termeni-conditii.html       # Terms & conditions (legal)
├── design.md                   # Design language reference (palette, type, components)
├── package.json                # Dependency-free npm scripts for Node + Deno tests
├── favicon.ico
├── .env.example                # Blank Edge Function secret-name template (safe to commit)
├── ecovilavideo.mp4            # Unreferenced owner-retained video asset (~14MB; see bugs.md)
├── ecovilavideo-web.mp4        # Unreferenced owner-retained video asset (~21MB; see bugs.md)
├── .gitignore
│
├── assets/                     # Static media
│   ├── logo.png, logoNT.png    # logo.png = header, logoNT.png = footer
│   ├── logo_small.png          # Unreferenced owner-retained logo asset (see bugs.md)
│   ├── maib.png, mastercard.png, visa.png  # Footer accepted-payment logos
│   ├── apple-touch-icon.png, favicon-16x16.png, favicon-32x32.png
│   ├── videos/ecovila-hero.mp4 # Hero video used by site.html (~3.8MB)
│   └── photos/                 # Placeholder SVGs + hero poster, grouped by area
│
├── css/
│   ├── main.css                # Landing + shared header/footer/language UI
│   ├── booking.css             # rezervari.html
│   ├── checkout.css            # checkout.html
│   ├── confirmation.css        # confirmare.html + gestionare.html + anulare.html
│   ├── payment-link.css        # plata.html standalone payment links (ADR-106)
│   ├── legal.css               # legal pages
│   └── crm.css                 # admin CRM
│
├── js/                         # Browser JS (UMD-style wrapper: window global + CommonJS for tests)
│   ├── supabase-config.js      # Frozen config: Supabase URL + PUBLIC anon key
│   ├── supabase.js             # Data layer: ~45 helpers wrapping supabase-js + Edge Functions
│   ├── tracking-config.js      # Public tracking IDs only; blank by default
│   ├── tracking.js             # Consent-gated Meta/Google/browser-to-Edge tracking
│   ├── pricing.js              # Pricing, billing floors, date/night/holiday logic (pure)
│   ├── calendar.js             # Calendar/date-range rendering (shared: booking + CRM)
│   ├── translations.js         # RO/RU/EN i18n strings
│   ├── main.js                 # Shared: header, language switcher, landing behaviors
│   ├── gallery.js              # Shared pop-up photo carousel + fullscreen lightbox (ADR-025)
│   ├── facilities.js           # Included-facilities cards + facility detail modal
│   ├── booking.js              # rezervari.html controller (largest frontend file, 1348 lines)
│   ├── checkout.js             # checkout.html controller (incl. Maib rail routing)
│   ├── confirmare.js           # confirmare.html controller (celebration + card-status polling)
│   ├── gestionare.js           # gestionare.html controller (cash timer, extend, cancel, refund)
│   ├── anulare.js              # anulare.html controller
│   └── plata.js                # plata.html controller (status polling, MIA QR rendering, card redirect) (ADR-106)
│
├── admin/                      # Staff CRM (admin.ecovila.md)
│   ├── index.html              # CRM login (Supabase Auth)
│   ├── dashboard.html          # CRM shell; tabs: dashboard/finance/payment-links/daily/towels/photos/pricing/probleme
│   └── js/
│       ├── crm-app.js          # Orchestrator: wires tabs, requires session, inits modules
│       ├── crm-auth.js         # Supabase Auth login + role/session gating
│       ├── crm-calendar.js     # Reservation calendar + bound-link effective-total helpers
│       ├── crm-sidebar.js      # Add/search reservation sidebar
│       ├── crm-dashboard.js    # Calendar, pending cash, move/difference dialog, cancellation preflight
│       ├── crm-finance.js      # Finance reporting (standalone vs bound-link accounting)
│       ├── crm-payment-links.js# Linkuri de plată tab: mint, list, revoke, record refund (ADR-106)
│       ├── crm-daily.js        # Reception totals + guarded repricing for bound differences
│       ├── crm-towels.js       # Towel/daily guest counts tab
│       ├── crm-photos.js       # Photo draft/publish to public galleries
│       └── crm-pricing.js      # Pricing periods editor ("Perioade", "Verifică un sejur", "Sărbători anuale") + dry-run review (ADR-120)
│
├── scripts/
│   └── prepare-tophost-upload.mjs # cPanel-safe static upload folder builder
│
├── tests/                      # Node node:test contract/unit suites (*.test.mjs)
│   ├── admin-crm-lazy.test.mjs  # ADR-116 tab lifecycle and add-form availability
│   ├── rls-role-helper-initplan.test.mjs # ADR-114/115 migration and runbook parity
│   ├── pricing-periods-migration.test.mjs # ADR-120 migration security and structure contract
│   ├── sql/pricing-periods.sql-test.mjs # ADR-120 opt-in PGlite SQL suite (divergence, RPCs, parity)
│   └── fixtures/live-rls-policies-2026-09-29.json # Live policy snapshot for parity
│
├── supabase/
│   ├── config.toml             # Per-function verify_jwt settings
│   ├── migrations/             # timestamped SQL migrations, including pending ADR-120 pricing_periods
│   ├── ops/                    # Operational SQL & rollbacks: ADR-114 reclaim, ADR-115 & ADR-120 rollbacks
│   └── functions/              # Deno/TypeScript Edge Functions
│       ├── deno.json, import_map.json, deno.lock
│       ├── _shared/            # cors, env, http, maib, notifications, paymentLinks (ADR-106/107),
│       │                       #   guestNotes + guestFlagAlerts (ADR-111),
│       │                       #   pricing (copy of js/pricing.js), pricingGuard, providers,
│       │                       #   reminders, reservationManage, reservations, supabaseAdmin, tracking
│       ├── create-reservation/, confirm-reservation-payment/
│       ├── expire-cash-reservations/, send-reminders/, send-sms/, send-email/
│       ├── maib-create-payment/, maib-callback/, maib-refund/, maib-mia-callback/, track-event/
│       ├── payment-link-admin/, payment-link-public/ (ADR-106/107)
│       ├── reservation-accommodation-move/ # Diana-only atomic move + optional bound link
│       ├── send-guest-flag-alerts/  # per-minute sweep: noted guest booked again → staff email (ADR-111)
│       ├── reservation-lookup-start/, reservation-lookup-verify/
│       ├── reservation-manage-details/, reservation-extend-cash/, reservation-cancel/
│       └── tests/              # Deno tests incl. move RPC mapping/SMS and guest-cancellation honesty
│
└── docs/                       # Documentation only
    ├── AGENTS.md               # Standing agent rules (this audit)
    ├── README.md, project-*.md, security.md, bugs.md, plan.md, decisions.md, conventions.md
    ├── production-readiness-audit.md # 2026-06-01 pre-production scan + blockers
    ├── old-content-inventory.md# Sanitized former PHP/DB URL/content inventory
    ├── ECOVILA_PROJECT_BRIEF.md# Authoritative product/business spec
    ├── politica-confidentialitate.md, termeni-conditii.md  # Legal source copy (RO)
    ├── superpowers/
    │   ├── plans/              # Per-step implementation plans (10 files)
    │   └── specs/              # Per-step design specs (9 files)
```

## Significant files / folders — responsibilities

| Path | Responsibility |
|------|----------------|
| `index.html` | Romanian canonical homepage at `/`; contains evergreen landing copy, SEO metadata, and current anchors for legacy redirects. |
| `ru/index.html`, `en/index.html` | Static localized homepages with self canonicals and reciprocal hreflang. |
| `.htaccess` | Approved legacy 301 map for old PHP/query-string URLs; root is not redirected to `/ro/`. |
| `robots.txt`, `sitemap.xml`, `llms.txt` | Crawler, sitemap/hreflang, and AI summary files. |
| `site.html` | Local transition source; redirected to `/` in production. |
| `rezervari.html` + `js/booking.js` | Booking UI and controller; availability, party, room selection. |
| `checkout.html` + `js/checkout.js` | Checkout UI; builds reservation, picks Maib rail by phone country code. |
| `confirmare.html` + `js/confirmare.js` | Token-backed celebration page: confirmed-stay hero, check-in countdown, assigned room, ICS download, included facilities; polls card payments until the Maib callback settles them. |
| `gestionare.html` + `js/gestionare.js` | Token-backed management page: cash timer, extend, pending-cash cancellation, online cancellation eligibility, refund display. |
| `anulare.html` + `js/anulare.js` | Token + phone self-service cancellation with 7-day / 2-hour and cash-office rules. |
| `plata.html` + `js/plata.js` | Payment-link UI and controller shared by standalone and accommodation-difference links: status polling, MIA QR rendering, card checkout redirect. |
| `js/pricing.js` | Pure pricing/billing/date engine. Shared by frontend + CRM + Node tests. |
| `js/calendar.js` | Shared calendar/date logic (booking page + CRM calendar). |
| `js/supabase.js` | Shared browser data helpers, including staff Maib refund and payment link calls. ADR-120's `crm-pricing.js` calls pricing RPCs and performs paginated reservation-impact reads directly through the client. |
| `js/supabase-config.js` | Supabase URL + public anon key (frozen object). |
| `js/tracking-config.js`, `js/tracking.js` | Public tracking config and consent-gated Meta/Google/event-id tracking. |
| `js/translations.js` | RO/RU/EN string tables consumed via `data-i18n`. |
| `js/main.js` | Shared header, sticky behavior, language switching. |
| `admin/js/crm-app.js` | CRM bootstrap: session gate, tab wiring, module init with shared context. |
| `tests/admin-crm-lazy.test.mjs` | ADR-116 lifecycle, realtime deferral, navigation-only reload and fail-closed add-form coverage. |
| `tests/rls-role-helper-initplan.test.mjs` / `tests/fixtures/` | ADR-114/115 SQL safeguards and live-policy parity fixture. |
| `tests/sql/pricing-periods.sql-test.mjs` | Opt-in PGlite SQL test suite for ADR-120 (runs with `PGLITE_MODULE`): migration, rollback, divergence guard, RPCs, and real engine parity against `js/pricing.js`. |
| `tests/pricing-periods-migration.test.mjs` | Node contract tests asserting ADR-120 migration structure, security definer rules, and policy constraints. |
| `admin/js/crm-pricing.js` | ADR-120 Prețuri module: sub-views "Perioade", "Verifică un sejur", "Sărbători anuale", dry-run reviews before period saves and archives, direct holiday additions/deletions without review, stay quote checker, and cross-tab broadcasts. |
| `admin/js/crm-payment-links.js` | Standalone payment links CRM module: creation form (MIA/card, expiry, label), recent links list, copy/open URL, revoke, record portal refund. |
| `admin/js/crm-*.js` | One module per CRM concern. The dashboard owns the rolling calendar, single-card drag and multi-villa move picker, optional difference-link dialog (with unverified total indicator on read failures), cancellation preflight, and group reloads; Finance partitions standalone and bound links; Daily shows effective totals and refuses unsafe repricing (enforced by DB trigger). |
| `supabase/functions/_shared/paymentLinks.ts` | Payment-link backend logic: status mapping, provider session minting, attempt claims/settlements, MAIB API integration, and outstanding accommodation-difference refund lookup/alerts based strictly on verified `paid_amount`. |
| `supabase/functions/_shared/` | Cross-function helpers: CORS, env, HTTP/auth, Maib, notifications, paymentLinks, providers, reminder scheduling (`reminders.ts`), reservation logic, server-side pricing guard (`pricingGuard.ts` + `pricing.js`, a byte-identical copy of `js/pricing.js`), admin client. |
| `supabase/functions/payment-link-admin/` | Diana-only staff Edge Function for minting, listing, and revoking payment links, and recording portal refunds. |
| `supabase/functions/payment-link-public/` | Public rate-limited Edge Function for reading link status and lazily minting MAIB checkout / MIA QR payment attempts. |
| `supabase/functions/reservation-accommodation-move/` | Diana-only Edge Function for validating one reservation move, invoking the atomic move/link RPC, returning the canonical payment URL, and sending the opt-in SMS best-effort. |
| `supabase/functions/*/index.ts` | One HTTP entrypoint per Edge Function. |
| `supabase/migrations/` | DB schema evolution; apply in filename order. ADR-120's `20261113120000_pricing_periods.sql` is code-written and tested; migration APPLIED to production 2026-11-12 (live DB verified); admin/ + css/crm.css upload to TopHost PENDING. |
| `supabase/ops/` | Operational SQL & rollbacks: ADR-114 bounded reclaim, ADR-115 rollback, and `20261113_pricing_periods_rollback.sql` (ADR-120 rollback restoring previous `pricing_tiers` RLS policy and dropping new objects). |
| `supabase/config.toml` | Declares which functions require a verified JWT. |
| `tests/*.test.mjs` | Node contract/behavior tests (require browser JS via CommonJS shim). |
| `supabase/functions/tests/*.ts` | Deno unit tests for shared backend logic. |
| `package.json` | Scripts-only test manifest (`npm test`, `test:node`, `test:deno`); no dependencies or build step. |
| `docs/ECOVILA_PROJECT_BRIEF.md` | Authoritative business/product spec. |
| `docs/old-content-inventory.md` | Sanitized former PHP/DB content inventory and redirect-target notes. |
| `docs/production-readiness-audit.md` | Latest pre-production audit summary, commands run, blockers, and optimization paths. |
| `docs/superpowers/plans|specs/` | Historical per-step planning/design records. |

## Module loading model

Browser JS uses a UMD-style IIFE wrapper (e.g. `js/pricing.js:1`): it assigns a global
(`window.EcoVilaPricing`, `EcoVilaSupabase`, `EcoVilaCrmApp`, …) and, when `module.exports`
exists, also exports for CommonJS so `tests/*.test.mjs` can `require()` the same
file. HTML pages load scripts in dependency order via `<script>` tags (supabase-js CDN →
`supabase-config.js` → `supabase.js` → optional `tracking-config.js` /
`tracking.js` → translations and feature scripts). No bundler, no ES modules.

## Main data flow (request → render)

1. A page loads supabase-js (CDN) + `supabase-config.js` + `supabase.js`, establishing
   a browser Supabase client with the anon key.
2. Shared browser data access normally uses `js/supabase.js`
   (`fetchRooms`, `fetchPricingTiers`, `fetchHolidays`, `fetchAvailabilityBlocks`, `fetchFinancePaymentLinks`, …).
   ADR-120's `admin/js/crm-pricing.js` calls pricing RPCs and performs paginated reservation-impact
   reads directly through the client.
3. `js/pricing.js` computes billable guests and stay price client-side for display.
4. Reservation mutations (create reservation, manage details, cash extension, cancel, refund, lookup) call Edge Functions through
   `js/supabase.js`, which enforce server-side rules, talk to Maib/SMS.md/Resend, and
   write with the service-role client (`_shared/supabaseAdmin.ts`). Guest cancellation is
   also enforced by the latest `cancel_reservation_by_token` RPC for legacy token links.
5. Payment link mutations call `payment-link-admin` (Diana-only; mint, revoke, record refund) or `payment-link-public`
   (start payment attempt); provider callbacks (`maib-callback`, `maib-mia-callback`) and client polling invoke
   service-role RPCs (`claim_payment_link_attempt`, `settle_payment_link_attempt`, `revoke_payment_link`, `mark_payment_link_refunded`).
6. An accommodation move calls `reservation-accommodation-move`; the service-role-only
   `move_reservation_accommodation` RPC locks source/target state, locks previous active
   links to prevent replacement billing while provider attempts are live, moves the reservation,
   revokes any stale open bound link, and optionally inserts the new difference link in
   one transaction. The link's provider session remains lazy under step 5. Repricing while a
   difference exists is rejected by database trigger `prevent_repricing_with_accommodation_difference`.
7. Consent-gated conversion tracking stores a shared event ID and browser match
   metadata on reservation rows; `maib-callback` and `confirm-reservation-payment` emit
   server-side `Purchase` through `_shared/tracking.ts`. (Payment links emit no tracking events.)
8. CRM pages additionally authenticate via Supabase Auth (`crm-auth.js`) and gate UI by
   role (`diana` full CRUD, `angela` read-only).

## Inferred / uncertain items

- The exact `js/checkout.js` Maib rail decision (`mia` vs `card`) is read from
  `js/checkout.js:80`; the downstream Maib behavior is **inferred** from function names
  and tests, not exhaustively traced.
- `assets/logo_small.png` and the two root `*.mp4` files appear unused (no references
  found) but are owner-retained per the 2026-05-31 Step 6 decision in `docs/bugs.md`.
- The Step 14 relocation moved backend code and Node tests from the former `docs/`
  subtrees into root-level `supabase/` and `tests/`, matching Supabase CLI defaults.
- The 2026-06-01 Step 16 cleanup added the `reservation-extend-cash` Edge Function and a
  migration that removes the old UUID-only confirmation RPC signatures. Current open
  blockers are tracked in `docs/production-readiness-audit.md`, `docs/security.md`, and
  `docs/bugs.md`.
- The 2026-06-03 SEO/AEO pass keeps Romanian at `/`, adds `/ru/` and `/en/`, and
  keeps `/ro/` absent to avoid a canonicalized duplicate.
- The raw former hosting backup is local-only and ignored (`docs/old php/`,
  `Archive.zip`) because it contains retired credentials and cPanel/mail/SSL artifacts.
  Use `docs/old-content-inventory.md` for committed old-content context.
- The 2026-06-04 CRM search pass merged the staff add-reservation name into one
  `Nume/Prenume` field (split into first/last on insert) and reworked reservation
  search: tokenized + order-independent name matching, leading-zero phone
  normalization, and room-number search in the sidebar; the daily tab uses the same
  matching logic client-side. Accent-insensitive sidebar name search is backed by the
  `20260604120000` migration's `search_reservation_ids` RPC (SECURITY INVOKER, staff
  RLS applies, returns ids only).
