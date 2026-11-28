# plan.md — EcoVila Cleanup Plan

This is the single source of truth for the cleanup. It is executed by an AI agent **one
step at a time**, across many sessions. Each step is sized for one focused session and
assumes the agent remembers nothing from prior sessions.

---

## (A) HOW TO USE THIS PLAN — read every session

1. Read `docs/AGENTS.md` and **this entire file** before doing anything.
2. Find the **first step in section (E) whose Status is not DONE**. That is the ONLY
   step you work on this session.
3. Read that step's **Required reading** before touching code.
4. Do the step's **Actions**. Run its **Verification**. The step is **not done** until
   verification passes.
5. Apply the **Definition of Done** in section (C): review/update every doc file.
6. Commit (docs + code together). Set the step's **Status: DONE**, update the **Progress
   Tracker** (D), and append a **Session Log** entry (F). Then stop.

Do not skip ahead, do not batch steps, do not start a step whose dependencies aren't DONE.

---

## (B) DOCUMENT MAP — what each doc is for, and when to update it

| Doc | Purpose | Update when |
|-----|---------|-------------|
| `docs/AGENTS.md` | Standing agent rules + Definition of Done | the workflow itself changes |
| `docs/plan.md` (this) | The cleanup plan & next-step pointer | every session |
| `docs/README.md` | Install/run/test/deploy + env names | commands, tooling, or env change |
| `docs/project-overview.md` | Product, features, domain, architecture | product/architecture changes |
| `docs/project-structure.md` | File/dir map + data flow | files added/moved/removed |
| `docs/project-history.md` | Running historical log | every session (append) |
| `docs/production-readiness-audit.md` | Latest pre-production scan + blockers | broad audit or production-readiness scan |
| `docs/security.md` | Security posture/findings log | security posture changes |
| `docs/bugs.md` | Known-bug log | a bug is found or its status changes |
| `docs/decisions.md` | Architectural decision log | a decision is made |
| `docs/conventions.md` | Coding standards actually followed | a pattern/standard changes |

**These docs are interrelated and MUST be kept mutually consistent.** If you change a
fact (path, command, env var, behavior) in one doc, grep the others for the same fact
and update them too.

---

## (C) DEFINITION OF DONE (the doc-update law) — NON-NEGOTIABLE

A step is **NOT complete** until you have reviewed and, where affected, UPDATED every one
of these files:

- `docs/README.md`
- `docs/project-overview.md`
- `docs/project-structure.md`
- `docs/project-history.md`   (append what changed this session)
- `docs/production-readiness-audit.md` (update when an audit/readiness scan changes)
- `docs/security.md`          (update if security posture changed)
- `docs/bugs.md`              (update status of any bug touched)
- `docs/decisions.md`         (log any decision made)
- `docs/conventions.md`       (update if a pattern/standard changed)
- `docs/plan.md`              (set step Status, update the progress tracker, append session log)

Agents tend to skip this. It is mandatory. If a doc was genuinely unaffected, explicitly
note in the session log that you checked it and it needed no change. Then commit the docs
together with the code change for that step.

---

## (D) PROGRESS TRACKER

**CURRENT STEP → 17**

| Step | Title | Risk | Status |
|------|-------|------|--------|
| 1 | Add `.env.example` (secret names only) | Low | DONE |
| 2 | Fix Deno test discovery so the test task runs the tests | Low | DONE |
| 3 | Document/enable a one-command test runner | Low | DONE |
| 4 | Fix `require-await` lint violations | Low | DONE |
| 5 | Fix `no-import-prefix` lint violation | Low | DONE |
| 6 | Resolve orphaned media owner decision | Low | DONE |
| 7 | Remove hardcoded placeholder phone defaults | Low–Med | DONE |
| 8 | Type cleanup: `_shared/` `any` → real types | Low | DONE |
| 9 | Type cleanup: reservation lookup/manage/cancel functions | Low | DONE |
| 10 | Type cleanup: Maib functions (`maib-*`) | Low | DONE |
| 11 | Type cleanup: remaining functions | Low | DONE |
| 12 | Harden CORS allowlist across all Edge Functions | Medium | DONE |
| 13 | Defense-in-depth for `requireStaffRole` | Medium | DONE |
| 14 | Relocate backend/tests out of `docs/` — owner-gated | High | DONE |
| 15 | Harden CRM rendering against stored XSS | High | DONE |
| 16 | Replace legacy UUID-only guest confirmation actions | High | DONE |
| 17 | Harden Supabase RPC/token/migration posture | Medium | TODO |
| 18 | Production dependency, asset, and ops gates | Medium | TODO |
| 19 | Fix CRM daily confirmed-only filtering | Low-Med | DONE |
| 20 | Fix SMS provider URL-query PII | High | TODO |

Statuses: TODO | IN PROGRESS | DONE.

---

## (E) THE STEPS

> Every step lists its own Required reading and file scope so you can load only what you
> need. Run the listed Verification from the repository root unless told otherwise.

---

### STEP 1 — Add `.env.example` (secret names only)
- Status: DONE
- Goal: Provide a committed `.env.example` listing required Edge Function secret **names**
  (no values), so deployers know what to set.
- Depends on: none | Why now: lowest risk, no application code, unblocks onboarding.
- Required reading before starting: `docs/AGENTS.md`, `docs/plan.md`, `docs/README.md`
  (env section), `supabase/functions/_shared/env.ts`,
  `supabase/functions/_shared/providers.ts`,
  `supabase/functions/_shared/maib.ts`,
  `supabase/functions/_shared/supabaseAdmin.ts`.
- In scope: new file `.env.example` at repo root; `.gitignore` already allows it
  (`!.env.example`).
- Out of scope: any `.js`/`.ts` change; do not put real values anywhere.
- Actions:
  1. Confirm the secret names by grepping: `grep -rnE "requiredEnv|optionalEnv" supabase/functions --include='*.ts'`.
  2. Create `.env.example` with one `NAME=` per required secret and a comment per group
     (Supabase, cron/site, SMS.md, Resend, Maib). Names only — leave values blank.
  3. Verify `.gitignore` does not exclude it (`!.env.example` is present).
- Verification:
  - `git check-ignore .env.example` returns nothing (file is trackable).
  - `node --test 'tests/**/*.test.mjs'` → 166 passing (unchanged).
  - Manual: every name in `.env.example` matches a name read in code; no secret values.
- Docs to update on completion: `README.md` (point env section at `.env.example`),
  `security.md` (mark S-4 addressed), `project-structure.md` (new root file),
  `project-history.md` (append), `plan.md` (status+tracker+log). Check `bugs.md`
  (B-4 is the test-runner issue and remains open), `decisions.md`, `conventions.md`,
  and `project-overview.md` and note no change.
- Suggested commit message: `docs: add .env.example with required secret names`

---

### STEP 2 — Fix Deno test discovery so the test task runs the tests
- Status: DONE
- Goal: Make `deno task test` actually execute the 32 backend tests (currently it finds 0).
- Depends on: none | Why now: gives later steps a trustworthy backend verification command.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/bugs.md` (B-1),
  `supabase/functions/deno.json`, the three files in
  `supabase/functions/tests/` (`maib.test.ts`, `reservation-manage.test.ts`,
  `reservations.test.ts`), and any file that imports them (none expected).
- In scope: rename the three test files to `*.test.ts`, OR change the `deno.json` `test`
  task to list them / use a matching glob. Prefer renaming to `*.test.ts` (matches Deno's
  default discovery and the frontend `*.test.mjs` convention).
- Out of scope: changing test contents/assertions; touching non-test code.
- Actions:
  1. `git mv` each `tests/<name>-test.ts` → `tests/<name>.test.ts` (if renaming).
  2. Confirm no import path references the old names (`grep -rn "\-test.ts" supabase`).
  3. Leave `deno.json` task as `deno test --allow-env --allow-net tests` (now discoverable),
     or update it explicitly if you chose not to rename.
- Verification:
  - `cd supabase/functions && deno test --allow-env --allow-net tests` → **32 passed**
    (no "No test modules found").
  - `node --test 'tests/**/*.test.mjs'` → 166 passing (unchanged).
- Docs to update: `README.md` (test section — `deno task test` now works; remove the
  explicit-path workaround note), `bugs.md` (B-1 → Fixed), `conventions.md` (test naming),
  `project-structure.md` (renamed test files), `project-history.md`, `plan.md`, and the
  Node contract test that asserts backend test files exist. Check the rest.
- Suggested commit message: `fix: make deno test task discover the edge function tests`

---

### STEP 3 — Document/enable a one-command test runner
- Status: DONE
- Goal: Provide one obvious way to run both suites, and decide whether a minimal
  `package.json` should exist (no deps) purely for `test` scripts.
- Depends on: STEP 2 | Why now: after discovery is fixed, lock in the canonical commands.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/README.md` (test section),
  `docs/decisions.md` (open question on `package.json`), `.claude/settings.local.json`.
- In scope: EITHER add a minimal root `package.json` with `"test"` /
  `"test:deno"` scripts (no dependencies), OR a short `docs/README.md`-referenced
  shell snippet. Log the choice as an ADR.
- Out of scope: adding any runtime dependency, bundler, or build step (forbidden by
  ADR-001 unless a new ADR overrides it).
- Actions:
  1. Decide package.json-vs-docs; record in `docs/decisions.md`.
  2. Implement the chosen option (scripts only; no `dependencies`).
  3. Ensure both commands run from the repo root.
- Verification:
  - The documented command runs both suites green: `npm test` → 171 Node + 32 Deno.
- Docs to update: `README.md`, `decisions.md` (resolve the open question), `bugs.md`
  (B-4 → Fixed/closed), `conventions.md` if scripts are added, `project-history.md`,
  `plan.md`. Check the rest.
- Suggested commit message: `chore: provide a single documented test runner`

---

### STEP 4 — Fix `require-await` lint violations
- Status: DONE
- Goal: Resolve the 4 `require-await` lint errors without changing behavior.
- Depends on: STEP 2 | Why now: trivial, isolated, improves lint baseline early.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/conventions.md` (Edge
  Functions), `supabase/functions/_shared/providers.ts` (`sendSms`, `sendEmail`),
  `supabase/functions/_shared/reservationManage.ts` (`hashManageToken`,
  `hashLookupCode`), and their call sites
  (`grep -rn "sendSms\|sendEmail\|hashManageToken\|hashLookupCode" supabase/functions`).
- In scope: those two `_shared` files and only what's needed to keep call sites correct.
- Out of scope: behavioral changes; the `any` cleanup (separate steps).
- Actions:
  1. For each flagged function, either remove `async` (and adjust callers if they relied
     on a returned Promise) or introduce a genuine `await`. Choose the option that keeps
     callers working unchanged (callers likely already `await`; keeping `async` but
     making the body actually async, or returning the value directly, both work — pick the
     minimal change that satisfies lint and keeps tests green).
- Verification:
  - `cd supabase/functions && deno lint` → the 4 `require-await` errors are gone
    (88 unrelated lint findings remain for later steps).
  - `cd supabase/functions && deno check $(find . -name '*.ts' -not -path './tests/*' | tr '\n' ' ')` → passes.
  - `deno test --allow-env --allow-net tests` → 32 passing.
  - `node --test 'tests/**/*.test.mjs'` → 171 passing.
- Docs to update: `bugs.md` (B-5 partial), `conventions.md` if guidance changes,
  `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `fix: resolve deno require-await lint warnings`

---

### STEP 5 — Fix `no-import-prefix` lint violation
- Status: DONE
- Goal: Remove the inline `npm:`/`jsr:`/`https:` import-prefix lint error.
- Depends on: STEP 2 | Why now: trivial config fix, no runtime impact expected.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`,
  `supabase/functions/deno.json`, `supabase/functions/import_map.json`,
  the function files that import `@supabase/supabase-js`
  (`grep -rn "@supabase/supabase-js" supabase/functions`).
- In scope: `deno.json` / `import_map.json` import wiring.
- Out of scope: changing the supabase-js major version; function logic.
- Actions:
  1. Identify the offending inline prefix flagged by `deno lint`.
  2. Move the dependency mapping to the import map / proper `imports` form so the lint
     rule passes, keeping the resolved version identical.
- Completion note: the actual `no-import-prefix` finding was the inline
  `https://deno.land/std@0.224.0/assert/mod.ts` import in
  `supabase/functions/tests/maib.test.ts` (inferred from `deno lint` output), not
  the already mapped `@supabase/supabase-js` import.
- Verification:
  - `cd supabase/functions && deno lint` → `no-import-prefix` error gone.
  - `deno check` (as in STEP 4) → passes; `deno test … tests` → 32 passing.
- Docs to update: `bugs.md` (B-5 partial), `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `fix: resolve deno no-import-prefix lint warning`

---

### STEP 6 — Resolve orphaned media owner decision
- Status: DONE
- Goal: Decide whether to remove unreferenced large binaries and the unused logo to slim
  the repo.
- Depends on: none | Why now: low risk once confirmed; do not delete ambiguous files
  without owner confirmation (AGENTS safety rule).
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/bugs.md` (B-2, B-3).
- In scope: `ecovilavideo.mp4`, `ecovilavideo-web.mp4`, `assets/logo_small.png`.
- Out of scope: `assets/videos/ecovila-hero.mp4` (in use), any history rewrite.
- Actions:
  1. Re-confirm zero references: `grep -rn "ecovilavideo" *.html admin/*.html js/*.js`
     and `grep -rn "logo_small" . --include='*.html' --include='*.js' --include='*.css'`.
  2. **Flag to the human and get confirmation** that these are removable.
  3. On confirmation, `git rm` the files (working-tree removal only; no history rewrite
     unless explicitly approved).
- Completion note: owner explicitly declined removal, so the files were kept and B-2/B-3
  were marked Accepted instead of Fixed.
- Verification:
  - Both greps return no references.
  - `node --test 'tests/**/*.test.mjs'` → 171 passing.
  - Manual: `site.html` still loads `assets/videos/ecovila-hero.mp4`.
- Docs to update: `project-structure.md` (drop the removed entries if removed, or mark
  owner-retained if kept), `bugs.md` (B-2/B-3 → Fixed or Accepted),
  `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `docs: record owner decision for unreferenced media`

---

### STEP 7 — Remove hardcoded placeholder phone defaults
- Status: DONE
- Goal: Stop silently substituting fake phone numbers for reservations.
- Depends on: none | Why now: small, security-adjacent (S-5), independent.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/security.md` (S-5),
  `admin/js/crm-sidebar.js` (around line 205), `js/checkout.js` (around line 432), and
  the server-side validation in `supabase/functions/_shared/reservations.ts`
  (`buildReservationRows`).
- In scope: the two placeholder defaults; minimal validation messaging.
- Out of scope: redesigning the phone-entry UX; international-phone parsing logic.
- Actions:
  1. Replace `'+37300000000'` (crm-sidebar) and the `'+373'` silent default (checkout)
     with proper required-field handling (block submit / surface an error) rather than a
     fabricated number. Keep `+373` only as a non-committal input *placeholder attribute*
     if desired, never as a stored value.
- Completion note: also converted the CRM search phone prefix to placeholder-only for
  consistency, although it was not a stored reservation value.
- Verification:
  - `node --test 'tests/**/*.test.mjs'` → 171 passing (update a contract test only
    if it explicitly asserts the old default; record any such change).
  - Manual: submitting checkout/CRM-add with an empty phone is rejected, not silently
    filled.
- Docs to update: `security.md` (S-5 → Fixed), `conventions.md` (no fabricated defaults),
  `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `fix: stop substituting placeholder phone numbers`

---

### STEP 8 — Type cleanup: `_shared/` `any` → real types
- Status: DONE
- Goal: Remove `no-explicit-any` in the shared backend modules (~17 across
  notifications/reservations/maib/reservationManage).
- Depends on: STEP 2 | Why now: shared types first so per-function steps reuse them.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/conventions.md`,
  `supabase/functions/_shared/notifications.ts`,
  `supabase/functions/_shared/reservations.ts`,
  `supabase/functions/_shared/maib.ts`,
  `supabase/functions/_shared/reservationManage.ts`,
  `supabase/functions/_shared/supabaseAdmin.ts` (for the client type).
- In scope: only those `_shared` files. Introduce a shared `SupabaseClient` type alias
  (e.g. from `supabaseAdmin.ts`) to replace `client: any`.
- Out of scope: per-function entrypoints (STEPs 9–11); behavior changes.
- Actions:
  1. Replace each `any` with a precise type (`SupabaseClient`, generated row types, or
     `unknown` + narrowing). Prefer a single exported client type reused everywhere.
- Verification:
  - `cd supabase/functions && deno check $(find . -name '*.ts' -not -path './tests/*' | tr '\n' ' ')` → passes.
  - `deno lint` → no `no-explicit-any` remaining **in `_shared/`** (count drops by the
    `_shared` total).
  - `deno test --allow-env --allow-net tests` → 32 passing.
- Docs to update: `bugs.md` (B-5 progress), `conventions.md` (shared client type),
  `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `refactor: type shared edge function helpers (remove any)`

---

### STEP 9 — Type cleanup: reservation lookup/manage/cancel functions
- Status: DONE
- Goal: Remove `any` in `reservation-lookup-start`, `reservation-lookup-verify`,
  `reservation-manage-details`, `reservation-cancel` (~21).
- Depends on: STEP 8 | Why now: reuses the shared client type from STEP 8.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/conventions.md`, the four
  `index.ts` files under those function dirs, and `_shared/reservationManage.ts`.
- In scope: those four `index.ts` files only.
- Out of scope: other functions; behavior changes.
- Actions: replace each `any` with the shared type / row types / `unknown` + narrowing.
- Verification:
  - `deno check` (full, as above) → passes.
  - `deno lint` → no `no-explicit-any` in these four files.
  - `deno test --allow-env --allow-net tests` → 32 passing.
- Docs to update: `bugs.md` (B-5 progress), `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `refactor: type reservation lookup/manage functions`

---

### STEP 10 — Type cleanup: Maib functions (`maib-*`)
- Status: DONE
- Goal: Remove `any` in `maib-callback` (17) and `maib-create-payment` (11).
- Depends on: STEP 8 | Why now: groups the highest-density payment files together.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/conventions.md`,
  `maib-callback/index.ts`, `maib-create-payment/index.ts`, and `_shared/maib.ts`.
- In scope: those two `index.ts` files only. (`maib-refund`'s previous lone `any` was
  removed by the 2026-05-31 off-plan cancellation policy fix.)
- Out of scope: signature/verification logic changes (S-1/S-2 are separate steps).
- Actions: replace each `any` with precise types for Maib payloads/DB rows.
- Verification:
  - `deno check` (full) → passes; `deno lint` → no `no-explicit-any` in
    `maib-callback` / `maib-create-payment`; `deno test … tests` → 32 passing
    (Maib tests still green).
- Docs to update: `bugs.md` (B-5 progress), `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `refactor: type maib edge functions (remove any)`

---

### STEP 11 — Type cleanup: remaining functions
- Status: DONE
- Goal: Remove the last `any` in `confirm-reservation-payment` (7),
  `expire-cash-reservations` (8), `send-reminders` (5), `create-reservation` (1).
- Depends on: STEP 8 | Why now: clears the remaining lint debt so `deno lint` is clean.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/conventions.md`, those four
  `index.ts` files, `_shared/notifications.ts`.
- In scope: those four `index.ts` files only.
- Out of scope: behavior changes.
- Actions: replace each `any` with precise types.
- Verification:
  - `deno check` (full) → passes.
  - `cd supabase/functions && deno lint` → **0 problems** (assuming STEPs 4,5,8–10
    done).
  - `deno test … tests` → 32 passing; `node --test 'tests/**/*.test.mjs'` → 171.
- Docs to update: `bugs.md` (B-5 → Fixed/closed once lint is clean), `conventions.md`
  (drop the "lint debt" note), `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `refactor: type remaining edge functions; deno lint clean`

---

### STEP 12 — Harden CORS allowlist across all Edge Functions
- Status: DONE
- Goal: Restrict `Access-Control-Allow-Origin` to the known EcoVila origins on every
  function, not just `maib-create-payment` (S-1).
- Depends on: STEPs 8–11 (codebase well-typed/understood) | Why now: behavior-affecting;
  do it once functions are well understood and tests are reliable.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/security.md` (S-1),
  `supabase/functions/_shared/cors.ts`,
  `supabase/functions/maib-create-payment/index.ts` (reference allowlist), and every
  function `index.ts` (to thread the allowlist through `handleCors`/`withCors`).
- In scope: `_shared/cors.ts` and each function's CORS call sites.
- Out of scope: auth/signature logic; CORS for `maib-callback` if cross-origin browser
  access is not used there (server-to-server callbacks don't need permissive CORS — keep
  it minimal/closed).
- Actions:
  1. Centralize the allowlist in `_shared/cors.ts` behind an env var
     (e.g. `ECOVILA_ALLOWED_ORIGINS`, comma-separated) with the current hardcoded list as
     the default.
  2. Make functions default to the allowlist instead of `*`.
  3. Keep `OPTIONS` preflight working for legitimate origins.
- Verification:
  - `deno check` / `deno lint` clean; `deno test … tests` → 35 passing.
  - Manual/local: a request with `Origin: https://ecovila.md` gets that origin echoed; an
    unknown origin does not receive a permissive `*`.
  - **Smoke-test the live booking/checkout/CRM flows in a browser** (this is the highest
    regression risk — a wrong allowlist breaks the site).
- Docs to update: `security.md` (S-1 → Fixed), `decisions.md` (ADR for the env-driven
  allowlist), `conventions.md` (CORS rule), `README.md` (new env var name),
  `.env.example` (add the name), `project-history.md`, `plan.md`. Check the rest.
- Suggested commit message: `fix: restrict edge function CORS to known origins`

---

### STEP 13 — Defense-in-depth for `requireStaffRole`
- Status: DONE
- Goal: Make role gating robust even if a function's `verify_jwt` were ever disabled (S-2).
- Depends on: STEPs 8–11 | Why now: security hardening, best done with typed, understood code.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/security.md` (S-2),
  `supabase/functions/_shared/http.ts` (`requireStaffRole`, `verifyStaffJwt`),
  `supabase/config.toml` (which functions set `verify_jwt`), and the staff functions
  that call `requireStaffRole`.
- In scope: `_shared/http.ts` and a guard/assertion or JWKS verification.
- Out of scope: changing role semantics; CRM auth UI.
- Actions:
  1. Either verify the JWT signature against the project JWKS inside `requireStaffRole`,
     OR add an explicit invariant (and documented assertion/test) that every caller runs
     with `verify_jwt = true` per `config.toml`. Prefer real verification if feasible
     without heavy deps.
- Completion note: implemented real verification through Supabase Auth (`auth.getUser`)
  using the existing Supabase JS dependency instead of adding a JWT library; the former
  local payload parser was removed.
- Verification:
  - `deno check` / `deno lint` clean; `deno test … tests` → 36 passing; add/adjust a Deno
    test asserting unauthorized/forged-role requests are rejected.
- Docs to update: `security.md` (S-2 → Fixed), `decisions.md` (ADR), `conventions.md`
  (auth rule), `README.md` / `.env.example` (`SUPABASE_ANON_KEY` for Auth validation),
  `project-structure.md`, `project-overview.md`, `project-history.md`, `plan.md`. Check
  `bugs.md` with no change needed.
- Suggested commit message: `fix: harden staff-role authorization in edge functions`

---

### STEP 14 — Relocate backend/tests out of `docs/` — owner-gated, HIGH RISK
- Status: DONE
- Goal: Move the Supabase workspace and Node test suite from their former documentation
  subdirectories to root-level `supabase/` and `tests/` to match Supabase CLI
  conventions (B-6), after owner approval.
- Depends on: STEPs 1–13 | Why now: highest blast radius (touches every test path, the
  CLI workflow, and many contract tests); do it last when everything else is stable.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/bugs.md` (B-6),
  `docs/decisions.md` (open question), every Node `tests/*.test.mjs` file (for
  `require('../js/…')` relative paths), `supabase/config.toml`, and CI/deploy notes in
  `docs/README.md`.
- In scope: moving the two trees and fixing ALL path references (test `require` paths,
  Supabase CLI config, the documented test commands, any plan/spec references).
- Out of scope: changing test logic or function behavior.
- Actions:
  1. **Get explicit owner confirmation** that this move is wanted (it is a structural
     decision, formerly Unknown). Record the decision in `docs/decisions.md`.
  2. If approved: `git mv` the trees; fix every stale documentation-prefixed path and
     any `../..` test module require; update README test/deploy commands and
     `.claude/settings.local.json` permission globs if present.
  3. Update every doc that references the old paths.
- Verification:
  - `node --test 'tests/**/*.test.mjs'` → 171 passing at the new path.
  - `cd supabase/functions && deno test --allow-env --allow-net tests` → 36 passing.
  - `deno check` / `deno lint` clean at new paths.
  - `rg -n "docs/(tests|supabase)" .` → no stale path references.
- Docs to update: **all of them** (every path reference), especially `README.md`,
  `project-structure.md`, `conventions.md`, `bugs.md` (B-6 → Fixed),
  `decisions.md`, `project-history.md`, `plan.md`. 
- Suggested commit message: `refactor: relocate supabase backend and tests to repo root`

---

### STEP 15 — Harden CRM rendering against stored XSS
- Status: DONE
- Goal: Remove guest-controlled HTML injection risk from authenticated CRM surfaces
  (B-9/S-8).
- Depends on: STEPs 1–14 | Why now: highest-impact open production blocker from the
  2026-06-01 readiness audit.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`,
  `docs/production-readiness-audit.md`, `docs/security.md` (S-8), `docs/bugs.md`
  (B-9), `admin/js/crm-calendar.js`, `admin/js/crm-dashboard.js`,
  `admin/js/crm-sidebar.js`, `admin/js/crm-daily.js`, `admin/js/crm-photos.js`,
  `admin/js/crm-pricing.js`, `supabase/functions/_shared/reservations.ts`,
  `tests/admin-crm.test.mjs`, `supabase/functions/tests/reservations.test.ts`.
- In scope: CRM HTML rendering of reservation/guest data; shared escaping/DOM helper;
  server-side validation for guest name fields if needed; regression tests.
- Out of scope: redesigning CRM UI or changing reservation schema beyond validation.
- Actions:
  1. Add tests that prove a payload like `<img src=x onerror=alert(1)>` is escaped or
     rendered as text in calendar cards, pending-cash cards, search results, and daily
     cards.
  2. Add a shared CRM escaping/rendering helper or switch affected templates to DOM
     nodes + `textContent`.
  3. Apply the helper consistently to guest names, phones, room labels derived from DB,
     and any other untrusted text used in CRM `innerHTML`.
  4. Add/adjust server-side validation so public guest names cannot store raw HTML
     control characters where business requirements do not need them.
- Completion note: added `EcoVilaCrmCalendar.escapeHtml`, applied it to calendar
  reservation cards, pending-cash cards, sidebar search results, and daily reception
  cards, and rejected public guest names containing `<` or `>`.
- Verification:
  - `npm run test:node` -> all Node tests pass.
  - `npm run test:deno` -> all Deno tests pass if server validation changed.
  - `cd supabase/functions && deno check $(find . -name '*.ts' -not -path './tests/*')`
    and `deno lint` pass if server code changed.
- Docs to update: `production-readiness-audit.md`, `security.md` (S-8), `bugs.md`
  (B-9), `conventions.md`, `project-history.md`, `plan.md`; check README,
  project-overview, project-structure, and decisions.
- Suggested commit message: `fix: escape crm reservation fields`

---

### STEP 16 — Replace legacy UUID-only guest confirmation actions
- Status: DONE
- Goal: Remove the reservation-UUID-only pending status, extend, and cancel actions from
  the guest confirmation flow (B-8/S-7).
- Depends on: STEP 15 | Why now: second High production blocker; overlaps with token
  posture and guest management.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`,
  `docs/production-readiness-audit.md`, `docs/security.md` (S-7/S-10), `docs/bugs.md`
  (B-8), `js/confirmare.js`, `js/checkout.js`, `js/supabase.js`,
  `supabase/functions/_shared/reservationManage.ts`,
  `supabase/functions/reservation-manage-details/index.ts`,
  `supabase/functions/reservation-cancel/index.ts`,
  `supabase/migrations/20260511120000_step6_guest_confirmation.sql`,
  `supabase/migrations/20260531083527_online_cancellation_policy.sql`,
  `tests/checkout.test.mjs`, `tests/maib-checkout.test.mjs`,
  `tests/reservation-lookup-refunds.test.mjs`.
- In scope: confirmation links, pending status lookup, cash extension, guest pending
  cancellation, manage-token or signed-token enforcement, tests.
- Out of scope: staff CRM refund authority and Maib provider behavior.
- Actions:
  1. Decide whether checkout/confirmation should mint a manage token immediately, a
     separate signed action token, or force phone verification before actions. Record any
     owner/product decision in `docs/decisions.md`.
  2. Add failing tests proving UUID-only calls are rejected.
  3. Implement the smallest token-backed flow that preserves cash timer and card polling
     UX.
  4. Revoke or replace the legacy UUID-only RPCs in a new migration.
- Completion note: chose immediate hashed manage tokens for confirmation actions. Cash
  and Maib confirmation links now include `id` + `manage`, `confirmare.js` rejects bare
  reservation IDs, status/extension/cancellation use token-backed Edge Functions, and a
  new migration drops the UUID-only RPC signatures.
- Verification:
  - `npm test` passes.
  - New tests prove a bare reservation ID cannot extend/cancel.
  - Manual/static grep confirms `extend_cash_reservation` and
    `cancel_pending_reservation` are no longer publicly used without token proof.
- Docs to update: `production-readiness-audit.md`, `security.md` (S-7 and possibly
  S-10), `bugs.md` (B-8), `project-overview.md`, `project-structure.md`,
  `project-history.md`, `decisions.md` if a product decision is made, `plan.md`.
- Suggested commit message: `fix: require token proof for guest confirmation actions`

---

### STEP 17 — Harden Supabase RPC/token/migration posture
- Status: TODO
- Goal: Resolve the Medium Supabase production risks: public security-definer RPC review,
  plaintext legacy cancellation tokens, server-side child-age validation, and Maib cron
  extension assumptions (S-9/S-10/B-10/B-11).
- Depends on: STEP 16 | Why now: these can block or weaken production rollout even after
  the High app-level risks are fixed.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`,
  `docs/production-readiness-audit.md`, `docs/security.md` (S-9/S-10), `docs/bugs.md`
  (B-10/B-11), all `supabase/migrations/*.sql`,
  `supabase/functions/_shared/reservations.ts`, `tests/supabase-foundation.test.mjs`,
  `tests/anulare.test.mjs`, `supabase/functions/tests/reservations.test.ts`.
- In scope: new migrations, RPC grants/search paths/schema placement, hashed
  cancellation-token lookup, child-age validation, pg_cron/cron setup or replacement.
- Out of scope: payment-provider business rules unless needed for the cron cleanup path.
- Actions:
  1. Add tests around child-age validation and token lookup behavior.
  2. Add a migration that either enables required cron extensions before `cron.schedule`
     is used or removes the SQL cron assumption in favor of scheduled Edge Functions.
  3. Move or wrap privileged helper functions so the public `security definer` surface is
     minimal and documented.
  4. Migrate legacy cancellation tokens to a hash-based lookup without exposing
     plaintext after creation.
- Verification:
  - `npm test` passes.
  - `cd supabase/functions && deno check $(find . -name '*.ts' -not -path './tests/*')`
    passes.
  - `cd supabase/functions && deno lint` passes.
  - Static grep confirms no new unreviewed public `security definer` grants.
- Docs to update: `production-readiness-audit.md`, `security.md`, `bugs.md`,
  `conventions.md`, `project-overview.md`, `project-structure.md`,
  `project-history.md`, `plan.md`; check README and decisions.
- Suggested commit message: `fix: harden supabase production posture`

---

### STEP 18 — Production dependency, asset, and ops gates
- Status: TODO
- Goal: Resolve the remaining production-readiness tasks that are not core app logic:
  dependency pinning/scanning, placeholder imagery, live provider/secret checklist, and
  launch homepage decision (S-11/B-12/B-13).
- Depends on: STEP 17 | Why now: final launch polish and operational confidence.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`,
  `docs/production-readiness-audit.md`, `docs/bugs.md` (B-12/B-13),
  `docs/security.md` (S-11), `docs/decisions.md`, `docs/README.md`,
  `site.html`, `index.html`, `assets/photos/**`, `supabase/functions/deno.json`,
  `supabase/functions/import_map.json`.
- In scope: exact Supabase JS version decision, optional SRI/vendor strategy,
  provider-secret rollout checklist, placeholder-photo replacement/publish check,
  launch homepage decision docs/tests.
- Out of scope: redesigning the public site.
- Actions:
  1. Decide and implement the Supabase JS pinning/update strategy.
  2. Decide whether `index.html` remains a maintenance page for production launch.
  3. Replace fallback placeholder imagery or document/publish real CRM photos as a
     production prerequisite.
  4. Add/record any final operational smoke commands for tophost and deployed Supabase
     Edge Functions.
- Verification:
  - `npm test` passes.
  - `cd supabase/functions && deno outdated` is reviewed and documented.
  - Local/static page smoke still returns 200 for launch pages and required assets.
- Docs to update: all main docs as affected, especially `production-readiness-audit.md`,
  `README.md`, `bugs.md`, `security.md`, `decisions.md`, `project-history.md`, and
  `plan.md`.
- Suggested commit message: `chore: close production readiness gates`

---

### STEP 19 — Fix CRM daily confirmed-only filtering
- Status: DONE
- Goal: Ensure `Situația zilnică` shows only confirmed reservations (inferred:
  `payment_status = 'paid'` and `cancelled_at is null`) and never displays pending
  holds or cancelled/released rows.
- Depends on: owner confirmation for B-14 | Why now: the bug is operationally visible in
  reception, but the owner requested documentation first and a separate confirmation
  before any fix.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/bugs.md` (B-14),
  `docs/production-readiness-audit.md`, `admin/js/crm-daily.js`,
  `js/supabase.js` (`fetchAdminReservations`, `fetchFinanceReservations`),
  `admin/js/crm-dashboard.js` (calendar/dashboard shared fetch usage), and
  `tests/admin-crm.test.mjs`.
- In scope: daily check-in/check-out display filtering, daily regression coverage, and
  docs updates for B-14.
- Out of scope: dashboard/calendar pending-cash behavior, the calendar's optional
  cancelled-row toggle, finance reports, reservation creation/cancellation logic, and
  global changes to `fetchAdminReservations` unless a caller-scoped option is added
  without changing existing callers.
- Actions:
  1. Add a failing Node regression test proving daily `loadDaily` excludes selected-date
     rows with `payment_status = 'pending'`, `payment_status = 'cancelled'`, or
     non-null `cancelled_at`, while keeping paid non-cancelled rows.
  2. Implement the smallest daily-scoped filter. Prefer a local helper in
     `admin/js/crm-daily.js` or a caller-scoped `fetchAdminReservations` option over
     globally tightening the shared admin fetcher.
  3. Confirm the daily search still searches only the confirmed rows that survived the
     status filter.
- Completion note: owner confirmed the fix after the B-14 documentation session.
  `crm-daily.js` now filters daily arrivals/departures to paid, non-cancelled rows
  before fetching status rows or rendering cards; the shared admin reservation fetcher
  remains broad for dashboard/calendar callers.
- Verification:
  - `node --test tests/admin-crm.test.mjs` passes after the RED failure.
  - `npm test` passes.
  - `cd supabase/functions && deno lint` passes.
  - `cd supabase/functions && deno check $(find . -name '*.ts' -not -path './tests/*')`
    passes.
- Docs to update: `bugs.md` (B-14), `production-readiness-audit.md`,
  `project-history.md`, and `plan.md`; check README, project-overview,
  project-structure, security, decisions, and conventions with no changes unless the
  implementation changes their facts.
- Suggested commit message: `fix: filter daily reception to confirmed reservations`

---

### STEP 20 — Fix SMS provider URL-query PII
- Status: TODO
- Goal: SMS provider call passes phone/message/token in the URL query string — violates
  the no-PII-in-URLs constraint and Legea 195/2024. Fix: use a POST body if SMS.md
  supports it; if the provider only accepts GET, ensure the full request URL is never
  written to logs.
- Depends on: separate owner scheduling | Why now: this is out of scope for the
  SEO/tracking work but must remain visible as a standalone security/privacy task.
- Required reading: `docs/AGENTS.md`, `docs/plan.md`, `docs/security.md`,
  `docs/production-readiness-audit.md`, `supabase/functions/_shared/providers.ts`,
  and current SMS.md API documentation.
- In scope: SMS provider request method/body handling, logging controls, tests, and
  security docs.
- Out of scope: SEO/AEO work, conversion tracking, Maib payment logic, and any new
  tracking code.
- Actions:
  1. Confirm whether SMS.md accepts POST bodies for send requests.
  2. If POST is supported, move phone/message/token out of the query string and into a
     POST body.
  3. If only GET is supported, keep compatibility but ensure the full request URL is
     never written to logs and no new telemetry records it.
  4. Add regression coverage proving provider calls and logs do not expose raw phone,
     message, or token in URLs.
- Verification:
  - Provider request tests pass.
  - Static grep confirms no new SMS phone/message/token URL construction leaks raw PII.
  - `npm test` passes.
- Docs to update: `security.md`, `production-readiness-audit.md`, `project-history.md`,
  `plan.md`; check README, project-overview, project-structure, bugs, decisions, and
  conventions.
- Suggested commit message: `fix: keep sms pii out of request urls`

---

## (F) SESSION LOG (append; newest last)

- **2026-05-31 — Phase 0 audit & plan (no step executed).** Performed full repository
  audit without changing application code. Verified: 164 Node tests pass
  (`node --test 'tests/**/*.test.mjs'`), 32 Deno tests pass (by explicit path),
  `deno check` passes, `deno lint` = 93 problems. Discovered B-1 (broken `deno task test`
  discovery), orphaned media (B-2/B-3), missing `.env.example` (S-4/B-4), wildcard CORS
  (S-1), unverified role-claim decode (S-2), placeholder phones (S-5), and the
  backend/tests-under-`docs/` quirk (B-6). Authored the full doc set under `docs/` and
  this 14-step plan. **Next session: STEP 1.**
- **2026-05-31 — OFF-PLAN cancellation policy fix (commit: 577b252).** Enforced the guest online cancellation window (at least 7 calendar days before arrival or first 2 hours after creation), blocked cash online cancellation with office-only reimbursement copy, and routed paid Maib CRM cancellations through the Diana-only refund function; planned step statuses unchanged.
- **2026-05-31 — STEP 1 (commit: 0679247).** Added root `.env.example` with blank Supabase, cron/site, SMS.md, Resend, and Maib names; verified 166 Node tests, 32 Deno tests, `deno check`, and `git check-ignore`; checked README, project-overview, project-structure, project-history, security, bugs, decisions, conventions, and plan.
- **2026-05-31 — STEP 2 (commit: 14eee8b).** Renamed Deno backend tests to `*.test.ts` so `deno task test` discovers all 32 tests; updated the Node contract test plus README, project-structure, project-history, bugs, conventions, and plan; checked project-overview, security, and decisions with no changes needed.
- **2026-05-31 — STEP 3 (commit: c1d963c).** Added scripts-only root `package.json` plus a test-runner contract; verified `npm test` (168 Node + 32 Deno); updated README, project-structure, project-history, bugs, decisions, conventions, and plan; checked project-overview/security with no changes needed.
- **2026-05-31 — STEP 4 (commit: 53d78c4).** Removed unnecessary `async` from `sendSms`, `sendEmail`, `hashLookupCode`, and `hashManageToken`; verified no `require-await` lint output, `deno check`, 32 Deno tests, and 168 Node tests; updated README, project-history, bugs, and plan; checked project-overview, project-structure, security, decisions, and conventions with no changes needed.
- **2026-05-31 — STEP 5 (commit: 311bdba).** Added the `std/assert` Deno import-map alias and changed `maib.test.ts` to use the bare specifier; verified no `no-import-prefix` lint output, `deno check`, and 32 Deno tests; updated README, project-history, bugs, conventions, and plan; checked project-overview, project-structure, security, and decisions with no changes needed.
- **2026-05-31 — STEP 6 (commit: aa1cc08).** Reconfirmed no scoped references to `ecovilavideo.mp4`, `ecovilavideo-web.mp4`, or `assets/logo_small.png`; owner declined removal, so the files were kept and B-2/B-3 were marked Accepted; verified 168 Node tests; updated project-structure, project-history, bugs, decisions, and plan; checked README, project-overview, security, and conventions with no changes needed.
- **2026-05-31 — STEP 7 (commit: 7784bbb).** Removed checkout/CRM fabricated phone defaults, kept `+373` as placeholder-only copy, added contract coverage for empty-phone rejection, and verified `npm test` (171 Node + 32 Deno); updated README, project-history, security, conventions, and plan; checked project-overview, project-structure, bugs, and decisions with no changes needed.
- **2026-05-31 — STEP 8 (commit: 097dc6a).** Removed all `_shared/` explicit `any` usage with shared Supabase client/result aliases and typed helper payloads; verified `deno check`, no `_shared/` lint findings, 32 Deno tests, and full `npm test`; updated README, project-history, security, bugs, conventions, and plan; checked project-overview, project-structure, and decisions with no changes needed.
- **2026-05-31 — STEP 9 (commit: af26332).** Removed all explicit `any` usage from reservation lookup, manage-details, and guest cancellation Edge Function entrypoints with typed Supabase clients and local row/query shapes; verified `deno check`, no Step 9 lint findings, 32 Deno tests, and full `npm test`; updated README, project-history, security, bugs, conventions, and plan; checked project-overview, project-structure, and decisions with no changes needed.
- **2026-05-31 — STEP 10 (commit: 3bec80b).** Removed all explicit `any` usage from `maib-callback` and `maib-create-payment`; verified `deno check`, no Step 10 lint findings, and 32 Deno tests; updated README, project-history, security, bugs, conventions, and plan; checked project-overview, project-structure, and decisions with no changes needed.
- **2026-05-31 — STEP 11 (commit: f4442ab).** Removed the final explicit `any` usage from `confirm-reservation-payment`, `expire-cash-reservations`, `send-reminders`, and `create-reservation`; verified `deno check`, clean `deno lint`, 32 Deno tests, and 171 Node tests; updated README, project-history, security, bugs, conventions, and plan; checked project-overview, project-structure, and decisions with no changes needed.
- **2026-05-31 — STEP 10 status reconciliation (source commit: 3bec80b).** Re-read required Step 10 files, re-verified committed Step 10/11 type-cleanup state, corrected stale Step 10/11 status lines so CURRENT STEP remains Step 12; reviewed README, project-overview, project-structure, project-history, security, bugs, decisions, conventions, and plan with only project-history/plan changes needed.
- **2026-05-31 — STEP 12 (commit: 472e479).** Centralized Edge Function CORS behind default EcoVila origins plus `ECOVILA_ALLOWED_ORIGINS`; verified RED/GREEN CORS tests, `deno check`, clean `deno lint`, 35 Deno tests, 171 Node tests, local CORS request checks, and Chrome smoke of booking/checkout/CRM pages; updated README, project-structure, project-history, security, decisions, conventions, `.env.example`, and plan; checked project-overview and bugs with no changes needed.
- **2026-06-01 — STEP 13 (commit: 1d035da).** Hardened `requireStaffRole` with Supabase Auth token validation, added forged-role Deno coverage, verified `deno check`, clean `deno lint`, and `npm test` (171 Node + 36 Deno); updated README, project-overview, project-structure, project-history, security, decisions, conventions, `.env.example`, and plan; checked bugs with no changes needed.
- **2026-06-01 — STEP 14 (commit: ad3188f).** Relocated the Supabase workspace and Node tests to root-level `supabase/` and `tests/`; verified 171 Node tests, 36 Deno tests, `deno check`, `deno lint`, and no stale documentation-prefixed backend/test paths; updated README, project-structure, project-history, bugs, decisions, conventions, plan, package scripts, and test paths; checked AGENTS, project-overview, and security with no extra changes needed.
- **2026-06-01 — Production readiness audit (docs only, no code changed).** Scanned the
  repo after Step 14, verified `npm test` (171 Node + 36 Deno), `deno lint`,
  `deno check`, `deno fmt --check`, local HTML references, local static HEAD checks, a
  secret-pattern scan, and `deno outdated`; `npm audit` could not run because the repo
  has no lockfile. Added `docs/production-readiness-audit.md`, opened B-8 through B-13
  and S-7 through S-11, set CURRENT STEP to 15, and added Steps 15-18 for the remaining
  production hardening. Updated README, project-overview, project-structure,
  project-history, security, bugs, decisions, conventions, AGENTS, and plan.
- **2026-06-01 — STEP 15 (commit: 7db0449).** Hardened CRM reservation rendering with
  shared escaping and public guest-name HTML-control validation; verified 173 Node tests,
  36 Deno tests, `deno check`, and `deno lint`; updated production-readiness-audit,
  security, bugs, decisions, conventions, project-history, README, project-overview, and
  plan; checked project-structure with no changes needed.
- **2026-06-01 — STEP 16 (commit: b86f850).** Required manage-token proof for confirmation status, cash extension, and guest cancellation; verified 175 Node tests, 37 Deno tests, `deno check`, `deno lint`, `deno fmt --check`, and static greps; updated README, project-overview, project-structure, project-history, production-readiness-audit, security, bugs, decisions, conventions, and plan.
- **2026-06-02 — OFF-PLAN daily confirmed-only bug documentation (commit: 1a24c8a).** Documented B-14 with source/runtime evidence, added future owner-gated Step 19, updated project-overview and production-readiness-audit, and checked README, project-structure, security, decisions, and conventions with no changes needed.
- **2026-06-02 — OFF-PLAN B-14 daily confirmed-only fix (commit: fc5c3d6).** Filtered `Situația zilnică` arrivals/departures to paid, non-cancelled reservations, added RED/GREEN Node regression coverage, marked B-14 and Step 19 fixed, updated README, project-overview, project-history, production-readiness-audit, bugs, and plan, and checked project-structure, security, decisions, and conventions with no changes needed.
- **2026-06-03 — OFF-PLAN SEO/AEO + conversion tracking implementation.** Replaced the root maintenance page with the full Romanian landing page, added static `/ru/` and `/en/` homepages with hreflang/self-canonicals, inventoried old PHP/DB ranking source, added crawler/AEO files and the approved legacy redirect map draft, upgraded consent to shared necessary/analytics/marketing categories, added consent-gated browser tracking plus server-side Meta CAPI / Google Ads Purchase dispatch from payment confirmation flows, and documented the SMS URL-query PII issue as standalone Step 20 / B-15 / S-12. Verified 187 Node tests, 38 Deno tests, `deno lint`, and Deno type-check. Final URL/301 map still requires owner confirmation before production deployment.
- **2026-06-03 — OFF-PLAN SEO follow-up and publish prep.** Restored the compact native language selector on `/`, `/ru/`, and `/en/`; removed public legacy pricing/access sections with dated hardcoded prices; kept approved 301 targets valid by moving `#despre` to the current intro section and adding a footer `#contact` anchor; added redirect-target regression coverage. Added `docs/old-content-inventory.md`, ignored `Archive.zip` and raw `docs/old php/` because the backup contains retired credentials/server artifacts, and updated README, project-overview, project-structure, project-history, security, decisions, conventions, and plan. Verified 188 Node tests, 38 Deno tests, and Tophost upload packaging.
- **2026-06-03 — OFF-PLAN four owner-reported fixes.** B-16 arrival reminders gated to 10:00 Europe/Chisinau (new `_shared/reminders.ts` + `tests/reminders.test.ts`); B-17 `confirmare.js` recovers `id`/`manage` from the `ecovila_pending_reservation` localStorage record after the Maib redirect (fixes the post-card-payment "Rezervarea nu a fost găsită" page) without weakening the manage-token requirement; B-18 the managed confirmation view shows the cash hold panel/timer only while pending, the card box only for card, and the cash office-only refund note for cash; B-19 `.cf-panels` wrapper removes the confirmed↔manage desktop layout gap. Added ADR-019/ADR-020. No plan step status changed. Verified 188 Node + 41 Deno tests, `deno lint`/`deno check`/`deno fmt --check`, and a live two-column confirmation-page preview.
- **2026-06-03 — OFF-PLAN cookie banner redesign.** Redesigned the consent banner (10 public pages, ro/ru/en) as a card with icon, title/subtitle, full-width "Accept toate", and a "Setări cookie-uri | Doar esențiale" row; moved the category checkboxes + custom save behind the settings toggle. Consent logic unchanged (added only a `[data-cookie-settings]` reveal handler in `main.js`); rewrote `.cookie-banner*` CSS; added/updated `cookie.*` translation keys. Added ADR-021. No plan step status changed. Verified 188 Node + 41 Deno tests and a live browser preview of all consent paths.
- **2026-06-03 — OFF-PLAN footer payment logos.** Added maib/Mastercard/Visa logos on white chips under the footer tagline across all 10 public footers and shortened `footer.tagline` to drop ", Moldova." (ro/ru/en). New `.site-footer__payments` CSS; committed `assets/{maib,mastercard,visa}.png`. EcoVila footer logo unchanged. No plan step status changed. Verified 188 Node + 41 Deno tests and a live footer preview.
- **2026-06-08 — OFF-PLAN Finance one-day booked-villas detail.** Added a narrow Finance detail that appears only when exactly one day is selected and mode is `Încasări`: revenue cards continue to use `paid_at`, while the new section lists non-cancelled villas whose reservation rows were created (`created_at`) on the selected day, with room number/type, adults/kids, nights, stay dates, total, booked timestamp, and payment state. Added `fetchFinanceBookedReservations`, Finance normalization/rendering, CRM markup/CSS, and RED/GREEN Node coverage. No plan step status changed. Reviewed README, production-readiness, security, bugs, decisions, and conventions with no changes needed; updated project-overview, project-structure, project-history, this plan, and the historical Finance spec/plan notes. Verified focused CRM tests, full `npm test` (194 Node + 41 Deno), `git diff --check`, and a localhost browser preview.
- **2026-06-08 — OFF-PLAN Finance calendar Apply button fix.** Fixed B-21 after scanning CRM/public button hooks: the Finance range calendar now treats a single clicked day as a one-day range when `Aplică` is pressed, so one-day `Încasări` loads both metrics and booked-villa rows for that date. Added RED/GREEN click-path coverage for selecting 2026-06-06 in paid mode. Static button scan found no other HTML buttons missing JS hooks; reported selector misses were dynamic controls wired after rendering. No plan step status changed.
- **2026-06-08 — OFF-PLAN CRM delete confirmation and rolling calendar fix.** Replaced
  the dashboard reservation delete typed-word gate (`sterge`) with two Romanian native
  confirmations, kept paid card/MAIB deletion on the staff-only refund-before-cancel
  path, preserved horizontal calendar scroll after reloads, and made the dashboard
  calendar render a rolling previous/current/next-month window that extends near either
  scroll edge while the month/year label follows the visible month. Added RED/GREEN CRM
  coverage for confirmations, second-confirmation abort, refund-before-group-cancel
  ordering, buffered dates, visible-month labeling, and scroll restoration. No plan step
  status changed; CURRENT STEP remains Step 17. Updated project-overview,
  project-structure, project-history, production-readiness-audit, bugs, and this plan;
  checked README, security, decisions, and conventions with no changes needed. Verified
  `node --test tests/admin-crm.test.mjs`, `npm test` (200 Node + 41 Deno),
  `deno check`, `deno lint`, stale-hook grep, and a localhost admin auth-gate browser
  smoke.
- **2026-06-11 — OFF-PLAN payment-flow audit, Critical fixes, and production deploy.** Found and fixed B-23 (client-controlled reservation price; added `_shared/pricingGuard.ts` server-side recomputation in `create-reservation`, 409 on mismatch, `_shared/pricing.js` kept byte-identical to `js/pricing.js` by `tests/pricing-guard.test.mjs`), B-24 (anon direct INSERT on `reservations`; migration `20260611120000_revoke_public_reservation_insert.sql`), B-25 (MAIB callback amount reconciliation), plus B-26 (test sold-out scaffolding removed from `booking.js`), B-27 (holiday fetch no longer date-range-filtered), B-28 (pricing-load failure blocks checkout), B-29 (MAIB session reuse requires exact amount match), B-30 (`.or()` filter injection in `maib-refund`), B-31 (CRM cookie `Secure`). Deployed to production: migration applied individually via the management API because local/remote migration histories are drifted (ADR-023 — never plain `supabase db push` on this project); `create-reservation`, `maib-callback`, `maib-create-payment`, `maib-refund` redeployed and verified live (tampered total → 409, anon insert → 42501, valid booking created and cleaned up). No plan step status changed. Updated README, production-readiness-audit, security, bugs, decisions, conventions, project-structure, project-history, this plan, and the root `bugs.md`. Verified `npm test` (205 Node + 48 Deno), `deno check`, and live production probes. Outstanding: upload `dist/tophost/`, MAIB sandbox end-to-end payment, rotate the access token used for the deploy.
- **2026-08-27 — OFF-PLAN standalone payment links in CRM (ADR-106).** Implemented standalone, single-use payment links in the CRM and guest page `plata.html` (independent of reservations; no booking/room inventory changes, no `Purchase` tracking). Diana mints links from a Diana-only CRM tab ("Linkuri de plată") with amount in integer MDL, rail (MIA or card MAIB), optional label (max 120 chars), and optional expiry (`Fără expirare` / 1h / 3h / 8h), copying `https://ecovila.md/plata.html?p=<uuid>`. Provider sessions are minted lazily on "Plătește" (`payment-link-public` action `start`) with claim-before-mint attempt rows (`claim_payment_link_attempt`) keyed to MAIB `orderId`. Callbacks and client polling re-read MAIB authoritatively (`GET /v2/checkouts/{id}` for card, `GET /v2/mia/payments?orderId=` for MIA) and settle atomically via `settle_payment_link_attempt` RPC; captured money always wins, settling late captures as paid under `manual_review`. Staff portal refunds are recorded (*Marchează ca restituit*) without moving money, ensuring Finance net figures remain accurate. Finance folds net link income (`paid_amount − refunded_amount`) into `onlineTotal` and `commercialTotal` in `Încasări` mode only, with an Online sub-line and dedicated "Plăți din linkuri" section, preserving reservation-only metrics (`occupiedNights`, `roomTypeTotals`, `paidBookings`, and average booking value). Added `plata.html` (`noindex`, no analytics), `js/plata.js`, `css/payment-link.css`, `admin/js/crm-payment-links.js`, `_shared/paymentLinks.ts`, `payment-link-admin`, `payment-link-public`, and migration `20260826120000_payment_links.sql` (Diana-only SELECT RLS, no client write policies, service-role-only `SECURITY INVOKER` RPCs with `search_path = ''`). Logged B-33 (Finance UTC midnight vs Europe/Chisinau binning). No plan step status changed; CURRENT STEP remains Step 17. Reviewed and updated: `README.md` (key pages, test counts), `project-overview.md` (capabilities, architecture, data flows), `project-structure.md` (files, table, flows), `project-history.md` (session entry), `production-readiness-audit.md` (readiness addendum, test counts), `security.md` (RLS, RPC, bearer capability model, staff gating), `bugs.md` (logged B-33), `conventions.md` (SQL migration & RPC standards), `plan.md` (session log); `decisions.md` (ADR-106 entry added). Verified: `npm run test:node` (412 passed) and `npm run test:deno` (186 passed).
- **2026-08-27 — OFF-PLAN ADR-107 documentation Definition of Done (docs only,
  nothing committed/deployed).** Reconciled `PLAN-FINAL.md` against the complete tracked
  diff and all four untracked implementation files, then documented the built
  accommodation-move/bound-difference behavior, not the earlier plan where they differ
  (notably nullable legacy `booking_group_id` binding). Added ADR-107; logged B-34
  (paid add-guests difference is quoted again in Daily) and B-35 (a paid Daily reprice
  appears as uncollected income on the original `paid_at`); recorded the migration/RPC,
  effective-total, Finance/Daily, cancellation/manual-refund, monotonic-refund,
  Realtime, review, asset-token and rollout facts. Reviewed and updated all ten required
  DoD documents.
- **2026-08-27 — OFF-PLAN ADR-107 post-QA documentation update (docs only, nothing committed/deployed).**
  Reconciled docs with the final two-lens QA round and the six code fixes: (1) documented the
  `prevent_repricing_with_accommodation_difference` DB trigger as the true authoritative enforcement
  point against concurrent Daily edits; (2) documented `move_reservation_accommodation` attempt locking
  refusing replacement billing when a provider attempt is live; (3) documented the optimistic room-type
  re-reading in `_shared/reservationChanges.ts` before inserting pending add-guests changes along with its
  residual window; (4) documented strict `paid_amount` verification (missing/invalid `paid_amount` fails closed,
  routed to pessimistic copy + staff alert, never falling back to requested `amount`); (5) documented fetching
  cancellation bound-link refunds strictly by `reservation_id` (so ungrouped bookings are not dropped); and
  (6) documented move dialog unverified totals on fetch failure. Logged B-36 in `docs/bugs.md` for pre-existing
  fail-open Finance refund reads. Reviewed and updated all ten DoD documents. Verified `npm test`
  (426 Node + 202 Deno), clean `deno lint` and `deno fmt --check`, asset token `?v=2026082702`.

- **2026-09-30 — OFF-PLAN performance batch review and docs (ADR-114/115/116).** Corrected CRM copy, alert guard and hash sanitation; Photos and Pricing load once on first open and keep unsaved edits across tab switches, with Node coverage for all reviewed lifecycle/navigation/realtime gaps. `npm run test:node` passed all tests. Recorded the 2026-09-28/29 read-only performance audit, B-44/B-45 fixed in code and B-46 latent/open, owner-chosen one-off reclaim, RLS InitPlan and rollback, and the owner-sign-off rollout sequence in README, project-overview, project-structure, project-history, production-readiness-audit, security, bugs, decisions, conventions and this plan. Asset token `?v=2026092901`; `dist/tophost` regenerated from final code. Checked AGENTS; no workflow change needed. Five clock-dependent Deno fixture-date failures belong to a separate session. CURRENT STEP stays 17, Status TODO; tracker unchanged. **Batch status:** written, NOT applied / NOT uploaded yet; no network, database, deploy or git commit.
- **2026-09-30 (deploy) — ADR-114 & ADR-115 LIVE in production; ADR-116 pending TopHost upload.** Rollout executed for the performance batch:
  - **ADR-114 (LIVE, commit 4d5b018 on main):** Runbook executed 09:33–09:43 Europe/Chisinau. Preflights: 2 failed timer replies found and saved before truncating (05:40 UTC pg_net DNS timeout; 06:27 UTC HTTP 503 SUPABASE_EDGE_RUNTIME_SERVICE_DEGRADED — platform blips, covered by the next minute's run); 0 replies older than 7 h; no holds expiring within 15 min. Truncated bookkeeping heaps: `net._http_response` 338 MB → 144 kB; `cron.job_run_details` 1,453 MB → 144 kB (~1.8 GB reclaimed). Cron kept logging every job 'succeeded'; pg_net kept writing fresh replies. Migration `20260929120000` applied via `supabase db query --linked -f` and recorded with `supabase migration repair --status applied 20260929120000 --linked`; jobs 12 `ecovila-prune-cron-history`, 13 `ecovila-vacuum-cron-history`, 14 `ecovila-vacuum-pgnet-responses` active; `ecovila-review-backfill` removed. First scheduled `vacuum (analyze) net._http_response` ran 07:07 UTC and succeeded (~50 ms). The daily prune/vacuum of cron history first runs 03:17 / 03:27 UTC on 2026-10-01. One Block 2 attempt failed before connecting because this machine briefly lost DNS for `api.supabase.com` (nothing reached the database; retry succeeded). Measured after: data disk utilisation 0.2% (was saturated), 0 reads/s, CPU iowait 0.2%; pg_net cleanup ~0.01 ms per call with 0 blocks read (was ~110 s and ~291 MB per call); guest booking availability RPC 0.13 s on first call (was 2.31 s). Marked B-44 Fixed — LIVE 2026-09-30.
  - **ADR-115 (LIVE at 09:54 Europe/Chisinau):** Migration `20260929130000` applied on the first attempt (no lock timeout), recorded with `supabase migration repair --status applied 20260929130000 --linked`. Post-checks: the same 32 policies exist; no public policy calls the helper unwrapped; no command/role/clause change; the 3 `storage.objects` policies are unchanged. Per-role visibility probe (anon, diana, angela, unrelated authenticated role, 19 tables, rolled back) identical to the pre-migration baseline except `crm_daily_statuses` 2,870 → 2,885 for both staff roles, confirmed by a direct count to be live data written between the two probes. Calendar page as Diana: first run in a new session 1.9 ms planning + 25.2 ms execution (was 381 ms + 3,935 ms on 2026-09-28); warm 24.6 ms (was 50 ms); plan now a sequential scan with the role check as an InitPlan (~234 buffers instead of 2,454).
  - **ADR-116 (still pending):** The owner uploads `dist/tophost` (`?v=2026092901`) to TopHost manually; then content-verify on the live host with a cache-buster; B-45 stays pending upload.
- **2026-09-30 (upload) — ADR-116 FULLY LIVE in production (performance batch ADR-114/115/116 complete).** The owner uploaded `dist/tophost` (`?v=2026092901`) to TopHost. Content-verified on the live host with cache-busters: all 60 shipped HTML/JS/CSS files are byte-identical (SHA-256) to `dist/tophost` (`site.html` intentionally skipped — it 301-redirects to `/`); `admin/dashboard.html` carries 18 references to `?v=2026092901` and none to the old token. In a real browser the live CRM ran the new code (a `#finance` deep link redirected cleanly to login with no console errors) and the live booking page loaded with no console errors; its own availability loader fetched 573 blocks in 226 ms (2.31 s first call on 2026-09-28). B-45 marked Fixed — LIVE 2026-09-30.
- **2026-09-30 — OFF-PLAN test clock independence (B-47, B-48, ADR-117).** Derived payment-link and guest-cancellation fixture dates from one `Date.now()` capture, pinned two CRM pricing tests via `EcoVilaPricing.todayISO`, and asserted both time-gated MAIB lookups ran. Corrected Deno format/lint findings; five backfill type errors remain open for the B-39 deletion follow-up. `npm test` → both suites passing; shifted-clock runs hourly over 48 h, daily from −60 to +400 days, and at +1,000, +3,650 and +27,000 days → 0 failures. Updated README, project-history, production-readiness-audit, bugs, decisions, conventions and this plan; reviewed AGENTS, project-overview, project-structure and security with no change needed. CURRENT STEP remains 17, Status TODO; tracker unchanged. Committed and pushed to main; test-only, nothing to deploy.
- **2026-09-30 — OFF-PLAN Deno suite concurrency (B-49, ADR-118).** Guarded `reservation-cancel`'s `Deno.serve` with `import.meta.main` (one line; the handler wrapper is unchanged); main-module OPTIONS and GET responses matched before and after. Before the guard, one run in each of three concurrent pairs failed with `AddrInUse`; after it, five pairs passed 10/10, four concurrent runs passed 4/4, and the suite passed 232/232 without network permission. An import-graph audit found no other test-imported listener. `npm test` → both suites passing. Updated README, project-history, production-readiness-audit, bugs, decisions, conventions and this plan; checked AGENTS, project-overview, project-structure and security with no change needed. CURRENT STEP remains 17, Status TODO; tracker unchanged. On 2026-10-01 the owner signed off, chose to drop `--allow-net` from the Deno test task in the same change (a missing guard now fails every single run), and declined a contract test. Committed and pushed to main; not deployed — it rides the next routine `reservation-cancel` redeploy, followed by a live preflight check.
- **2026-10-01 — OFF-PLAN docs consistency (ADR-106/107 deploy status).** Corrected four current-state statements that still called ADR-106/107 undeployed, although both have been fully live since 2026-08-27: project-overview, the README rollout-gate note, the readiness audit's ADR-107 addendum, and its Payment integrity row (rating kept at Green locally by owner decision). Facts only; no code changed. Checked AGENTS, project-structure, security, bugs, decisions and conventions with no change needed; `docs/security.md` still titles ADR-111 "not yet deployed" (its backend went live 2026-08-31), left for a later pass. CURRENT STEP remains 17, Status TODO; tracker unchanged. Committed; nothing to deploy.
- **2026-10-01 — OFF-PLAN docs consistency (ADR-111 heading).** Corrected the ADR-111 heading in `docs/security.md` from "not yet deployed" to "backend live since 2026-08-31", per ADR-111's deploy status in `docs/decisions.md`; this closes the leftover noted in the previous entry. Facts only. Checked the other DoD docs with no change needed. CURRENT STEP remains 17, Status TODO; tracker unchanged. Committed and pushed to main; nothing to deploy.
- **2026-11-12/13 — OFF-PLAN ADR-120 pricing periods documentation.** Documented B-50 incident (2026-11-11 receptionist daily save leak), emergency data fix (2026-11-12 baseline row insertion effective 2027-03-09), owner decisions (2026-11-12), and complete ADR-120 database + CRM UI architecture. Documented database tables (`pricing_periods`, `pricing_period_rates`, `pricing_schedule_state`, `pricing_schedule_log`), compiled projection into `pricing_tiers` for dates >= Europe/Chisinau cutoff (`(clock_timestamp() at time zone 'Europe/Chisinau')::date`), Diana-only definer RPCs (`pricing_schedule_snapshot`, `pricing_schedule_apply` with optimistic revision, cutoff, holidays digest, divergence guard, and dry-run rollback via sentinel SQLSTATE `PDRY1`), and rollback script `20261113_pricing_periods_rollback.sql`. Recorded Angela's direct write removal on `pricing_tiers` as an ADR-056 side effect. Documented CRM UI rewrite (views "Perioade", "Verifică un sejur", "Sărbători anuale", dry-run review before period saves and archives, direct holiday additions/deletions without review, changed-rate diffs and positive overlapping non-cancelled reservation-row counts when available (failed counts show unavailable without blocking confirmation), split/end for ongoing periods, cross-tab broadcasts via `ecovila:pricing-changed` and `BroadcastChannel('ecovila-pricing')`). Documented `npm run test:node`: 544 tests, all passing, and the separate opt-in PGlite SQL suite `tests/sql/pricing-periods.sql-test.mjs`: 16 scenarios, all passing. Review fixes (conflict navigation, snapshot refresh, at most one dashboard reload per pricing change, changed cells only, date/count/holiday-eve copy, dialog scrolling/sticky footer, contrast and focus) are recorded in ADR-120. Logged pre-existing latent bugs B-51, B-52 (remaining stale tiers across devices or browser profiles), B-53 discovered during review. Corrected stale project-overview statements (pricing date lookup is per-night since 2026-06-04, large villa minimumAdults: 4, weekend rule is Saturday→Sunday only). Ran the production dry run after owner sign-off on 2026-11-12 — passed (migration inside a rolled-back transaction, 1 standard + 6 special periods, zero mismatched nights, snapshot/dry-run/apply as `diana`, refusals for `angela`/`spa`/direct writes; production verified byte-identical afterwards), to run on production only after owner sign-off. Recorded deploy order: owner sign-off → prod rolled-back dry run → apply migration `20261113120000` via `db query --linked -f` and repair ledger → upload `css/crm.css` and `admin/` (shipping ADR-119 + ADR-120 frontends together) → Diana CRM reload and dry-run smoke test. Status recorded everywhere as: code written; migration APPLIED to production 2026-11-12 23:03 (Chisinau) after the owner's go-ahead, recorded with `migration repair` (live DB verified: 126 price rows unchanged, 7 periods, revision 1, no divergence, public reads and quotes unchanged, anon writes refused); admin/ + css/crm.css upload to TopHost PENDING (6 files differ from live: admin/dashboard.html, admin/index.html, admin/js/crm-app.js, admin/js/crm-dashboard.js, admin/js/crm-pricing.js, css/crm.css). Until it lands, the old CRM price editor cannot save (safe refusal). Reviewed and updated all DoD docs: README, project-overview, project-structure, project-history, production-readiness-audit, security, bugs, decisions, conventions, and this plan; checked AGENTS and its workflow needed no change. CURRENT STEP remains 17, Status TODO; tracker unchanged.
- **2026-11-25 — OFF-PLAN B-54 refund error recorded as success (ADR-121).** The owner reported a cancelled MIA booking whose refund the CRM showed done while maibmerchants still showed the payment Paid. MAIB had answered with HTTP 2xx and a bare `errors` body (`maib.common-2`), which the engine recorded as a succeeded refund; a sweep of all 46 refund rows found one more case (October; the owner had refunded it in the portal). Repaired Romanenco with owner approval (rows backed up, reset, owner released it from the CRM, MAIB answered `Created`). Fixed the code (ADR-121): one fail-closed reader for all eight MAIB calls, strict refund answers, evidence-based refund interpretation, failed attempts keep MAIB's answer and count the attempt, settled-row guard on the claim. Gemini 4 Hydrogen (XHigh) proposed, critiqued and QA'd twice; Codex unavailable (no "sol" model on the account, usage limit until 2026-12-25). Logged B-55/B-56/B-57 (pre-existing). `npm test` → 544 Node + 251 Deno; fmt/lint/check clean; the 7 new behaviour tests fail on the old code. Updated bugs, decisions, conventions, security, production-readiness-audit, project-history and plan; checked README, project-overview and project-structure (no change: no new file, command or env). CURRENT STEP remains 17, Status TODO. Owner signed off 2026-11-26; committed to main; deploy = the 14 functions listed in ADR-121 (status recorded there).
- **2026-11-26 (deploy) — ADR-121 LIVE.** Committed `8cbf825` after owner sign-off and redeployed the 14 functions listed in ADR-121 (versions, drift check and smoke results in its DEPLOY STATUS). ADR-118 went live with `reservation-cancel` v35. CURRENT STEP remains 17, Status TODO.
- **2026-11-28 — OFF-PLAN SMS-flow review and fixes (ADR-122, B-58–B-65).** The owner asked for a bug check of the SMS flow. Review found eight defects: the final CRM cancellation SMS was skipped as a duplicate after a partial cancellation of the group's lowest villa (B-58); parallel OTP guesses bypassed the 5-attempt cap (B-59); failed card/MIA payment-confirmation and cash-expiry SMS were never retried (B-60, B-62); cancellation notices were recorded `sent` when the SMS failed and the CRM showed no warning (B-61); an sms.md error inside HTTP 200 counted as delivered (B-63, unverified); retries re-sent the email (B-64); late-night reminders, UTC lookup date, wrong RU segment bounds (B-65). All fixed in code with tests (545 Node + 261 Deno); no migration. Not deployed: needs the function redeploy and CRM upload listed in ADR-122.

---

## ADR-111 — deployment order (NOT YET EXECUTED, awaiting owner sign-off)

Nothing has been applied, deployed or scheduled. Database-first is backward compatible: the old
CRM ignores the new table and view. Frontend-first is NOT compatible — it would query
`guest_flag_markers` before it exists (the client degrades to "no markers", but the dossier panel
would error on every open).

0. **Preflight against LIVE, not the repo.**
   - `select count(*) from reservations where guest_phone !~ '^\+[0-9]{8,15}$';` must be 0, or the
     `guest_notes` phone CHECK will reject notes on those guests.
   - Read the live `notification_events_event_type_check` and diff it against the allowlist in
     `20260831120000_guest_notes.sql`. The repo copy is missing `review_request` (B-39); the new
     migration restores it, but confirm nothing ELSE is live that the new list would drop.
   - Confirm local vs linked migration history (known drift) before any push.
1. Set `ECOVILA_GUEST_FLAG_EMAIL` (or confirm `ECOVILA_ALERT_EMAIL` is set). With neither, the
   sweeper is a no-op by design.
2. Apply `20260831120000_guest_notes.sql`. Probe afterwards: insert a note as Diana and confirm
   `created_by_role` was forced; attempt an UPDATE of `body` and confirm 42501; attempt a note on
   `+37360120220` and confirm the exclusion raise; confirm `guest_flag_markers` is
   `security_invoker`.
3. Deploy Edge Functions. `_shared/notifications.ts` changed, so **every** function must be
   redeployed, plus the new `send-guest-flag-alerts`.
4. Smoke-test `send-guest-flag-alerts` with the shared secret and an empty database of notes
   (expect `{ scanned: 0 … }`), THEN apply `20260831123000_guest_flag_alert_cron.sql`.
5. Upload the frontend last: token `?v=2026083101`, `dist/tophost` already regenerated. Verify on
   the live host by CONTENT, not by the version stamp.

**First live exercise to run afterwards:** add an `attention` note to a past guest from sidebar
search, create a test booking on that phone, confirm exactly one email arrives within ~2 minutes
and that the calendar card shows the ring plus the badge, then archive the note and confirm both
the marker and the alert stop.
