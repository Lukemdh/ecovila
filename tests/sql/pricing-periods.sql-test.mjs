import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const engine = require('../../js/pricing.js');
const migration = readFileSync(new URL('../../supabase/migrations/20261113120000_pricing_periods.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../../supabase/ops/20261113_pricing_periods_rollback.sql', import.meta.url), 'utf8');
const foundation = readFileSync(new URL('../../supabase/migrations/20260506210000_supabase_foundation.sql', import.meta.url), 'utf8');
const modulePath = process.env.PGLITE_MODULE;
const PGlite = modulePath ? (await import(pathToFileURL(modulePath).href)).PGlite : null;
const skip = modulePath ? false : 'Set PGLITE_MODULE to a PGlite ESM entry to run the SQL integration suite.';
const actor = '11111111-1111-4111-8111-111111111111';
const keys = [1, 2, 3].flatMap(nights_tier => ['holiday', 'weekday'].map(day_type => ({ nights_tier, day_type })));
function matrix(weekday, holiday, kid = 600, longWeekday = weekday) {
  return keys.map(k => ({ ...k, adult_price: k.day_type === 'holiday' ? holiday : k.nights_tier === 1 ? weekday : longWeekday, kid_price: kid }));
}
const STD = matrix(1300, 1550, 600, 1100);
const HIGH = matrix(1500, 1800, 650, 1250);
const NEW = STD.map(r => ({ ...r, adult_price: r.adult_price + 100, kid_price: r.kid_price + 100 }));
const FEB = HIGH.map(r => ({ ...r, adult_price: r.day_type === 'holiday' ? 1550 : r.adult_price }));
const MAR1 = HIGH.map(r => ({ ...r, ...(r.nights_tier === 1 && r.day_type === 'weekday' ? { adult_price: 1300, kid_price: 600 } : {}) }));
const MAR6 = matrix(1800, 1800, 650);
const initial = keys.map(k => {
  const w = [[1100, 900], [1000, 800], [900, 700]];
  const h = [[1300, 1000], [1200, 900], [1100, 800]];
  const [adult_price, kid_price] = (k.day_type === 'holiday' ? h : w)[k.nights_tier - 1];
  return { ...k, adult_price, kid_price };
});
const live = [
  ['2026-05-06', initial], ['2026-05-08', STD], ['2026-05-09', STD], ['2026-05-10', STD],
  ['2026-06-03', HIGH], ['2026-08-31', STD], ['2026-10-01', STD], ['2026-10-24', HIGH],
  ['2026-11-02', STD], ['2026-12-20', HIGH], ['2027-01-16', STD], ['2027-02-28', FEB],
  ['2027-03-01', MAR1], ['2027-03-02', HIGH], ['2027-03-03', HIGH], ['2027-03-04', HIGH],
  ['2027-03-05', HIGH], ['2027-03-06', MAR6], ['2027-03-07', HIGH], ['2027-03-08', HIGH], ['2027-03-09', STD],
];
const sqlTest = (name, fn) => test(name, { skip }, async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const h = await harness(db);
  await fn(h);
});
function create(first = '2027-04-05', last = '2027-04-10', rates = HIGH) {
  return { op: 'create', kind: last === null ? 'base' : 'temporary', label: 'Test', first_night: first, last_night: last, rates };
}
const update = (id, values) => ({ op: 'update', id, ...values });
const archive = id => ({ op: 'archive', id });
function resolved(rows, date) {
  return keys.map(k => {
    const r = engine.findPricingRow(rows, { stayDate: date, nightsTier: k.nights_tier, dayType: k.day_type });
    return { ...k, adult_price: r.adult_price, kid_price: r.kid_price };
  });
}
async function harness(db) {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
    $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    ${foundation.match(/create or replace function public\.ecovila_app_role\(\)[\s\S]*?\$\$;/)[0]}
    ${foundation.match(/create table if not exists public\.pricing_tiers \([\s\S]*?\n\);/)[0]}
    ${foundation.match(/create table if not exists public\.holidays \([\s\S]*?\n\);/)[0]}
    create index pricing_tiers_lookup_idx on public.pricing_tiers (effective_from desc, nights_tier, day_type);
    create index holidays_date_idx on public.holidays(date);
    create unique index holidays_recurring_month_day_unique_idx on public.holidays ((extract(month from date)), (extract(day from date)));
    alter table public.pricing_tiers enable row level security;
    alter table public.holidays enable row level security;
    create policy "Public can read pricing_tiers" on public.pricing_tiers for select to anon using (true);
    create policy "CRM staff can manage pricing_tiers" on public.pricing_tiers for all to authenticated
      using ((select public.ecovila_app_role()) = any(array['diana','angela']))
      with check ((select public.ecovila_app_role()) = any(array['diana','angela']));
    create policy "Public can read holidays" on public.holidays for select to anon using (true);
    create policy "CRM staff can manage holidays" on public.holidays for all to authenticated
      using ((select public.ecovila_app_role()) = any(array['diana','angela']))
      with check ((select public.ecovila_app_role()) = any(array['diana','angela']));
    grant all on public.pricing_tiers, public.holidays to anon, authenticated, service_role;
    -- Reproduce Supabase's default grants so each new-table REVOKE is exercised.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `);
  for (const [date, rates] of live) {
    await db.query(`insert into public.pricing_tiers (nights_tier, day_type, adult_price, kid_price, effective_from)
      select (r->>'nights_tier')::int, r->>'day_type', (r->>'adult_price')::int, (r->>'kid_price')::int, $2::date
      from jsonb_array_elements($1::jsonb) r`, [JSON.stringify(rates), date]);
  }
  await db.exec("insert into public.holidays(date) values ('2000-03-08')");
  const rows = async () => (await db.query('select * from public.pricing_tiers order by effective_from, nights_tier, day_type')).rows;
  const originalRows = await rows();
  // Execute the real file verbatim in two pieces within its single transaction.
  // Freeze only the clock helper after its creation, before the import consumes it.
  const marker = migration.indexOf('-- Import uses the same lock order');
  await db.exec(migration.slice(0, marker));
  await db.exec(`create or replace function public.pricing_business_today() returns date
    language sql volatile set search_path = '' as $$
      select coalesce(nullif(pg_catalog.current_setting('test.pricing_today', true), ''), '2026-11-13')::date
    $$;`);
  await db.exec(migration.slice(marker));
  async function role(role = 'diana', dbRole = 'authenticated') {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ role: dbRole, sub: actor, app_metadata: role ? { role } : {} })]);
    await db.exec(`set role ${dbRole}`);
  }
  await role();
  const snapshot = async () => (await db.query('select public.pricing_schedule_snapshot() as result')).rows[0].result;
  const apply = async (ops, dry = false, expected = {}) => {
    const s = await snapshot();
    const params = { revision: s.revision, cutoff: s.cutoff, digest: s.holidays_digest, dry, ...expected };
    return (await db.query('select public.pricing_schedule_apply($1::jsonb, $2::bigint, $3::date, $4::text, $5::boolean) as result',
      [JSON.stringify(ops), params.revision, params.cutoff, params.digest, params.dry])).rows[0].result;
  };
  const dump = async () => {
    await db.exec('reset role');
    const result = {};
    for (const [table, order] of [['pricing_tiers', 'id'], ['pricing_periods', 'id'], ['pricing_period_rates', 'period_id,nights_tier,day_type'], ['pricing_schedule_state', 'id'], ['pricing_schedule_log', 'revision']]) {
      result[table] = (await db.query(`select coalesce(jsonb_agg(to_jsonb(t) order by ${order}), '[]'::jsonb) v from public.${table} t`)).rows[0].v;
    }
    await role();
    return JSON.stringify(result);
  };
  const expectHint = async (promise, hint, code = undefined) => assert.rejects(promise, e => {
    assert.equal(e.hint, hint, e.message);
    if (code) assert.equal(e.code, code);
    assert.doesNotThrow(() => JSON.parse(e.detail));
    return true;
  });
  const window = async (start, end, expected) => {
    const tiers = await rows();
    for (let d = start; d <= end; d = engine.addDays(d, 1)) assert.deepEqual(resolved(tiers, d), expected(d), d);
    // Real quotes exercise total-stay tiers, weekends, recurring holidays and child money.
    for (const nights of [1, 2, 3, 5]) {
      const quote = engine.calculateStayPrice({ checkIn: start, checkOut: engine.addDays(start, nights), roomType: 'hotel', adults: 2, kidsAges: [7], holidays: [{ date: '2000-03-08' }], pricingTiers: tiers });
      const tier = Math.min(nights, 3);
      const money = quote.nightlyBreakdown.map(n => {
        const dayType = engine.getDayType(n.date, [{ date: '2000-03-08' }]);
        const r = expected(n.date).find(r => r.nights_tier === tier && r.day_type === dayType);
        assert.equal(n.adultPrice, r.adult_price);
        assert.equal(n.kidPrice, r.kid_price);
        return 2 * r.adult_price + r.kid_price;
      });
      assert.equal(quote.total, money.reduce((a, b) => a + b, 0));
    }
  };
  const today = async date => db.query("select set_config('test.pricing_today', $1, false)", [date]);
  return { db, role, snapshot, apply, dump, rows, originalRows, expectHint, window, today };
}

sqlTest('deterministic import: seven periods, revision 1, unchanged projection and real-engine equivalence', async h => {
  const s = await h.snapshot();
  assert.equal(s.revision, 1);
  assert.equal(s.cutoff, '2026-11-13');
  assert.deepEqual(s.periods.map(p => [p.kind, p.first_night, p.last_night]), [
    ['base', '2026-11-02', null], ['temporary', '2026-12-20', '2027-01-15'],
    ['temporary', '2027-02-28', '2027-02-28'], ['temporary', '2027-03-01', '2027-03-01'],
    ['temporary', '2027-03-02', '2027-03-05'], ['temporary', '2027-03-06', '2027-03-06'],
    ['temporary', '2027-03-07', '2027-03-08'],
  ]);
  assert.equal(s.periods[0].status, 'ongoing');
  assert.ok(s.periods.slice(1).every(p => p.status === 'future'));
  assert.deepEqual(await h.rows(), h.originalRows);
  await h.window('2026-11-13', '2027-12-31', d => resolved(h.originalRows, d));
  await h.db.exec('reset role');
  const doc = JSON.stringify(s.periods);
  // Also compare imported period-resolution itself, not merely the untouched projection.
  const mismatch = await h.db.query(`select d::date from generate_series(date '2026-11-13', date '2027-12-31', interval '1 day') d
    where public.pricing_period_source($1::jsonb, d::date)->'rates' is distinct from public.pricing_projection_matrix(d::date)`, [doc]);
  assert.equal(mismatch.rows.length, 0);
});

sqlTest('inclusive temporary compiles a restoration boundary and prices a tier-3 stay', async h => {
  const r = await h.apply([create()]);
  assert.equal(r.revision, 2);
  assert.deepEqual(r.changed_ranges.map(x => [x.from, x.until, x.resumes_on]), [['2027-04-05', '2027-04-10', '2027-04-11']]);
  assert.deepEqual(r.changed_ranges[0].before_rates, STD);
  assert.deepEqual(r.changed_ranges[0].after_rates, HIGH);
  assert.deepEqual(r.changed_ranges[0].resumes_rates, STD);
  await h.window('2027-04-03', '2027-04-14', d => d >= '2027-04-05' && d <= '2027-04-10' ? HIGH : STD);
  const q = engine.calculateStayPrice({ checkIn: '2027-04-09', checkOut: '2027-04-12', roomType: 'hotel', adults: 2, kidsAges: [7], pricingTiers: await h.rows() });
  assert.equal(q.nightsTier, 3);
  assert.deepEqual(q.nightlyBreakdown.map(n => [n.adultPrice, n.kidPrice]), [[1250, 650], [1800, 650], [1100, 600]]);
  assert.equal(q.total, 10200);
});

sqlTest('a temporary spanning a base change resumes the CURRENT base', async h => {
  const r = await h.apply([create(), create('2027-04-08', null, NEW)]);
  await h.window('2027-04-04', '2027-04-15', d => d >= '2027-04-05' && d <= '2027-04-10' ? HIGH : d >= '2027-04-08' ? NEW : STD);
  const temp = r.segments_after.find(s => s.source_kind === 'temporary' && s.from === '2027-04-05');
  assert.equal(temp.until, '2027-04-10');
  assert.deepEqual(r.segments_after.at(-1).rates, NEW);
});

sqlTest('adjacency, cutoff-day single night, overlap and duplicate base', async h => {
  await h.apply([create('2027-04-05', '2027-04-06'), create('2027-04-07', '2027-04-08', NEW), create('2026-11-13', '2026-11-13')]);
  await h.window('2026-11-13', '2026-11-18', d => d === '2026-11-13' ? HIGH : STD);
  await h.window('2027-04-04', '2027-04-12', d => d >= '2027-04-05' && d <= '2027-04-06' ? HIGH : d >= '2027-04-07' && d <= '2027-04-08' ? NEW : STD);
  const before = await h.dump();
  await h.expectHint(h.apply([create('2027-04-06', '2027-04-07')]), 'period_overlap', 'PT409');
  await h.apply([create('2027-06-01', null)]);
  const afterBase = await h.dump();
  await h.expectHint(h.apply([create('2027-06-01', null)]), 'base_date_taken', 'PT409');
  assert.equal(await h.dump(), afterBase);
  assert.notEqual(before, afterBase);
});

sqlTest('equal-priced adjacent periods retain provenance while compilation merges redundant matrices', async h => {
  const r = await h.apply([create('2027-04-05', '2027-04-06'), create('2027-04-07', '2027-04-08')]);
  const segments = r.segments_after.filter(s => s.from >= '2027-04-05' && s.from <= '2027-04-08');
  assert.equal(segments.length, 2);
  assert.notEqual(segments[0].source_period_id, segments[1].source_period_id);
  assert.deepEqual(segments.map(s => [s.from, s.until]), [['2027-04-05', '2027-04-06'], ['2027-04-07', '2027-04-08']]);
  assert.deepEqual(r.changed_ranges.map(s => [s.from, s.until]), [['2027-04-05', '2027-04-08']]);
  assert.equal((await h.rows()).filter(r => r.effective_from === '2027-04-07').length, 0);
  await h.window('2027-04-04', '2027-04-12', d => d >= '2027-04-05' && d <= '2027-04-08' ? HIGH : STD);
});

sqlTest('future edits, shrink, move, rates and labels leave no orphan boundaries', async h => {
  await h.apply([create()]);
  const p = (await h.snapshot()).periods.at(-1);
  await h.apply([update(p.id, { last_night: '2027-04-07', label: 'Mai scurt' })]);
  await h.window('2027-04-05', '2027-04-14', d => d <= '2027-04-07' ? HIGH : STD);
  await h.apply([update(p.id, { first_night: '2027-04-06', rates: NEW, label: null })]);
  await h.window('2027-04-04', '2027-04-14', d => d >= '2027-04-06' && d <= '2027-04-07' ? NEW : STD);
  assert.equal((await h.snapshot()).periods.at(-1).label, null);
});

sqlTest('archive future periods; reject ongoing base and completed periods; enforce before-call status', async h => {
  await h.apply([create()]);
  let s = await h.snapshot();
  await h.apply([archive(s.periods.at(-1).id)]);
  await h.window('2027-04-04', '2027-04-14', () => STD);
  await h.expectHint(h.apply([archive(s.periods[0].id)]), 'period_started');
  await h.expectHint(h.apply([update(s.periods[0].id, { rates: HIGH })]), 'period_started');
  await h.apply([update(s.periods[0].id, { label: 'Permanent' })]);
  await h.today('2027-02-01');
  s = await h.snapshot();
  const old = s.periods.find(p => p.first_night === '2026-12-20');
  assert.equal(old.status, 'completed');
  await h.expectHint(h.apply([archive(old.id)]), 'period_completed');
  await h.expectHint(h.apply([update(old.id, { last_night: '2027-02-10' })]), 'period_completed');
  // Moving a future base into today in this call does not let it become uneditable mid-call.
  await h.apply([create('2027-04-01', null)]);
  const base = (await h.snapshot()).periods.find(p => p.first_night === '2027-04-01');
  await h.apply([update(base.id, { first_night: '2027-02-01' }), update(base.id, { rates: NEW })]);
  await h.window('2027-04-01', '2027-04-12', () => NEW);
});

sqlTest('ongoing temporary ends yesterday; all history survives; atomic split works', async h => {
  await h.apply([create()]);
  await h.today('2027-04-08');
  const p = (await h.snapshot()).periods.at(-1);
  assert.equal(p.status, 'ongoing');
  const history = (await h.rows()).filter(r => r.effective_from < '2027-04-08');
  await h.expectHint(h.apply([update(p.id, { rates: NEW })]), 'period_started');
  await h.expectHint(h.apply([archive(p.id)]), 'period_started');
  await h.apply([update(p.id, { last_night: '2027-04-07' })]);
  await h.window('2027-04-08', '2027-04-14', () => STD);
  assert.deepEqual((await h.rows()).filter(r => r.effective_from < '2027-04-08'), history);
  // Another ongoing temporary, then split without any intermediate public schedule.
  await h.apply([create('2027-04-08', '2027-04-12')]);
  await h.today('2027-04-10');
  const ongoing = (await h.snapshot()).periods.find(p => p.first_night === '2027-04-08');
  await h.apply([update(ongoing.id, { last_night: '2027-04-09' }), create('2027-04-10', '2027-04-12', NEW)]);
  await h.window('2027-04-10', '2027-04-16', d => d <= '2027-04-12' ? NEW : STD);
  assert.deepEqual((await h.rows()).filter(r => r.effective_from < '2027-04-08'), history);
});

sqlTest('validation: date limits, duration, shape, missing ids, six integer rates and op count', async h => {
  const before = await h.dump();
  for (const [ops, hint] of [
    [[create('2026-11-12', '2026-11-13')], 'date_in_past'],
    [[create('2028-11-13', null)], 'date_too_far'],
    [[create('2027-04-05', engine.addDays('2027-04-05', 366))], 'period_too_long'],
    [[{ ...create(), kind: 'base' }], 'invalid_input'], [[{ ...create(), last_night: null }], 'invalid_input'],
    [[{ ...create(), first_night: '2027-02-30' }], 'invalid_input'],
    [[{ ...create(), label: ' ' }], 'invalid_input'], [[{ ...create(), label: 42 }], 'invalid_input'],
    [[{ ...create(), rates: HIGH.slice(1) }], 'rates_invalid'],
    [[{ ...create(), rates: HIGH.map(() => HIGH[0]) }], 'rates_invalid'],
    ...[-1, 0, 100001, 1.5, '1500', null].map(value => [[create('2027-04-05', '2027-04-10', HIGH.map((r, i) => i ? r : { ...r, adult_price: value }))], 'rates_invalid']),
    [[create('2027-04-05', '2027-04-10', HIGH.map((r, i) => i ? r : { ...r, kid_price: -1 }))], 'rates_invalid'],
    [[update(actor, { label: 'Lipsă' })], 'period_not_found'], [[archive(actor)], 'period_not_found'],
    [[update('bad uuid', {})], 'invalid_input'], [[], 'invalid_input'], [Array(11).fill(create()), 'invalid_input'],
    [[{ ...create(), unknown: 1 }], 'invalid_input'],
  ]) {
    await h.expectHint(h.apply(ops), hint, 'PT400');
    assert.equal(await h.dump(), before);
  }
  await h.apply([create('2027-04-05', '2027-04-10', HIGH.map(r => ({ ...r, kid_price: 0, adult_price: 100000 })))]);
  await h.window('2027-04-05', '2027-04-12', d => d <= '2027-04-10' ? HIGH.map(r => ({ ...r, kid_price: 0, adult_price: 100000 })) : STD);
});

sqlTest('failed multi-op saves and previews roll back preceding operations too', async h => {
  const before = await h.dump();
  for (const dry of [false, true]) {
    await h.expectHint(h.apply([create(), create('2027-04-06', '2027-04-07')], dry), 'period_overlap', 'PT409');
    assert.equal(await h.dump(), before);
    await h.expectHint(h.apply([create('2027-04-05', null), create('2027-04-05', null)], dry), 'base_date_taken', 'PT409');
    assert.equal(await h.dump(), before);
    await h.expectHint(h.apply([create(), create('2026-11-12', '2026-11-13')], dry), 'date_in_past');
    assert.equal(await h.dump(), before);
  }
});

sqlTest('stale revision, cutoff and holidays are typed conflicts without writes; NULL rejects', async h => {
  let before = await h.dump();
  for (const [expected, hint] of [
    [{ revision: 0 }, 'revision_stale'], [{ cutoff: '2026-11-12' }, 'cutoff_changed'],
    [{ digest: 'changed' }, 'holidays_changed'], [{ dry: null }, 'invalid_input'], [{ revision: null }, 'invalid_input'],
    [{ cutoff: null }, 'invalid_input'], [{ digest: null }, 'invalid_input'],
  ]) {
    await h.expectHint(h.apply([create()], false, expected), hint);
    assert.equal(await h.dump(), before);
  }
  await h.expectHint(h.apply(null), 'invalid_input');
  const snapshot = await h.snapshot();
  await h.db.exec("reset role; insert into public.holidays(date) values ('2000-04-01')");
  await h.role();
  before = await h.dump();
  await h.expectHint(h.apply([create()], false, { digest: snapshot.holidays_digest }), 'holidays_changed', 'PT409');
  assert.equal(await h.dump(), before);
});

sqlTest('manual future projection mutation fails closed at the FIRST divergent date, including the tail', async h => {
  await h.db.exec(`reset role; insert into public.pricing_tiers(nights_tier,day_type,adult_price,kid_price,effective_from)
    values (1,'weekday',999,1,'2028-06-01')`);
  await h.role();
  const before = await h.dump();
  await assert.rejects(h.apply([create()]), e => {
    assert.equal(e.hint, 'schedule_diverged');
    assert.equal(e.code, 'PT409');
    assert.equal(JSON.parse(e.detail).date, '2028-06-01');
    return true;
  });
  assert.equal(await h.dump(), before);
});

sqlTest('ten dry runs roll back every table byte-for-byte and match the real apply preview', async h => {
  const before = await h.dump();
  let dry;
  for (let i = 0; i < 10; i++) {
    dry = await h.apply([create(), create('2027-04-08', null, NEW)], true);
    assert.equal(dry.revision, null);
    assert.equal(dry.base_revision, 1);
    assert.equal(dry.dry_run, true);
    assert.ok(dry.segments_after.filter(s => s.from >= '2027-04-05').every(s => s.speculative));
    assert.equal(await h.dump(), before);
  }
  const saved = await h.apply([create(), create('2027-04-08', null, NEW)]);
  const normalize = value => JSON.parse(JSON.stringify(value, (k, v) => k === 'source_period_id' || k === 'speculative' ? undefined : v));
  assert.deepEqual(normalize(saved.segments_before), normalize(dry.segments_before));
  assert.deepEqual(normalize(saved.segments_after), normalize(dry.segments_after));
  assert.deepEqual(saved.changed_ranges, dry.changed_ranges);
  assert.equal(saved.revision, 2);
  assert.equal((await h.snapshot()).revision, 2);
  await h.window('2027-04-05', '2027-04-16', d => d <= '2027-04-10' ? HIGH : NEW);
});

sqlTest('permissions: Diana-only RPCs, closed helpers/tables, read-only projection; anon retains reads', async h => {
  for (const role of ['angela', 'spa', '']) {
    await h.role(role);
    await assert.rejects(h.snapshot(), e => e.code === '42501');
    await assert.rejects(h.db.query("select public.pricing_schedule_apply('[]',1,'2026-11-13','',false)"), e => e.code === '42501');
  }
  await h.role('', 'anon');
  for (const sql of ['select public.pricing_schedule_snapshot()', "select public.pricing_schedule_apply('[]',1,'2026-11-13','',false)"]) {
    await assert.rejects(h.db.query(sql), e => e.code === '42501');
  }
  const helperCalls = [
    'pricing_business_today()', 'pricing_holidays_digest()', "pricing_projection_matrix('2027-04-05')",
    "pricing_periods_document('2027-04-05')", "pricing_period_source('[]','2027-04-05')",
    "pricing_period_candidates('[]','2027-04-05')", "pricing_schedule_divergence('2027-04-05')",
    "pricing_compiled_boundaries('2027-04-05')", "pricing_write_projection('2027-04-05')",
    "pricing_schedule_segments('[]','2027-04-05','{}')", "pricing_schedule_changes('[]','[]','2027-04-05')",
    "pricing_schedule_error('invalid_input','{}',false)", "pricing_validate_rates('[]')", "pricing_input_date('null')",
  ];
  for (const [role, dbRole] of [['diana', 'authenticated'], ['angela', 'authenticated'], ['spa', 'authenticated'], ['', 'anon']]) {
    await h.role(role, dbRole);
    for (const call of helperCalls) await assert.rejects(h.db.query(`select public.${call}`), e => e.code === '42501', call);
    for (const table of ['pricing_periods', 'pricing_period_rates', 'pricing_schedule_state', 'pricing_schedule_log']) {
      for (const sql of [`select * from public.${table}`, `delete from public.${table}`, `update public.${table} set ${table === 'pricing_periods' ? "label='x'" : table === 'pricing_period_rates' ? 'adult_price=1' : 'revision=2'}`, `insert into public.${table} default values`]) {
        await assert.rejects(h.db.query(sql), e => e.code === '42501', sql);
      }
    }
    for (const sql of [
      "insert into public.pricing_tiers(nights_tier,day_type,adult_price,kid_price,effective_from) values(1,'weekday',1,0,'2027-04-05')",
      'update public.pricing_tiers set adult_price=1', 'delete from public.pricing_tiers', 'truncate public.pricing_tiers',
    ]) await assert.rejects(h.db.query(sql), e => e.code === '42501');
    const count = (await h.db.query('select count(*)::int n from public.pricing_tiers')).rows[0].n;
    assert.equal(count, role === 'spa' ? 0 : 126);
  }
});

sqlTest('business-day expression observes Chisinau midnight across DST boundaries', async h => {
  const r = await h.db.query(`select
    ((timestamptz '2027-03-27 22:30:00+00' at time zone 'Europe/Chisinau')::date)::text spring,
    ((timestamptz '2026-10-24 21:30:00+00' at time zone 'Europe/Chisinau')::date)::text autumn`);
  assert.deepEqual(r.rows[0], { spring: '2027-03-28', autumn: '2026-10-25' });
  assert.match(migration, /clock_timestamp\(\) at time zone 'Europe\/Chisinau'/);
});

sqlTest('rollback restores the exact old policy/grants; old direct upsert works as Diana', async h => {
  await h.apply([create()]);
  const projection = await h.rows();
  await h.db.exec('reset role');
  await h.db.exec(rollback);
  await h.role();
  assert.deepEqual(await h.rows(), projection);
  await h.db.exec(`insert into public.pricing_tiers(nights_tier,day_type,adult_price,kid_price,effective_from)
    values(1,'weekday',1700,700,'2027-04-05') on conflict(nights_tier,day_type,effective_from)
    do update set adult_price=excluded.adult_price, kid_price=excluded.kid_price`);
  assert.equal(resolved(await h.rows(), '2027-04-05').find(r => r.nights_tier === 1 && r.day_type === 'weekday').adult_price, 1700);
  const objects = await h.db.query(`select tablename from pg_tables where schemaname='public' and tablename like 'pricing_%'`);
  assert.deepEqual(objects.rows, [{ tablename: 'pricing_tiers' }]);
  const fns = await h.db.query("select proname from pg_proc join pg_namespace on pg_namespace.oid=pronamespace where nspname='public' and proname like 'pricing_%'");
  assert.equal(fns.rows.length, 0);
  const policy = (await h.db.query("select cmd, qual, with_check from pg_policies where tablename='pricing_tiers' and policyname='CRM staff can manage pricing_tiers'")).rows[0];
  assert.equal(policy.cmd, 'ALL');
  assert.match(policy.qual, /SELECT ecovila_app_role/);
  assert.match(policy.qual, /diana.*angela/);
  assert.equal(policy.qual, policy.with_check);
  assert.equal((await h.db.query("select has_table_privilege('anon','public.pricing_tiers','INSERT,UPDATE,DELETE,TRUNCATE') ok")).rows[0].ok, true);
  const constraint = await h.db.query("select 1 from pg_constraint where conname='pricing_tiers_adult_price_positive'");
  assert.equal(constraint.rows.length, 0);
});
