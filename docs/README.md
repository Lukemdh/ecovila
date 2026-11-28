# EcoVila — Developer README

EcoVila is a full-stack booking platform for a premium all-inclusive villa complex in
Orheiul Vechi, Moldova. It has two parts: a public website (`ecovila.md`) where guests
browse and book accommodation, and a staff CRM (`admin.ecovila.md`) where reservations,
pricing, photos, and daily operations are managed. The frontend is **vanilla
HTML/CSS/JS with no build step**; the backend is **Supabase** (Postgres + Auth +
Storage + RLS) with **Deno/TypeScript Edge Functions**.

> Note on layout: the deployable frontend (HTML/CSS/JS), the Supabase backend
> (`supabase/`), and the Node contract test suite (`tests/`) all live at the repository
> root. The `docs/` directory is documentation-only.

---

## Prerequisites

Verified versions present on the audit machine (2026-06-01):

| Tool | Version (verified) | Used for |
|------|--------------------|----------|
| Node.js | v24.14.1 | Running the frontend test suite (`node:test`, `.mjs`) |
| npm | 11.11.0 | Running root scripts |
| Deno | 2.6.5 | Edge Function runtime, typecheck, lint, and Deno tests |
| Supabase CLI | 2.101.0 | DB migrations and Edge Function deploy |

The root `package.json` is **scripts-only** (`npm test`, `npm run test:node`,
`npm run test:deno`) and has no dependencies, dev dependencies, build script, or npm
install step. The Supabase JS client is loaded in the browser from a CDN
(`https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2`). The Edge Functions resolve
`@supabase/supabase-js` via `npm:` through Deno's import map.

---

## Install

Nothing to install for the frontend — it is static files served directly. The root
`package.json` only documents test scripts; do not run `npm install` for normal local
work.

For the backend you need the Deno and Supabase CLI tools above. Edge Function
dependencies are resolved on demand by Deno (no vendoring committed).

---

## Environment setup

Frontend public config lives in `js/supabase-config.js` (committed): the Supabase
project URL and the **anon** JWT. The anon key is public by design (RLS enforces
access control) and is safe to commit.

The Edge Functions require server-side secrets, set as **Supabase Edge Function
secrets** (never committed, no `.env` in the repo). The committed root `.env.example`
lists the canonical names only, with blank values, so deployers can copy the shape
without exposing credentials. Canonical environment variable **names**:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (alias accepted: `SERVICE_ROLE_KEY`)
- `ECOVILA_CRON_SECRET` — shared secret for cron-triggered functions (`x-ecovila-secret` header or bearer)
- `ECOVILA_SITE_URL` (alias accepted: `SITE_URL`) — defaults to `https://ecovila.md`
- `ECOVILA_ALLOWED_ORIGINS` (optional, comma-separated) — CORS origin allowlist override; defaults to `https://ecovila.md`, `https://www.ecovila.md`, `https://admin.ecovila.md`, `null`, `http://localhost:3000`, `http://localhost:5173`, `http://127.0.0.1:3000`, and `http://127.0.0.1:5173`
- `ECOVILA_ALERT_EMAIL` — operational staff alerts (ADR-088) and the fallback recipient for guest flag alerts
- `ECOVILA_GUEST_FLAG_EMAIL` (optional) — recipient for the returning-guest alert (ADR-111); falls back to `ECOVILA_ALERT_EMAIL`. With NEITHER set, `send-guest-flag-alerts` logs and returns without reserving a notification event, so a later fix still delivers
- `SMSMD_API_TOKEN`, `SMSMD_FROM`, `SMSMD_API_URL` (URL optional; defaults to `https://api.sms.md/v1/send`)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_API_URL` (URL optional; defaults to `https://api.resend.com/emails`)
- `MAIB_CLIENT_ID`, `MAIB_CLIENT_SECRET`, `MAIB_SIGNATURE_KEY`, `MAIB_BASE_URL`
- `MAIB_CALLBACK_URL` (optional; otherwise derived from `SUPABASE_URL` + `/functions/v1/maib-callback`)
- `META_PIXEL_ID`, `META_CAPI_ACCESS_TOKEN`, `META_GRAPH_API_VERSION` (optional; server-side Meta CAPI)
- `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_ACCESS_TOKEN`, `GOOGLE_ADS_CUSTOMER_ID`,
  `GOOGLE_ADS_PURCHASE_CONVERSION_ACTION_ID`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`,
  `GOOGLE_ADS_API_VERSION` (optional; server-side Google Ads conversion upload)

---

## Run / develop

The public site and CRM are plain static files. Serve the repository root with any
static file server and open the pages, e.g.:

```sh
# from the repository root — any static server works
python3 -m http.server 8080
# then open http://localhost:8080/          (Romanian landing page)
#            http://localhost:8080/ru/      (Russian landing page)
#            http://localhost:8080/en/      (English landing page)
#            http://localhost:8080/rezervari.html (booking)
#            http://localhost:8080/admin/      (CRM login)
```

Key pages: `index.html` (Romanian canonical homepage at `/`), `ru/index.html`,
`en/index.html`, `site.html` (legacy transition source redirected by `.htaccess`),
`rezervari.html` (booking), `checkout.html`, `confirmare.html`, `anulare.html`,
`plata.html` (standalone or reservation-difference payment link at
`plata.html?p=<uuid>`),
`politica-confidentialitate.html`, `termeni-conditii.html`, `admin/index.html`
(CRM login), `admin/dashboard.html` (CRM).

Local recovery material from the former PHP site is intentionally not committed:
`Archive.zip` and `docs/old php/` are ignored because the raw hosting backup contains
retired credentials and server artifacts. Committed old-content context lives in
`docs/old-content-inventory.md`.

---

## Build

There is **no build step** for the frontend. Files are deployed as-is to static
hosting (tophost.md, shared cPanel — no Node.js runtime). Edge Functions are deployed
through the Supabase CLI; they are not bundled locally.

---

## Test

One canonical command runs both suites from the repository root:

```sh
npm test
# → 544 Node + 232 Deno tests, all passing (2026-11-12); the opt-in PGlite SQL suite is separate.
```

The suites can also be run independently.

**Frontend / contract tests (Node):**
```sh
# from the repository root
npm run test:node
# equivalent: node --test 'tests/**/*.test.mjs'
# → 544 tests, all passing
```

**Edge Function tests (Deno):**
```sh
npm run test:deno
# equivalent: cd supabase/functions && deno task test
# → 232 tests, all passing (2026-09-30)
```

The task runs `deno test --allow-env --allow-read=../migrations tests`;
backend test files are named `*.test.ts` so Deno discovers them from the `tests`
directory.
As of B-49 (2026-09-30), nothing a Deno test imports opens a listener, so several runs can execute at once on one machine. The task grants no network permission, so a test that opens a listener or reaches the network fails on every run.

**SQL / ADR-120 pricing periods suite (PGlite):**
```sh
# Opt-in SQL suite for ADR-120 pricing periods (isolated PGlite harness; not run by default npm test):
PGLITE_MODULE=<path to @electric-sql/pglite dist/index.js> node --test tests/sql/pricing-periods.sql-test.mjs
```
16 scenarios, all passing. Runs only when `PGLITE_MODULE` points to a PGlite ESM entrypoint (skipped cleanly otherwise; intentionally not matched by the default `tests/**/*.test.mjs` glob). Harness initializes isolated DB roles, applies migration `20261113120000_pricing_periods.sql`, tests rollback `20261113_pricing_periods_rollback.sql`, divergence checks, and compares quotes directly against the real booking engine `js/pricing.js`.

**Typecheck (Deno):**
```sh
cd supabase/functions
deno check $(find . -name '*.ts' -not -path './tests/*')
# → 5 known type errors, all in backfill-review-requests/index.ts (B-48, open)
```

Everything else type-checks, including `deno check tests/*.ts`.

**Lint (Deno):**
```sh
cd supabase/functions
deno lint
# → passes, no problems
```

**Format (Deno):**
```sh
cd supabase/functions
deno fmt --check
# -> passes
```

There is no linter or typechecker configured for the browser JS.

**Dependency/security audit notes:**
```sh
cd supabase/functions && deno outdated
# 2026-06-01: @supabase/supabase-js current 2.105.3, latest 2.106.2

npm audit --omit=dev --audit-level=moderate
# not available: npm returns ENOLOCK because the repo intentionally has no lockfile
```

See `docs/production-readiness-audit.md` for the full pre-production scan.

---

## Deployment

### 2026-11-13 ADR-120 pricing periods rollout

**Status:** code written; migration APPLIED to production 2026-11-12 23:03 (Chisinau) after the owner's go-ahead, recorded with `migration repair` (live DB verified: 126 price rows unchanged, 7 periods, revision 1, no divergence, public reads and quotes unchanged, anon writes refused); admin/ + css/crm.css upload to TopHost PENDING (6 files differ from live: admin/dashboard.html, admin/index.html, admin/js/crm-app.js, admin/js/crm-dashboard.js, admin/js/crm-pricing.js, css/crm.css). Until it lands, the old CRM price editor cannot save (safe refusal).

**Deploy order:**
1. Owner sign-off.
2. Run the production dry run (migration inside a rolled-back transaction, then snapshot/dry-run/apply as `diana`, and refusals for `angela`, `spa`, and direct writes) — done 2026-11-12, passed, production verified unchanged.
3. Apply migration `supabase/migrations/20261113120000_pricing_periods.sql` in one transaction outside business hours:
   ```sh
   supabase db query --linked -f supabase/migrations/20261113120000_pricing_periods.sql
   supabase migration repair --status applied 20261113120000 --linked
   ```
   ⚠️ **Never run `supabase db push`** (ADR-023).
4. Upload static assets to TopHost: `css/crm.css` and `admin/` (assets before HTML, stamped `?v=2026111301`). Note: this upload also ships the pending ADR-119 SPA CRM frontend (`?v=2026111001` changes rolled into this version). Public pages remain untouched.
5. Diana reloads the CRM and performs smoke test with a dry run only.
6. **Manual SQL rule:** manual SQL must never write `pricing_tiers` directly anymore (the divergence guard blocks CRM saves until resynced); to change prices by hand, insert/update periods and recompile as postgres.

### 2026-09-29 performance batch (ADR-114/115/116)

**Status:** Fully live in production (2026-09-30).

1. **DONE (LIVE 2026-09-30):** Run `supabase/ops/20260929_reclaim_bookkeeping_tables.sql` preflights 0a–0e, Block 1, check 3a, Block 2, then checks 3a/3b/3c (09:33–09:43 Europe/Chisinau, commit `4d5b018` on main).
2. **DONE (LIVE 2026-09-30):** Apply `supabase/migrations/20260929120000_bookkeeping_table_maintenance.sql` using `supabase db query --linked -f supabase/migrations/20260929120000_bookkeeping_table_maintenance.sql` and `supabase migration repair --status applied 20260929120000 --linked`. Jobs 12, 13, 14 active; ecovila-review-backfill removed. First scheduled vacuum ran 07:07 UTC; daily prune/vacuum of cron history first runs 03:17 / 03:27 UTC on 2026-10-01.
3. **DONE (LIVE 2026-09-30 at 09:54 Europe/Chisinau):** Apply `supabase/migrations/20260929130000_rls_role_helper_initplan.sql` using `supabase db query --linked -f` and `supabase migration repair --status applied 20260929130000 --linked`. Confirmed the same 32 policies exist, the 29 public ones now evaluate the helper once per statement (InitPlan) and the 3 `storage.objects` policies are unchanged; per-role probes verified.
4. **DONE (LIVE 2026-09-30, content-verified):** Upload `dist/tophost` (`?v=2026092901`) to TopHost manually, then content-verify on the live host with a cache-buster.
5. Remeasure a cold CRM calendar page and disk read latency.

The 2026-09-28/29 read-only audit and rollback details are in ADR-114/115/116 and `docs/production-readiness-audit.md`.

> **2026-08-27 ADR-106/ADR-107 rollout gate — DONE (FULLY LIVE 2026-08-27; kept for the
> record):** standalone payment links and reservation-bound accommodation-difference
> links were built and green locally, and this gate was executed on 2026-08-27 (see
> their deploy status in `docs/decisions.md`). Migration
> `20260826120000_payment_links.sql` is a hard prerequisite and must be applied first,
> followed by `20260827120000_payment_link_reservation_binding.sql`; then deploy, in
> this rollout, `payment-link-admin`, `payment-link-public`, `maib-callback`,
> `maib-mia-callback`, `reservation-accommodation-move`,
> `reservation-change-create`, and `reservation-cancel`; finally upload the regenerated
> `dist/tophost/` bundle carrying asset token `?v=2026082702`. That upload also lands
> the still-pending ADR-105 frontend. **Do not set
> `ECOVILA_REFUND_COMMISSION_BPS` for this rollout.**

> 2026-06-11 production-readiness status: the Critical payment-flow findings
> (S-13/S-14/S-15, B-23..B-25) are fixed and **deployed to production** (migration +
> Edge Functions, verified live). The updated static site bundle in `dist/tophost/`
> still needs to be uploaded to TopHost. Remaining open items before/at launch:
> S-12 (High, SMS PII in URL), S-9/S-10 (Medium), B-10/B-11/B-12/B-13 — fix or get
> explicit owner acceptance. See the root `bugs.md` for the full 2026-06-11 fix log.

- **Frontend:** prepare the static upload folder with `npm run prepare:tophost`,
  then upload the contents of `dist/tophost/` to the tophost.md document root
  (usually `public_html`). This is a packaging step only: there is still no build
  and no server runtime. The script excludes project internals such as `docs/`,
  `tests/`, `supabase/`, and `.env`, removes stale files from `dist/tophost/`, and
  normalizes cPanel-safe permissions (`755` for directories, `644` for files).
  If files were already uploaded with restrictive permissions, fix them on the
  host with:
  ```sh
  find public_html -type d -exec chmod 755 {} \;
  find public_html -type f -exec chmod 644 {} \;
  ```
  (Brief Step 12 — not yet performed.)
  The upload includes `/`, `/ru/`, `/en/`, `robots.txt`, `sitemap.xml`, `llms.txt`,
  and `.htaccess`; `site.html` is not shipped as a duplicate production page and is
  redirected to `/` by the legacy map.
- **Database:** ⚠️ **never run a plain `supabase db push` against the production
  project** — the remote migration history uses different version IDs than the local
  files, so a push would re-run the foundation seed upserts and overwrite live
  `pricing_tiers` / reset `rooms.is_active` (ADR-023 in `docs/decisions.md`). Apply new
  migrations individually (management API query endpoint or psql) and record them in
  `supabase_migrations.schema_migrations`, or first reconcile history with
  `supabase migration repair`. B-11 also remains open: the Maib cleanup migrations call
  `cron.schedule`, but the migration set does not enable `pg_cron`.
- **Edge Functions:** deploy with the Supabase CLI from the repo root
  (`supabase functions deploy <name>`) per `supabase/config.toml` (which sets
  per-function `verify_jwt`). Set all Edge Function secrets listed above before invoking
  payment/notification/tracking functions. `create-reservation` enforces server-side
  price recomputation (`_shared/pricingGuard.ts`): after any change to `js/pricing.js`,
  copy it to `supabase/functions/_shared/pricing.js` (byte-identity is test-enforced),
  redeploy `create-reservation`, and promptly upload the static site so client quotes
  and the server guard stay in agreement.
  `reservation-accommodation-move` is Diana-only and must remain `verify_jwt = true`;
  it moves the locked reservation row and optionally inserts its bound payment link in
  one database transaction, then sends the opt-in SMS best-effort after commit.
- **Cron:** schedule `expire-cash-reservations` and `send-reminders` (and the Maib
  session-expiry cron added by migration) passing `ECOVILA_CRON_SECRET`. Both expect a
  frequent (~1-minute) cadence: the cash-expiry warning window is ~2 minutes wide, and
  `send-reminders` self-gates the daily arrival reminder to 10:00–21:00 Europe/Chisinau
  (`_shared/reminders.ts`) so guests are not messaged overnight. Each
  `expire-cash-reservations` run also retries failed payment-confirmation and cash-expiry
  notifications (`_shared/notificationRetries.ts`, ADR-122).

See `docs/superpowers/plans/` and `docs/ECOVILA_PROJECT_BRIEF.md` for the
production rollout checklists (Steps 10–12).
