import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261113120000_pricing_periods.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/ops/20261113_pricing_periods_rollback.sql', import.meta.url), 'utf8');
const functions = [...sql.matchAll(/create function public\.(\w+)\(([\s\S]*?)\$\$;\s*(revoke all on function [\s\S]*?;)/gi)];

test('pricing-period functions have closed ACLs, empty paths and only two definer RPCs', () => {
  assert.equal(functions.length, 16);
  for (const [whole, name, body, revoke] of functions) {
    assert.match(body, /set search_path = ''/i, name);
    assert.match(revoke, new RegExp(`revoke all on function public\\.${name}\\([\\s\\S]*?\\) from public, anon, authenticated;`, 'i'));
    assert.equal(/security definer/i.test(body), ['pricing_schedule_snapshot', 'pricing_schedule_apply'].includes(name), name);
    assert.match(rollback, new RegExp(`drop function public\\.${name}\\(`));
  }
  const grants = [...sql.matchAll(/grant execute on function public\.(\w+)\([^;]*?to ([^;]+);/gi)];
  assert.deepEqual(grants.map(m => [m[1], m[2]]), [['pricing_schedule_snapshot', 'authenticated'], ['pricing_schedule_apply', 'authenticated']]);
  for (const name of ['pricing_schedule_snapshot', 'pricing_schedule_apply']) {
    const body = functions.find(m => m[1] === name)[2];
    assert.match(body, /public\.ecovila_app_role\(\) is distinct from 'diana'/);
    assert.match(body, /errcode = '42501'/);
    assert.match(body, /hint = 'not_allowed'/);
  }
});

test('pricing projection policy swap preserves initplan reads and removes client DML', () => {
  assert.match(sql, /drop policy "CRM staff can manage pricing_tiers" on public\.pricing_tiers/);
  assert.match(sql, /create policy "CRM staff can read pricing_tiers"[\s\S]*?for select to authenticated[\s\S]*?\(select public\.ecovila_app_role\(\)\) = any \(array\['diana','angela'\]\)/);
  assert.match(sql, /revoke insert, update, delete, truncate on public\.pricing_tiers from anon, authenticated/);
  assert.match(sql, /pricing_tiers_adult_price_positive\s+check \(adult_price > 0\) not valid/);
  assert.match(sql, /validate constraint pricing_tiers_adult_price_positive/);
  assert.doesNotMatch(sql, /(?:drop|alter|create) policy "Public can read pricing_tiers"/);
  assert.doesNotMatch(sql, /(?:insert into|update|delete from|alter table) public\.holidays/i);
  for (const table of ['pricing_periods', 'pricing_period_rates', 'pricing_schedule_state', 'pricing_schedule_log']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
    assert.match(sql, new RegExp(`revoke all on table public\\.${table} from public, anon, authenticated`));
    assert.doesNotMatch(sql, new RegExp(`create policy[^;]+on public\\.${table}\\b`));
  }
  assert.match(sql, /exclude using gist \(\s*daterange\(first_night, last_night, '\[\]'\) with &&/);
  assert.doesNotMatch(sql, /create extension/i);
  assert.match(rollback, /for all to authenticated[\s\S]*?using \(\(select public\.ecovila_app_role\(\)\) = ANY \(ARRAY\['diana'::text, 'angela'::text\]\)\)/);
  assert.match(rollback, /grant insert, update, delete, truncate on public\.pricing_tiers to anon, authenticated/);
});

test('import asserts complete matrices, historical anchors and exact equivalence without rewriting prices', () => {
  const importing = sql.slice(sql.indexOf('-- Import uses the same lock order'));
  assert.match(importing, /pg_catalog\.count\(\*\) <> 6 or pg_catalog\.count\(distinct \(nights_tier, day_type\)\) <> 6/);
  assert.match(importing, /where effective_from < c\) <> 6/);
  assert.match(importing, /public\.pricing_schedule_divergence\(c\)/);
  assert.match(importing, /if prior_date is not null then raise exception/);
  assert.match(importing, /set revision = 1/);
  assert.doesNotMatch(importing, /(?:insert into|update|delete from) public\.pricing_tiers/i);
  assert.doesNotMatch(importing, /on conflict|2027-0[1-9]-\d\d/i);
  assert.match(sql, /clock_timestamp\(\) at time zone 'Europe\/Chisinau'/);
  const lockOrder = /lock table public\.pricing_tiers in share row exclusive mode;\s*lock table public\.pricing_periods, public\.pricing_period_rates in share row exclusive mode;/g;
  assert.equal([...sql.matchAll(lockOrder)].length, 2);
});

test('apply validates NULL dry-run, guards divergence before writes and rolls back only the dry-run sentinel', () => {
  const body = functions.find(m => m[1] === 'pricing_schedule_apply')[2];
  assert.match(body, /p_expected_revision is null/);
  assert.match(body, /p_dry_run is null/);
  assert.ok(body.indexOf('pricing_schedule_divergence') < body.indexOf('insert into public.pricing_periods'));
  assert.match(body, /if p_dry_run then raise exception using errcode = 'PDRY1'/);
  assert.match(body, /exception when sqlstate 'PDRY1' then null/);
  assert.doesNotMatch(body, /when others/i);
  assert.match(body, /when exclusion_violation/);
  assert.match(body, /when unique_violation/);
  assert.match(body, /get diagnostics affected = row_count/);
  for (const hint of ['invalid_input', 'rates_invalid', 'date_in_past', 'date_too_far', 'period_too_long', 'period_not_found', 'period_started', 'period_completed', 'period_overlap', 'base_date_taken', 'revision_stale', 'cutoff_changed', 'holidays_changed', 'schedule_diverged']) {
    assert.ok(sql.includes(`'${hint}'`), hint);
  }
});
