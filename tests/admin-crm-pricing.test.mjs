import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { collectHtmlFiles } from '../scripts/stamp-asset-versions.mjs';
import { TOPHOST_UPLOAD_ENTRIES } from '../scripts/prepare-tophost-upload.mjs';

const require = createRequire(import.meta.url);
const pricing = require('../js/pricing.js');
const root = path.resolve(import.meta.dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const rates = (adult = 1000) => [1, 2, 3].flatMap((nights_tier) => ['weekday', 'holiday'].map((day_type) => ({
  nights_tier, day_type, adult_price: adult + nights_tier * 10 + (day_type === 'holiday' ? 100 : 0), kid_price: nights_tier * 10,
})));
const base = (id, first_night, status = 'ongoing', adult = 1000) => ({ id, kind: 'base', label: null, first_night, last_night: null, status, rates: rates(adult) });
const special = (id, first_night, last_night, status = 'future', label = '8 Martie') => ({ id, kind: 'temporary', label, first_night, last_night, status, rates: rates(2000) });
const snapshot = (periods = [base('base', '2026-11-02')]) => ({ revision: 7, cutoff: '2027-03-03', holidays_digest: 'digest-1', periods });
const holidays = [{ date: '2000-03-08', label: '8 Martie' }];
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
function deferred() {
  let resolve;
  const promise = new Promise((yes) => { resolve = yes; });
  return { promise, resolve };
}
function load(extras = {}) {
  const sandbox = { EcoVilaPricing: pricing, Date, Intl, setTimeout() { return 1; }, clearTimeout() {}, ...extras };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('admin/js/crm-pricing.js'), sandbox);
  return sandbox;
}
const api = load().EcoVilaCrmPricing;

describe('ADR-120 pricing period helpers', () => {
  it('maps unordered six-rate sets to three rows and four columns without losing free child prices', () => {
    const input = rates();
    input[0].kid_price = 0;
    const grid = api.ratesToGrid(input.slice().reverse());
    assert.deepEqual(plain(grid), [[1010, 0, 1110, 10], [1020, 20, 1120, 20], [1030, 30, 1130, 30]]);
    assert.deepEqual(plain(api.gridToRates(grid)), input);
    grid[0][0] = '';
    assert.equal(Number.isNaN(api.gridToRates(grid)[0].adult_price), true);
  });

  it('diffs the correct individual cells independent of rate ordering', () => {
    const before = rates();
    const after = rates();
    after[3].kid_price = 0;
    const diff = plain(api.changedCells(before.slice().reverse(), after));
    assert.deepEqual(diff, [[false, false, false, false], [false, false, false, true], [false, false, false, false]]);
    const html = api.renderGrid(after, { before });
    assert.equal((html.match(/ is-changed/g) || []).length, 1);
    assert.equal((html.match(/crm-price-grid__before/g) || []).length, 1);
    assert.equal((html.match(/crm-price-grid__after/g) || []).length, 1);
    assert.match(html, /<td class="crm-price-grid__cell">1010<\/td>/);
    assert.match(html, /<td class="crm-price-grid__cell is-changed"><span class="crm-price-grid__before">20<\/span> → <span class="crm-price-grid__after">0<\/span><\/td>/);
    assert.match(html, /crm-price-grid--diff/);
    assert.match(html, /crm-price-grid__before/);
    assert.match(html, /crm-price-grid__after/);
  });

  it('enumerates inclusive nights, distinguishes Saturday from Friday and explains holiday eves', () => {
    const list = plain(api.nightList('2027-03-05', '2027-03-08', holidays));
    assert.deepEqual(list.map((item) => [item.date, item.premium, item.reason]), [
      ['2027-03-05', false, ''],
      ['2027-03-06', true, 'sâmbătă → duminică'],
      ['2027-03-07', true, 'ajun de 8 Martie'],
      ['2027-03-08', false, ''],
    ]);
    assert.equal(api.nightList('2027-03-07', '2027-03-07', [{ date: '2000-03-08' }])[0].reason, 'ajun de 08.03');
    assert.equal(api.lastDepartureDate('2027-03-08'), '2027-03-09');
    assert.equal(api.lastDepartureDate('2028-02-28'), '2028-02-29');
    assert.equal(api.dayBeforeISO('2027-01-01'), '2026-12-31');
    assert.equal(api.formatScheduleDate('2027-03-08'), '08.03.2027');
  });

  it('uses UTC for human helpers and compresses long periods', () => {
    assert.equal(api.dateHelper({ kind: 'temporary', first_night: '2027-03-03', last_night: '2027-03-08' }), '6 nopți: 3, 4, 5, 6, 7, 8 martie · ultima plecare: 9 martie 2027');
    assert.equal(api.dateHelper({ kind: 'temporary', first_night: '2027-03-05', last_night: '2027-04-18' }), '45 de nopți · ultima plecare: 19 aprilie 2027');
    assert.equal(api.dateHelper({ kind: 'base', first_night: '2027-01-01' }), 'Se aplică din 1 ianuarie 2027 până la următorul tarif standard');
    assert.equal(api.periodDates(base('b', '2027-01-01'), [base('b', '2027-01-01'), base('c', '2027-06-01')]), 'din 01.01.2027 până la 31.05.2027');
  });


  it('uses the Romanian count helper consistently for nights, villas and stay guests', () => {
    const counts = [1, 2, 19, 20, 21, 100, 101, 119, 120];
    const separators = ['', '', '', ' de', ' de', ' de', '', '', ' de'];
    counts.forEach((count, index) => {
      const expected = (one, many) => `${count}${separators[index]} ${count === 1 ? one : many}`;
      const first = '2027-01-01';
      const last = pricing.addDays(first, count - 1);
      const period = special('count', first, last);
      assert.ok(api.dateHelper(period).startsWith(expected('noapte', 'nopți')));
      assert.ok(api.periodDates(period, []).includes(` · ${expected('noapte', 'nopți')} · `));
      const review = api.renderReview({ changed_ranges: [] }, count);
      assert.ok(review.includes(`${expected('vilă', 'vile')} ${count === 1 ? 'are' : 'au'} deja rezervări `
        + 'în aceste nopți. Salvarea nu le schimbă suma;'));
      const stay = api.renderStayResult({
        total: 600, nights: count, nightsTier: 1, units: count,
        billable: { billableAdults: count, billableKids: count, freeKids: count }, nightlyBreakdown: [],
      }, []);
      for (const [one, many] of [
        ['noapte', 'nopți'], ['unitate', 'unități'], ['adult', 'adulți'],
        ['copil', 'copii'], ['copil gratuit', 'copii gratuiți'],
      ]) assert.ok(stay.includes(expected(one, many)), `${count}: ${many}`);
    });
  });

  it('omits duplicate dates in single-night specials and review range headings', () => {
    const period = special('one', '2027-02-28', '2027-02-28');
    const expected = '28.02.2027 · 1 noapte · ultima plecare 01.03.2027';
    assert.equal(api.periodDates(period, []), expected);
    assert.ok(api.renderPeriodCard(period, []).includes(expected));
    const review = api.renderReview({ changed_ranges: [{
      from: period.first_night, until: period.last_night, before_rates: rates(), after_rates: rates(2000),
    }] }, 0);
    assert.match(review, /<h4>28\.02\.2027<\/h4>/);
    assert.doesNotMatch(review, /28\.02\.2027 – 28\.02\.2027/);
  });

  it('prefixes the today source only with an actual special label', () => {
    const period = special('active', '2027-03-01', '2027-03-08', 'ongoing', null);
    const html = api.renderPeriods(snapshot([base('b', '2026-11-02'), period]));
    assert.match(html, /<p>Perioadă specială 01\.03\.2027 – 08\.03\.2027<\/p>/);
    assert.doesNotMatch(html, /Perioadă specială · perioadă specială/);
    period.label = '<Martie>';
    assert.match(api.renderPeriods(snapshot([period])), /&lt;Martie&gt; · perioadă specială 01\.03\.2027/);
  });

  it('resolves standards ignoring specials and returns an adjacent special before resuming the latest base', () => {
    const winter = special('winter', '2026-12-20', '2027-01-15');
    const adjacent = special('adjacent', '2027-01-16', '2027-01-17');
    const schedule = snapshot([base('old', '2026-11-02'), base('new', '2027-01-01'), winter, adjacent]);
    assert.equal(api.resolveStandard(schedule, '2027-01-02').id, 'new');
    assert.equal(api.resolvePeriod(schedule, '2027-01-02').id, 'winter');
    assert.equal(api.afterSpecial(schedule, winter).period.id, 'adjacent');
    assert.equal(api.afterSpecial(schedule, adjacent).period.id, 'new');
    assert.equal(api.resolveStandard(schedule, '2020-01-01'), null);
    const next = api.nextChange({ ...schedule, cutoff: '2026-12-25' });
    assert.equal(next.from, '2027-01-16', 'a standard starting under a special is not the next visible change');
  });

  it('builds only changed update keys and all operation modes, including atomic special splits', () => {
    const period = special('s', '2027-03-03', '2027-03-08');
    const form = { ...period, label: ' Paște ' };
    assert.deepEqual(plain(api.buildOps('edit', form, period, '2027-03-03')), [{ op: 'update', id: 's', label: 'Paște' }]);
    assert.deepEqual(plain(api.buildOps('archive', form, period, '2027-03-03')), [{ op: 'archive', id: 's' }]);
    assert.deepEqual(plain(api.buildOps('end', form, period, '2027-03-03')), [{ op: 'update', id: 's', last_night: '2027-03-08' }]);
    const split = plain(api.buildOps('split', form, period, '2027-03-03'));
    assert.equal(split.length, 2);
    assert.deepEqual(split[0], { op: 'update', id: 's', last_night: '2027-03-02' });
    assert.deepEqual(split[1], { op: 'create', kind: 'temporary', label: 'Paște', first_night: '2027-03-03', last_night: '2027-03-08', rates: period.rates });
    assert.deepEqual(plain(api.buildOps('create-special', form, null, '2027-03-03')), [split[1]]);
    const std = { ...base('b', '2027-03-03'), label: '' };
    const create = { op: 'create', kind: 'base', label: null, first_night: '2027-03-03', last_night: null, rates: std.rates };
    assert.deepEqual(plain(api.buildOps('create-standard', std, null, '2027-03-03')), [create]);
    assert.deepEqual(plain(api.buildOps('split', std, std, '2027-03-03')), [create]);
    const changed = { ...form, rates: rates(3000) };
    assert.deepEqual(plain(api.buildOps('edit', changed, period, '2027-03-03'))[0].rates, changed.rates);
  });

  it('prechecks historical nights, rates, overlap and duplicate standard dates but permits ending yesterday', () => {
    const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
    const schedule = snapshot([base('b', '2026-11-02'), ongoing]);
    const form = { ...ongoing, first_night: '2027-03-03' };
    assert.equal(api.validateForm('split', form, ongoing, schedule), null);
    assert.equal(api.validateForm('end', { ...ongoing, last_night: '2027-03-02' }, ongoing, schedule), null);
    assert.match(api.validateForm('end', { ...ongoing, last_night: '2027-03-01' }, ongoing, schedule).message, /Ultima noapte/);
    assert.match(api.validateForm('create-special', { ...form, first_night: '2027-03-02' }, null, schedule).message, /trecut/);
    assert.match(api.validateForm('create-special', { ...form, first_night: '2027-02-30' }, null, schedule).message, /calendaristice/);
    const conflict = api.validateForm('create-special', form, null, schedule);
    assert.equal(conflict.message, 'Se suprapune cu „8 Martie” (01.03.2027 – 08.03.2027).');
    assert.equal(conflict.conflict.id, 's');
    for (const [key, value] of [['adult_price', 0], ['adult_price', 1.1], ['adult_price', 100001], ['kid_price', -1], ['kid_price', NaN], ['kid_price', 100001]]) {
      const invalidRates = rates(); invalidRates[0][key] = value;
      assert.match(api.validateForm('split', { ...form, rates: invalidRates }, ongoing, schedule).message, /întregi/);
    }
    const withZeroKid = rates(); withZeroKid[0].kid_price = 0;
    assert.equal(api.validateForm('split', { ...form, rates: withZeroKid }, ongoing, schedule), null);
    assert.ok(api.validateForm('create-standard', base('new', '2026-11-02'), null, { ...schedule, cutoff: '2026-11-02' }).conflict);
  });

  it('invalidates reviews on form changes and maps every stale/server hint to Romanian feedback', () => {
    const model = { version: 1, form: { label: 'a' } };
    model.review = { version: 1, signature: JSON.stringify(model.form) };
    assert.equal(api.reviewIsCurrent(model), true);
    model.form.label = 'b';
    assert.equal(api.reviewIsCurrent(model), false);
    api.invalidateReview(model);
    assert.equal(model.review, null);
    assert.equal(model.version, 2);
    for (const hint of ['revision_stale', 'cutoff_changed', 'holidays_changed']) assert.equal(api.errorMessage({ hint, message: 'server' }), 'Programul de prețuri s-a schimbat între timp. Am reîncărcat datele — verifică din nou.');
    assert.equal(api.errorMessage({ hint: 'schedule_diverged' }), 'Prețurile au fost modificate din afara CRM-ului. Salvarea este blocată până când administratorul le sincronizează.');
    for (const hint of ['not_allowed', 'invalid_input', 'rates_invalid', 'date_in_past', 'date_too_far', 'period_too_long', 'period_not_found', 'period_started', 'period_completed', 'period_overlap', 'base_date_taken']) assert.equal(api.errorMessage({ hint, message: `Mesaj ${hint}` }), `Mesaj ${hint}`);
  });

  it('renders escaped labels, badges/actions for each status, interleaved cards and read-only history', () => {
    const malicious = '<img src=x onerror="alert(1)">';
    const ongoing = special('ongoing', '2027-03-01', '2027-03-08', 'ongoing', malicious);
    const future = special('future', '2027-03-09', '2027-03-10');
    const completed = special('completed', '2026-12-20', '2027-01-15', 'completed');
    const std = base('std', '2027-03-12', 'future');
    const schedule = snapshot([std, future, base('base', '2026-11-02'), ongoing, completed]);
    const html = api.renderPeriods(schedule);
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.match(html, /Tarife active azi · 03\.03\.2027/);
    assert.match(html, /Următoarea schimbare: 09\.03\.2027/);
    assert.match(html, /După perioadă, din 09\.03\.2027/);
    assert.match(html, /03\.03\.2027|01\.03\.2027 – 08\.03\.2027 · 8 nopți · ultima plecare 09\.03\.2027/);
    assert.ok(html.indexOf('data-period-id="future"') < html.indexOf('data-period-id="std"'));
    assert.match(html, /<details class="crm-period-history"><summary>Perioade încheiate \(1\)/);
    const ongoingHtml = api.renderPeriodCard(ongoing, schedule);
    assert.match(ongoingHtml, /Activă acum/);
    assert.match(ongoingHtml, /Specială · revine automat/);
    assert.match(ongoingHtml, /Schimbă prețurile de azi/);
    assert.match(ongoingHtml, /Schimbă ultima noapte/);
    assert.doesNotMatch(ongoingHtml, /data-price-action="(?:edit|archive)"/);
    const standardHtml = api.renderPeriodCard(base('base', '2026-11-02'), schedule);
    assert.match(standardHtml, /Standard · permanent/);
    assert.doesNotMatch(standardHtml, /Schimbă ultima noapte/);
    assert.match(api.renderPeriodCard(future, schedule), /Programată[\s\S]*Modifică[\s\S]*Șterge/);
    assert.doesNotMatch(api.renderPeriodCard(completed, schedule), /<button|<input/);
    assert.match(api.renderPeriods(snapshot([])), /Nu există tarife active\.[\s\S]*Nu există perioade programate\.[\s\S]*Nu există perioade încheiate\./);
  });

  it('renders reviews with changed cells, return rates and honest booking impact including read failure', () => {
    const after = rates(); after[0].adult_price = 3333;
    const result = { changed_ranges: [{ from: '2027-03-03', until: '2027-03-08', before_rates: rates(), after_rates: after, resumes_on: '2027-03-09', resumes_rates: rates() }] };
    const html = api.renderReview(result, 2);
    assert.match(html, /03\.03\.2027 – 08\.03\.2027/);
    assert.equal((html.match(/ is-changed/g) || []).length, 1);
    assert.match(html, /Din 09\.03\.2027 se aplică/);
    assert.match(html, /2 vile au deja rezervări în aceste nopți\. Salvarea nu le schimbă suma; o editare ulterioară în Situația zilnică le poate recalcula\./);
    assert.doesNotMatch(api.renderReview(result, 0), /crm-price-review__bookings/);
    assert.match(api.renderReview(result, null), /Nu am putut verifica rezervările existente\./);
    assert.match(api.renderReview({ changed_ranges: [] }, 0), /Nicio noapte nu își schimbă prețul\./);
    assert.match(api.renderReview({ changed_ranges: [{ from: '2027-01-01', until: null, before_rates: [], after_rates: rates() }] }, 0), /din 01\.01\.2027/);
  });

  it('shows recurring holiday eve copy, including year and month boundaries, and escapes labels', () => {
    assert.equal(api.holidayNight(holidays[0]), 'Se taxează ca weekend noaptea 7 → 8 martie');
    assert.equal(api.holidayNight({ date: '2000-03-01' }),
      'Se taxează ca weekend noaptea 28 februarie → 1 martie (29 februarie în anii bisecți)');
    assert.equal(api.holidayNight({ date: '2000-02-29' }), 'Se taxează ca weekend noaptea 28 → 29 februarie');
    assert.equal(api.holidayNight({ date: '2000-01-01' }), 'Se taxează ca weekend noaptea 31 decembrie → 1 ianuarie');
    assert.throws(() => api.toRecurringHolidayDate({ month: 4, day: 31 }), /zi și o lună valide/);
    assert.equal(api.toRecurringHolidayDate({ month: 2, day: 29 }), '2000-02-29');
    assert.match(api.renderHolidays([{ date: '2000-03-08', label: '<script>' }]), /&lt;script&gt;/);
    assert.match(api.renderHolidays([]), /crm-empty/);
  });

  it('checks stays with the exact public calculator and renders nightly prices and billing floors', () => {
    const tiers = rates().map((rate) => ({ ...rate, effective_from: '2026-01-01' }));
    const form = { roomType: 'large', checkIn: '2027-03-05', checkOut: '2027-03-09', adults: '4', kidsAges: '5, 1', units: '' };
    const result = api.calculateStay(form, tiers, holidays);
    const expected = pricing.calculateStayPrice({ ...form, adults: 4, kidsAges: [5, 1], units: undefined, pricingTiers: tiers, holidays });
    assert.deepEqual(plain(result), expected);
    const html = api.renderStayResult(result, holidays);
    assert.match(html, /4 nopți · tarif „3\+ nopți” · 1 unitate · facturat: 4 adulți, 1 copil, 1 copil gratuit/);
    assert.match(html, /Vi 05\.03\.2027[\s\S]*Obișnuită/);
    assert.match(html, /Sâ 06\.03\.2027[\s\S]*Weekend/);
    assert.match(html, /Du 07\.03\.2027[\s\S]*Ajun de sărbătoare/);
    assert.match(html, /crm-stay-check__total/);
    for (const fields of [{ adults: '0' }, { adults: '1.5' }, { kidsAges: '0' }, { kidsAges: '18' }, { kidsAges: '5,' }, { units: '0' }, { units: '1.5' }, { checkOut: '2027-03-05' }, { checkIn: '' }, { roomType: 'bad' }]) assert.throws(() => api.calculateStay({ ...form, ...fields }, tiers, holidays));
    assert.throws(() => api.calculateStay(form, [], holidays), /Tarifele nu sunt disponibile/);
  });
});

// Minimal DOM controls: the form's generated inputs are parsed so handlers use
// their real data attributes, field values and delegated events.
function element(attributes = {}) {
  const classes = new Set((attributes.class || '').split(' ').filter(Boolean));
  const handlers = new Map();
  const control = {
    attributes: { ...attributes }, dataset: {}, value: attributes.value || '', hidden: false, disabled: false, open: false, innerHTML: '', textContent: '',
    classList: { add: (...names) => names.forEach((name) => classes.add(name)), remove: (...names) => names.forEach((name) => classes.delete(name)), contains: (name) => classes.has(name), toggle(name, force) { const yes = force ?? !classes.has(name); if (yes) classes.add(name); else classes.delete(name); return yes; } },
    addEventListener(name, callback) { handlers.set(name, callback); },
    fire(name, event = {}) { return handlers.get(name)?.({ preventDefault() {}, currentTarget: control, ...event }); },
    setAttribute(name, value) { this.attributes[name] = value; },
    hasAttribute(name) { return Object.hasOwn(this.attributes, name); },
    matches(selector) { const key = /^\[([^\]]+)\]$/.exec(selector)?.[1]; return key ? this.hasAttribute(key) : false; },
    closest(selector) { return selector === 'button' ? (this.tag === 'button' ? this : null) : selector === 'td' ? (this.cell ||= element()) : this.matches(selector) ? this : null; },
    focus() { this.focused = true; },
    showModal() { this.open = true; },
    close() { this.open = false; this.fire('close'); },
  };
  for (const [key, value] of Object.entries(attributes)) if (key.startsWith('data-')) control.dataset[key.slice(5).replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase())] = value;
  return control;
}
function parseAttributes(text) {
  return Object.fromEntries([...text.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((match) => [match[1], (match[2] || '').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')]));
}
// Match browser semantics: every other live instance receives a queued message,
// including instances in the sender's tab; the posting instance never receives it.
function broadcastNetwork() {
  const channels = [];
  class BroadcastChannel {
    constructor(name) {
      this.name = name;
      channels.push(this);
    }
    postMessage(message) {
      this.message = plain(message);
      for (const peer of channels) {
        if (peer === this || peer.closed || peer.name !== this.name) continue;
        setTimeout(() => {
          if (!peer.closed) peer.onmessage?.({ data: plain(message) });
        }, 0);
      }
    }
    close() { this.closed = true; }
  }
  return { channels, BroadcastChannel };
}

function harness(options = {}) {
  const fixed = new Map();
  for (const name of ['price-periods', 'holiday-list', 'price-dialog', 'price-editor', 'price-fields', 'price-review', 'price-review-body', 'price-submit', 'price-confirm', 'price-back', 'price-error', 'price-title', 'crm-toast', 'holiday-error', 'stay-error', 'stay-result', 'stay-form', 'stay-room-type', 'add-holiday-form']) fixed.set(`[data-${name}]`, element({ [`data-${name}`]: '' }));
  const cancel = element({ 'data-price-cancel': '' });
  const panel = element(); panel.classList.add('is-active');
  fixed.set('[data-panel="pricing"]', panel);
  const views = ['periods', 'stay', 'holidays'].map((view) => element({ 'data-price-view': view }));
  const panels = ['periods', 'stay', 'holidays'].map((view) => element({ 'data-price-view-panel': view }));
  let dynamic = [];
  let fieldHtml = '';
  Object.defineProperty(fixed.get('[data-price-fields]'), 'innerHTML', { get: () => fieldHtml, set(html) {
    fieldHtml = html;
    dynamic = [...html.matchAll(/<(input|select|button|p|div)\b([^>]*)>/g)].map((match) => {
      const control = element(parseAttributes(match[2])); control.tag = match[1];
      if (control.tag === 'select') control.value = /<option value="([^"]*)"/.exec(html.slice(match.index).split('</select>')[0])?.[1] || '';
      return control;
    });
  } });
  const select = (selector) => fixed.get(selector) || dynamic.find((control) => control.matches(selector)) || null;
  const stayFields = Object.fromEntries(Object.entries({ roomType: 'large', checkIn: '2027-03-05', checkOut: '2027-03-09', adults: '4', kidsAges: '5, 1', units: '' }).map(([name, value]) => [`[name="${name}"]`, element({ value })]));
  fixed.get('[data-stay-form]').querySelector = (selector) => stayFields[selector] || null;
  const holidayFields = Object.fromEntries([['[data-holiday-day]', '8'], ['[data-holiday-month]', '3'], ['[data-holiday-label]', ' Nouă ']].map(([selector, value]) => [selector, element({ value })]));
  const addHolidayButton = element();
  fixed.get('[data-add-holiday-form]').querySelector = (selector) => selector === 'button[type="submit"]' ? addHolidayButton : holidayFields[selector] || null;
  fixed.get('[data-add-holiday-form]').reset = () => { Object.values(holidayFields).forEach((field) => { field.value = ''; }); };

  const selectAll = (selector) => selector.includes(',') ? selector.split(',').flatMap((part) => selectAll(part.trim())) : selector === '[data-price-cancel]' ? [cancel] : selector === '[data-price-view]' ? views : selector === '[data-price-view-panel]' ? panels : dynamic.filter((control) => control.matches(selector)).concat(fixed.has(selector) ? [fixed.get(selector)] : []);
  const events = [];
  const network = options.network || broadcastNetwork();
  const broadcasts = network.channels;
  const documentHandlers = new Map();
  const calls = [];
  let currentSnapshot = options.snapshot || snapshot();
  let applyHandler = options.apply || (async () => ({ data: { dry_run: true, changed_ranges: [] } }));
  let snapshotFailure = null;
  let snapshotHandler = null;
  let holidayReads = 0;
  let tierReads = 0;
  const database = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args: plain(args || {}) });
      if (name === 'pricing_schedule_snapshot') {
        if (snapshotHandler) return snapshotHandler();
        return snapshotFailure ? { error: snapshotFailure } : { data: currentSnapshot };
      }
      return applyHandler(args);
    },
    from(table) {
      const query = { table, filters: [] };
      database.push(query);
      const builder = {
        select(value) { query.select = value; return this; },
        is(...value) { query.filters.push(['is', ...value]); return this; },
        neq(...value) { query.filters.push(['neq', ...value]); return this; },
        gt(...value) { query.filters.push(['gt', ...value]); return this; },
        lte(...value) { query.filters.push(['lte', ...value]); return this; },
        order(...value) { query.order = value; return this; },
        async range(from, until) { query.range = [from, until]; return options.bookingsError ? { error: new Error('denied') } : { data: options.bookings || [] }; },
      };
      return builder;
    },
  };
  const sandbox = load({
    document: {
      querySelector: select, querySelectorAll: selectAll,
      addEventListener(type, callback) {
        const callbacks = documentHandlers.get(type) || [];
        callbacks.push(callback);
        documentHandlers.set(type, callbacks);
      },
      dispatchEvent(event) {
        events.push(event.type);
        for (const callback of documentHandlers.get(event.type) || []) callback(event);
      },
    },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
    ...(options.noBroadcast ? {} : { BroadcastChannel: network.BroadcastChannel }),
    EcoVilaSupabase: {
      async fetchHolidays() { holidayReads += 1; return holidays; },
      async fetchPricingTiers() { tierReads += 1; return rates().map((rate) => ({ ...rate, effective_from: '2026-01-01' })); },
      async insertHoliday(...args) { options.onHoliday?.('insert', args); },
      async deleteHoliday(...args) { options.onHoliday?.('delete', args); },
    },
  });
  const api = sandbox.EcoVilaCrmPricing;
  api.init({ client, session: { user: { id: 'staff' } }, setAlert() {} });
  function change(selector, value) {
    const target = select(selector); assert.ok(target, selector); target.value = value;
    fixed.get('[data-price-editor]').fire('input', { target });
  }
  function click(selector) {
    const target = select(selector); assert.ok(target, selector);
    fixed.get('[data-price-editor]').fire('click', { target });
  }
  return { api, select, selectAll, fixed, views, panels, broadcasts, network, events, calls, database, change, click, sandbox,
    setSnapshot(value) { currentSnapshot = value; }, failSnapshot(error) { snapshotFailure = error; },
    setSnapshotHandler(callback) { snapshotHandler = callback; },
    setApply(callback) { applyHandler = callback; }, get holidayReads() { return holidayReads; }, get tierReads() { return tierReads; },
  };
}

async function dashboardHarness(options = {}) {
  const h = harness(options);
  await flush();
  const dashboardPanel = element();
  dashboardPanel.classList.add('is-active');
  h.fixed.set('[data-panel="dashboard"]', dashboardPanel);
  let reloads = 0;
  let reload = async () => {};
  const alerts = [];
  h.sandbox.setInterval = () => 1;
  h.sandbox.EcoVilaCrmSidebar = { init(_context, state) {
    state.reload = () => { reloads += 1; return reload(); };
  } };
  vm.runInNewContext(read('admin/js/crm-calendar.js'), h.sandbox);
  vm.runInNewContext(read('admin/js/crm-dashboard.js'), h.sandbox);
  const subscription = { on() { return this; }, subscribe() { return this; } };
  h.sandbox.EcoVilaCrmDashboard.init({
    client: { channel: () => subscription }, setAlert: (message) => alerts.push(message),
  });
  await flush();
  Object.defineProperty(h, 'reloads', { get: () => reloads });
  return Object.assign(h, {
    dashboardPanel, alerts, setReload(callback) { reload = callback; },
  });
}

function dialogValues(h) {
  const fields = ['label', 'first', 'last', 'start'];
  return {
    fields: fields.map((name) => h.select(`[data-price-${name}]`)?.value),
    rates: h.selectAll('[data-price-cell]').map((input) => input.value),
    error: h.select('[data-price-error]').innerHTML,
    errorHidden: h.select('[data-price-error]').hidden,
    reviewHidden: h.select('[data-price-review]').hidden,
    editorHidden: h.select('[data-price-editor]').hidden,
    title: h.select('[data-price-title]').textContent,
  };
}

describe('ADR-120 pricing dialog and RPC flow', () => {
  it('loads on first activation, skips reload with an open dialog and refreshes on return', async () => {
    const h = harness();
    assert.match(h.select('[data-price-periods]').innerHTML, /Se încarcă/);
    await flush();
    assert.match(h.select('[data-price-periods]').innerHTML, /Tarife active azi/);
    assert.equal(h.calls.length, 1);
    h.api.openEditor('create-special');
    h.api.showPanel();
    assert.equal(h.calls.length, 1);
    h.select('[data-price-dialog]').close();
    h.api.showPanel();
    await flush();
    assert.equal(h.calls.length, 2);
    h.failSnapshot({ message: '<read failed>' });
    await assert.rejects(h.api.loadPricing());
    assert.match(h.select('[data-price-periods]').innerHTML, /&lt;read failed&gt;[\s\S]*data-price-retry/);
    h.failSnapshot(null);
    await h.api.loadPricing();
    assert.match(h.select('[data-price-periods]').innerHTML, /Tarife active azi/);
  });


  it('shows the single-night description in starting-price options', async () => {
    const period = special('one', '2027-02-28', '2027-02-28', 'completed');
    const h = harness({ snapshot: snapshot([base('base', '2026-11-02'), period]) });
    await flush();
    h.api.openEditor('create-special');
    assert.match(h.select('[data-price-fields]').innerHTML,
      /<option value="one">8 Martie · 28\.02\.2027 · 1 noapte · ultima plecare 01\.03\.2027<\/option>/);
  });

  it('ignores the back button after the dialog has closed', async () => {
    const h = harness();
    await flush();
    h.api.openEditor('create-special');
    h.select('[data-price-dialog]').close();
    assert.doesNotThrow(() => h.select('[data-price-back]').fire('click'));
    assert.equal(h.select('[data-price-submit]').focused, undefined);
  });

  it('reloads the panel instead of opening a deleted period', async () => {
    const h = harness();
    await flush();
    h.setSnapshot({ ...snapshot(), revision: 8 });
    const button = element({ 'data-price-action': 'edit', 'data-period-id': 'deleted' });
    assert.doesNotThrow(() => h.select('[data-price-periods]').fire('click', { target: button }));
    await flush();
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
    assert.equal(h.select('[data-price-dialog]').open, false);
    assert.match(h.select('[data-price-periods]').innerHTML, /Tarife active azi/);
    // Also guard callers holding an old period object that is absent from the current snapshot.
    assert.doesNotThrow(() => h.api.openEditor('edit', special('deleted', '2027-03-10', '2027-03-11')));
    await flush();
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 3);
    assert.equal(h.select('[data-price-dialog]').open, false);
  });

  it('offers escaped conflict actions for both PostgREST conflict detail shapes', async () => {
    for (const hint of ['period_overlap', 'base_date_taken']) {
      const conflict = { id: 'server"<id>', label: '<server>', first_night: '2027-03-03', last_night: '2027-03-08' };
      const detail = hint === 'period_overlap' ? { op: 1, conflicts: [conflict] } : { op: 1, conflict };
      const h = harness({ apply: async () => ({ error: { hint, message: 'Conflict <server>', details: JSON.stringify(detail) } }) });
      await flush();
      h.api.openEditor(hint === 'period_overlap' ? 'create-special' : 'create-standard');
      h.change('[data-price-label]', 'Păstrează');
      await h.api.reviewSave();
      assert.match(h.select('[data-price-error]').innerHTML,
        /data-price-open-conflict="server&quot;&lt;id&gt;">Deschide perioada/);
      assert.match(h.select('[data-price-error]').innerHTML, /Conflict &lt;server&gt;/);
      assert.equal(h.select('[data-price-label]').value, 'Păstrează');
      // Malformed and missing details must still render the error without an action.
      for (const details of ['invalid JSON', JSON.stringify({ op: 1 })]) {
        h.setApply(async () => ({ error: { hint, message: 'Conflict', details } }));
        await h.api.reviewSave();
        assert.doesNotMatch(h.select('[data-price-error]').innerHTML, /data-price-open-conflict/);
      }
    }
  });

  it('does not reload or mark the sending editor stale when another same-tab instance receives a broadcast', async () => {
    const h = harness();
    await flush();
    const observer = new h.network.BroadcastChannel('ecovila-pricing');
    const messages = [];
    observer.onmessage = (event) => messages.push(event.data);
    h.api.openEditor('create-special');
    h.change('[data-price-label]', 'Păstrează');
    await h.api.reviewSave();
    h.api.broadcastChange();
    await flush();
    assert.equal(messages.length, 1);
    assert.deepEqual(messages[0], { type: 'changed', id: h.broadcasts[0].message.id });
    assert.equal(typeof messages[0].id, 'string');
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 1);
    assert.equal(h.select('[data-price-review]').hidden, false);
    assert.equal(h.select('[data-price-error]').hidden, true);
    assert.equal(h.select('[data-price-label]').value, 'Păstrează');
  });

  it('debounces dashboard DOM/channel notifications and defers hidden dashboards until activation', async () => {
    for (const noBroadcast of [false, true]) {
      const h = await dashboardHarness({ noBroadcast });
      assert.equal(h.reloads, 1, 'initial dashboard load');
      h.api.openEditor('create-special');
      await h.api.reviewSave();
      await h.api.confirmSave();
      await flush();
      assert.equal(h.reloads, 2, 'one dashboard reload for the debounced DOM/channel burst');
      assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
      assert.equal(h.select('[data-price-error]').hidden, true);

      h.api.broadcastChange();
      h.api.broadcastChange();
      assert.equal(h.reloads, 2, 'wait for the queued notification burst to settle');
      await flush();
      assert.equal(h.reloads, 3);
      h.dashboardPanel.classList.remove('is-active');
      h.api.broadcastChange();
      await flush();
      assert.equal(h.reloads, 3);
      h.dashboardPanel.classList.add('is-active');
      h.sandbox.EcoVilaCrmDashboard.showPanel();
      await flush();
      assert.equal(h.reloads, 4);
    }
  });

  it('reloads the saving dashboard once per change across DOM events and later channel tasks', async () => {
    const h = await dashboardHarness();
    const details = [];
    h.sandbox.document.addEventListener('ecovila:pricing-changed', (event) => details.push(event.detail));
    for (let change = 0; change < 2; change += 1) {
      h.api.broadcastChange();
      await flush();
      assert.equal(h.reloads, change + 2, 'the later channel task must not reload the same change again');
      assert.equal(typeof details[change].id, 'string');
      assert.ok(details[change].id.length > 0);
      assert.deepEqual(h.broadcasts[0].message, { type: 'changed', id: details[change].id });
    }
    assert.notEqual(details[0].id, details[1].id, 'separate changes have distinct ids');
    const peer = new h.network.BroadcastChannel('ecovila-pricing');
    peer.postMessage({ type: 'changed', id: details[0].id });
    await flush();
    assert.equal(h.reloads, 3, 'a recently handled id remains deduplicated after another change');
  });

  it('reloads trailing pricing changes received after an in-flight dashboard read, even on failure', async () => {
    for (const [failed, id] of [[false, 'later-change'], [true, 'later-change'], [false, undefined]]) {
      const h = await dashboardHarness();
      const pending = deferred();
      let latestPrice = 1000;
      let displayedPrice = null;
      h.setReload(async () => {
        const readPrice = latestPrice;
        await pending.promise;
        displayedPrice = readPrice;
        if (failed && readPrice === 1000) throw new Error('reload failed');
      });
      h.api.broadcastChange();
      await flush();
      assert.equal(h.reloads, 2);
      latestPrice = 2000;
      new h.network.BroadcastChannel('ecovila-pricing').postMessage({ type: 'changed', id });
      await flush();
      assert.equal(h.reloads, 2, 'no overlapping pricing reloads');
      pending.resolve();
      await flush();
      assert.equal(h.reloads, 3, 'a change during reload schedules one trailing reload');
      assert.equal(displayedPrice, 2000);
      assert.equal(h.alerts.length, failed ? 1 : 0);
    }
  });

  it('reloads cross-tab changes before showing stale feedback while preserving typed values', async () => {
    const h = harness();
    await flush();
    h.api.openEditor('create-special');
    h.change('[data-price-label]', 'Păstrează');
    h.change('[data-price-cell]', '3456');
    h.change('[data-price-last]', '2027-03-05');
    await h.api.reviewSave();
    h.setSnapshot({ ...snapshot(), revision: 9, holidays_digest: 'digest-9' });
    const otherTab = new h.network.BroadcastChannel('ecovila-pricing');
    otherTab.postMessage({ type: 'changed' });
    await flush();
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
    assert.equal(h.select('[data-price-label]').value, 'Păstrează');
    assert.equal(h.select('[data-price-cell]').value, '3456');
    assert.equal(h.select('[data-price-last]').value, '2027-03-05');
    assert.equal(h.select('[data-price-editor]').hidden, false);
    assert.equal(h.select('[data-price-review]').hidden, true);
    assert.match(h.select('[data-price-error]').innerHTML, /Am reîncărcat datele/);
    const before = h.calls.length;
    await h.api.confirmSave();
    assert.equal(h.calls.length, before, 'the old review cannot commit');
    await h.api.reviewSave();
    assert.equal(h.calls.at(-1).args.p_expected_revision, 9);
    assert.equal(h.calls.at(-1).args.p_expected_holidays_digest, 'digest-9');
  });

  it('shows reload failures for cross-tab notifications without losing the editor', async () => {
    const h = harness();
    await flush();
    h.api.openEditor('create-special');
    h.change('[data-price-label]', 'Păstrează');
    h.failSnapshot(new Error('offline'));
    new h.network.BroadcastChannel('ecovila-pricing').postMessage({ type: 'changed' });
    await flush();
    assert.equal(h.select('[data-price-label]').value, 'Păstrează');
    assert.match(h.select('[data-price-error]').innerHTML, /nu s-a putut reîncărca/);
  });

  it('discards old dialog reload successes and failures without changing displayed or reviewed values', async () => {
    for (const failed of [false, true]) {
      const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
      const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), ongoing]) });
      await flush();
      h.api.openEditor('split', ongoing);
      const pending = deferred();
      h.setSnapshotHandler(() => pending.promise);
      const reload = h.broadcasts[0].onmessage({ data: { type: 'changed' } });
      h.select('[data-price-dialog]').close();
      h.api.openEditor('create-special');
      h.change('[data-price-first]', '2027-04-10');
      h.change('[data-price-last]', '2027-04-12');
      h.change('[data-price-label]', 'Aprilie');
      h.change('[data-price-cell]', '3456');
      await h.api.reviewSave();
      const payload = h.calls.at(-1).args;
      const before = dialogValues(h);
      pending.resolve(failed ? { error: new Error('old reload failed') } : { data: snapshot() });
      await reload;
      assert.deepEqual(dialogValues(h), before, 'an obsolete reload cannot touch the new dialog');
      assert.equal(payload.p_ops[0].first_night, before.fields[1]);
      assert.equal(payload.p_ops[0].last_night, before.fields[2]);
      assert.equal(payload.p_ops[0].label, before.fields[0]);
      assert.deepEqual(plain(h.api.ratesToGrid(payload.p_ops[0].rates)).flat(), before.rates.map(Number));
      h.setSnapshotHandler(null);
      await h.api.confirmSave();
      const commit = h.calls.find((call) => call.args.p_dry_run === false);
      assert.deepEqual(commit.args, { ...payload, p_dry_run: false });
    }
  });

  it('keeps the visible periods when an editor reload is discarded after dialog replacement', async () => {
    for (const failed of [false, true]) {
      const h = harness();
      await flush();
      const list = h.select('[data-price-periods]');
      const before = list.innerHTML;
      assert.match(before, /Tarife active azi/);
      h.api.openEditor('create-special');
      const pending = deferred();
      h.setSnapshotHandler(() => pending.promise);
      const reload = h.broadcasts[0].onmessage({ data: { type: 'changed' } });
      const during = list.innerHTML;
      h.select('[data-price-dialog]').close();
      h.api.openEditor('create-standard');
      pending.resolve(failed ? { error: new Error('obsolete reload') } : { data: snapshot([]) });
      await reload;
      assert.equal(list.innerHTML, before, 'discarding a reload must leave the existing list visible');
      assert.equal(during, before, 'an editor reload must keep the list visible while pending');
    }
  });

  it('discards older load generations in the same dialog after a newer reload and review', async () => {
    for (const failed of [false, true]) {
      const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
      const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), ongoing]) });
      await flush();
      h.api.openEditor('split', ongoing);
      h.change('[data-price-cell]', '3456');
      const pending = deferred();
      h.setSnapshotHandler(() => pending.promise);
      const oldReload = h.broadcasts[0].onmessage({ data: { type: 'changed' } });
      h.setSnapshotHandler(null);
      h.setSnapshot({ ...snapshot([base('b', '2026-11-02'), ongoing]), cutoff: '2027-03-04', revision: 9 });
      await h.broadcasts[0].onmessage({ data: { type: 'changed' } });
      await h.api.reviewSave();
      const payload = h.calls.at(-1).args;
      const before = dialogValues(h);
      pending.resolve(failed ? { error: new Error('obsolete failure') } : { data: snapshot() });
      await oldReload;
      assert.deepEqual(dialogValues(h), before);
      assert.equal(payload.p_ops[1].first_night, before.fields[1]);
      assert.equal(payload.p_expected_revision, 9);
      await h.api.confirmSave();
      assert.deepEqual(h.calls.find((call) => call.args.p_dry_run === false).args,
        { ...payload, p_dry_run: false });
    }
  });

  it('allows end-mode edits and in-dialog retry after a failed reload while blocking saves', async () => {
    const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
    const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), ongoing]) });
    await flush();
    h.api.openEditor('end', ongoing);
    h.failSnapshot(new Error('offline'));
    await h.broadcasts[0].onmessage({ data: { type: 'changed' } });
    assert.doesNotThrow(() => h.change('[data-price-last]', '2027-03-06'));
    assert.match(h.select('[data-price-error]').innerHTML, /data-price-retry-editor/);
    const calls = h.calls.length;
    await h.api.reviewSave();
    await h.api.confirmSave();
    assert.equal(h.calls.length, calls, 'no save RPC is sent without a snapshot');
    const retry = element({ 'data-price-retry-editor': '' });
    await h.select('[data-price-error]').fire('click', { target: retry });
    assert.equal(h.calls.length, calls + 1, 'retry attempts another snapshot read');
    assert.equal(h.select('[data-price-last]').value, '2027-03-06');
    assert.match(h.select('[data-price-error]').innerHTML, /data-price-retry-editor/);
    h.failSnapshot(null);
    h.setSnapshot({ ...snapshot([base('b', '2026-11-02'), ongoing]), revision: 9 });
    await h.select('[data-price-error]').fire('click', { target: retry });
    assert.equal(h.select('[data-price-last]').value, '2027-03-06');
    await h.api.reviewSave();
    assert.deepEqual(h.calls.at(-1).args.p_ops, [{ op: 'update', id: 's', last_night: '2027-03-06' }]);
    assert.equal(h.calls.at(-1).args.p_expected_revision, 9);
  });

  it('keeps create-mode fields and rates editable with a missing snapshot', async () => {
    for (const touched of [false, true]) {
      const h = harness();
      await flush();
      h.api.openEditor('create-special');
      if (touched) h.change('[data-price-cell]', '3456');
      h.failSnapshot(new Error('offline'));
      await h.broadcasts[0].onmessage({ data: { type: 'changed' } });
      h.change('[data-price-first]', '2027-04-10');
      h.change('[data-price-last]', '2027-04-12');
      h.change('[data-price-label]', 'Păstrează');
      const kind = element({ 'data-price-kind': 'base' });
      kind.tag = 'button';
      assert.doesNotThrow(() => h.select('[data-price-editor]').fire('click', { target: kind }));
      assert.equal(h.select('[data-price-first]').value, '2027-04-10');
      assert.equal(h.select('[data-price-label]').value, 'Păstrează');
      assert.equal(h.select('[data-price-cell]').value, touched ? 3456 : 1010);
      assert.match(h.select('[data-price-error]').innerHTML, /data-price-retry-editor/);
    }
  });

  it('reloads server-only conflicts before opening them and preserves the form until resolution succeeds', async () => {
    for (const hint of ['period_overlap', 'base_date_taken']) {
      const conflict = hint === 'period_overlap'
        ? special('server', '2027-04-10', '2027-04-12') : base('server', '2027-04-10', 'future');
      const h = harness({ apply: async () => ({ error: {
        hint, message: 'Conflict', details: JSON.stringify({ conflict: { id: conflict.id } }),
      } }) });
      await flush();
      h.api.openEditor(hint === 'period_overlap' ? 'create-special' : 'create-standard');
      h.change('[data-price-first]', '2027-04-10');
      if (hint === 'period_overlap') h.change('[data-price-last]', '2027-04-12');
      h.change('[data-price-label]', 'Păstrează');
      h.change('[data-price-cell]', '3456');
      await h.api.reviewSave();
      const button = element({ 'data-price-open-conflict': 'server' });
      const before = dialogValues(h);
      const pending = deferred();
      h.setSnapshotHandler(() => pending.promise);
      const opening = h.select('[data-price-error]').fire('click', { target: button });
      assert.deepEqual(dialogValues(h), before, 'keep the form visible while resolving the ID');
      pending.resolve({ error: new Error('offline') });
      await opening;
      assert.deepEqual(dialogValues(h).fields, before.fields);
      assert.deepEqual(dialogValues(h).rates, before.rates);
      h.setSnapshotHandler(null);
      h.setSnapshot({ ...snapshot(), revision: 8 });
      await h.select('[data-price-error]').fire('click', { target: button });
      assert.equal(h.select('[data-price-label]').value, 'Păstrează', 'missing conflicts preserve the form');
      h.setSnapshot({ ...snapshot([base('b', '2026-11-02'), conflict]), revision: 9 });
      await h.select('[data-price-error]').fire('click', { target: button });
      assert.equal(h.select('[data-price-title]').textContent, 'Modifică perioada');
      assert.equal(h.select('[data-price-first]').value, conflict.first_night);
      assert.equal(h.select('[data-price-label]').value, conflict.label || '');
      h.change('[data-price-label]', 'Modificat');
      h.setApply(async () => ({ data: { changed_ranges: [] } }));
      await h.api.reviewSave();
      assert.deepEqual(h.calls.at(-1).args.p_ops, [{ op: 'update', id: 'server', label: 'Modificat' }]);
      assert.equal(h.calls.at(-1).args.p_expected_revision, 9);
    }
  });

  it('prefills creates from the standard inside a special and respects touched grids on kind switches', async () => {
    const winter = special('winter', '2027-03-01', '2027-03-08', 'ongoing');
    const h = harness({ snapshot: snapshot([base('base', '2026-11-02'), winter, base('next', '2027-04-01', 'future')]) });
    await flush();
    h.api.openEditor('create-standard');
    assert.equal(h.select('[data-price-cell]').value, 1010);
    assert.match(h.select('[data-price-warning]').textContent, /din 01\.04\.2027/);
    assert.match(h.select('[data-price-fields]').innerHTML, /Pornește de la prețurile:/);
    h.change('[data-price-cell]', '4444');
    const kind = element({ 'data-price-kind': 'temporary' }); kind.tag = 'button';
    h.select('[data-price-editor]').fire('click', { target: kind });
    assert.equal(h.select('[data-price-cell]').value, 4444);
    assert.ok(h.select('[data-price-last]'));
    assert.match(h.select('[data-price-nights]').innerHTML, /crm-night-chip/);
    h.change('[data-price-last]', '2027-04-05');
    assert.equal(h.select('[data-price-nights]').innerHTML, '', 'long periods omit night chips');
  });

  it('refreshes untouched create prefills on first date changes, and never replaces typed grid prices', async () => {
    const h = harness({ snapshot: snapshot([base('base', '2026-11-02'), base('next', '2027-04-01', 'future', 3000)]) });
    await flush(); h.api.openEditor('create-special');
    h.change('[data-price-first]', '2027-04-02');
    assert.equal(h.select('[data-price-cell]').value, 3010);
    h.change('[data-price-cell]', '5555');
    h.change('[data-price-first]', '2027-03-10');
    assert.equal(h.select('[data-price-cell]').value, '5555');
    h.click('[data-price-copy-row]');
    assert.deepEqual(h.selectAll('[data-price-cell]').map((input) => input.value), [5555, 10, 3110, 10, 5555, 10, 3110, 10, 5555, 10, 3110, 10]);
    const values = [...h.select('[data-price-fields]').innerHTML.matchAll(/data-price-cell/g)];
    assert.equal(values.length, 12);
    h.click('[data-price-weekend]');
    assert.equal(h.select('[data-price-cell]').value, 3110);
  });

  it('never reviews empty/fractional prices and treats zero child price as valid', async () => {
    const h = harness(); await flush(); h.api.openEditor('create-special');
    for (const price of ['', '0', '1.5', '100001']) {
      h.change('[data-price-cell]', price); await h.api.reviewSave();
      assert.equal(h.calls.length, 1);
      assert.match(h.select('[data-price-error]').innerHTML, /prețuri întregi/);
    }
    h.change('[data-price-cell]', '1000');
    const child = h.selectAll('[data-price-cell]')[1]; child.value = '0';
    h.select('[data-price-editor]').fire('input', { target: child });
    await h.api.reviewSave();
    assert.equal(h.calls.at(-1).args.p_ops[0].rates[0].kid_price, 0);
  });

  it('does not warn that an edited standard replaces itself at its previous first date', async () => {
    const standard = base('future', '2027-04-01', 'future');
    const h = harness({ snapshot: snapshot([base('base', '2026-11-02'), standard]) });
    await flush(); h.api.openEditor('edit', standard);
    h.change('[data-price-first]', '2027-03-20');
    assert.equal(h.select('[data-price-warning]').hidden, true);
    await h.api.reviewSave();
    assert.deepEqual(h.calls.at(-1).args.p_ops, [{ op: 'update', id: 'future', first_night: '2027-03-20' }]);
  });

  it('requires a dry run then sends identical ops and expected snapshot tokens on commit and broadcasts once', async () => {
    const h = harness(); await flush();
    h.api.openEditor('create-special');
    h.change('[data-price-label]', 'Paște');
    await h.api.reviewSave();
    assert.equal(h.select('[data-price-review]').hidden, false);
    assert.equal(h.select('[data-price-editor]').hidden, true);
    assert.match(h.select('[data-price-review-body]').innerHTML, /Nicio noapte/);
    const preview = h.calls.find((call) => call.name === 'pricing_schedule_apply');
    assert.equal(preview.args.p_dry_run, true);
    assert.equal(preview.args.p_expected_revision, 7);
    assert.equal(preview.args.p_expected_cutoff, '2027-03-03');
    assert.equal(preview.args.p_expected_holidays_digest, 'digest-1');
    await h.api.confirmSave();
    const applied = h.calls.filter((call) => call.name === 'pricing_schedule_apply');
    assert.equal(applied.length, 2);
    assert.deepEqual(applied[1].args, { ...preview.args, p_dry_run: false });
    assert.equal(h.select('[data-price-dialog]').open, false);
    assert.equal(h.select('[data-crm-toast]').textContent, 'Prețurile au fost salvate');
    assert.deepEqual(h.events, ['ecovila:pricing-changed']);
    assert.equal(h.broadcasts.filter((channel) => channel.message?.type === 'changed').length, 1);
    assert.equal(h.broadcasts.length, 1, 'the persistent channel sends the message');
    assert.equal(Boolean(h.broadcasts[0].closed), false);
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2,
      'one snapshot reload after commit');
    assert.ok(h.tierReads > 0);
  });

  it('sends a special split as one apply call with update then create and sends end/archive operations', async () => {
    const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
    const future = special('f', '2027-03-10', '2027-03-11');
    const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), ongoing, future]) });
    await flush(); h.api.openEditor('split', ongoing);
    assert.match(h.select('[data-price-fields]').innerHTML, /data-price-first[^>]*readonly/);
    await h.api.reviewSave();
    let calls = h.calls.filter((call) => call.name === 'pricing_schedule_apply');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args.p_ops.length, 2);
    assert.equal(calls[0].args.p_ops[0].last_night, '2027-03-02');
    assert.equal(calls[0].args.p_ops[1].first_night, '2027-03-03');
    h.api.openEditor('end', ongoing);
    assert.equal(h.select('[data-price-last]').min, '2027-03-02');
    assert.equal(h.select('[data-price-label]'), null);
    assert.equal(h.select('[data-price-cell]'), null);
    h.change('[data-price-last]', '2027-03-02');
    assert.equal(h.select('[data-price-helper]').textContent, 'De azi se aplică: Tarif standard');
    assert.equal(h.select('[data-price-nights]').innerHTML, '');
    await h.api.reviewSave();
    calls = h.calls.filter((call) => call.name === 'pricing_schedule_apply');
    assert.deepEqual(calls.at(-1).args.p_ops, [{ op: 'update', id: 's', last_night: '2027-03-02' }]);
    h.api.openEditor('archive', future);
    await h.api.reviewSave();
    assert.equal(h.select('[data-price-confirm]').textContent, 'Șterge perioada');
    assert.equal(h.select('[data-price-confirm]').classList.contains('crm-button--danger'), true);
    await h.api.confirmSave();
    assert.equal(h.select('[data-crm-toast]').textContent, 'Perioada a fost ștearsă');
  });

  it('invalidates review after any form change and blocks commit until reviewed again', async () => {
    const h = harness(); await flush(); h.api.openEditor('create-special');
    await h.api.reviewSave();
    h.change('[data-price-label]', 'Nou');
    await h.api.confirmSave();
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_apply').length, 1);
    assert.equal(h.select('[data-price-editor]').hidden, false);
    await h.api.reviewSave();
    h.change('[data-price-last]', '2027-03-05');
    await h.api.confirmSave();
    assert.equal(h.calls.filter((call) => call.args.p_dry_run === false).length, 0);
  });

  it('guards both review and commit against double submit', async () => {
    const pending = deferred();
    const h = harness({ apply: () => pending.promise }); await flush(); h.api.openEditor('create-special');
    const review = h.api.reviewSave();
    await h.api.reviewSave();
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_apply').length, 1);
    assert.equal(h.select('[data-price-submit]').disabled, true);
    pending.resolve({ data: { changed_ranges: [] } }); await review;
    const commitPending = deferred(); h.setApply(() => commitPending.promise);
    const commit = h.api.confirmSave(); await h.api.confirmSave();
    assert.equal(h.calls.filter((call) => call.args.p_dry_run === false).length, 1);
    commitPending.resolve({ data: { revision: 8 } }); await commit;
  });

  it('reloads on every stale hint, preserves typed values and requires another review', async () => {
    for (const hint of ['revision_stale', 'cutoff_changed', 'holidays_changed']) {
      const h = harness(); await flush(); h.api.openEditor('create-special');
      h.change('[data-price-label]', 'Păstrează'); h.change('[data-price-cell]', '3456');
      await h.api.reviewSave();
      h.setSnapshot({ ...snapshot(), revision: 8, holidays_digest: 'digest-2' });
      h.setApply(async () => ({ error: { hint, message: 'stale' } }));
      await h.api.confirmSave();
      assert.equal(h.select('[data-price-label]').value, 'Păstrează');
      assert.equal(h.select('[data-price-cell]').value, '3456');
      assert.equal(h.select('[data-price-editor]').hidden, false);
      assert.match(h.select('[data-price-error]').innerHTML, /Programul de prețuri s-a schimbat între timp/);
      assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
      const before = h.calls.length; await h.api.confirmSave(); assert.equal(h.calls.length, before);
      h.setApply(async () => ({ data: { changed_ranges: [] } })); await h.api.reviewSave();
      assert.equal(h.calls.at(-1).args.p_expected_revision, 8);
      assert.equal(h.calls.at(-1).args.p_expected_holidays_digest, 'digest-2');
    }
  });

  it('keeps end/split controls valid across a business-day change while retaining rates and last night', async () => {
    const ongoing = special('s', '2027-03-01', '2027-03-08', 'ongoing');
    const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), ongoing]) });
    await flush(); h.api.openEditor('split', ongoing); h.change('[data-price-cell]', '3456');
    h.setSnapshot({ ...snapshot([base('b', '2026-11-02'), ongoing]), cutoff: '2027-03-04' });
    h.setApply(async () => ({ error: { hint: 'cutoff_changed' } })); await h.api.reviewSave();
    assert.equal(h.select('[data-price-first]').value, '2027-03-04');
    assert.equal(h.select('[data-price-cell]').value, '3456');
    assert.equal(h.select('[data-price-last]').value, '2027-03-08');
    h.setApply(async () => ({ data: { changed_ranges: [] } })); await h.api.reviewSave();
    assert.equal(h.calls.at(-1).args.p_expected_cutoff, '2027-03-04');
    assert.equal(h.calls.at(-1).args.p_ops[0].last_night, '2027-03-03');
  });

  it('shows server errors inline, blocks divergent schedules and preserves values on failures', async () => {
    const h = harness({ apply: async () => ({ error: { hint: 'rates_invalid', message: 'Mesaj <server>' } }) });
    await flush(); h.api.openEditor('create-special'); h.change('[data-price-label]', 'Nu pierde');
    await h.api.reviewSave();
    assert.match(h.select('[data-price-error]').innerHTML, /Mesaj &lt;server&gt;/);
    assert.equal(h.select('[data-price-label]').value, 'Nu pierde');
    h.setApply(async () => ({ error: { hint: 'schedule_diverged' } })); await h.api.reviewSave();
    assert.match(h.select('[data-price-error]').innerHTML, /Salvarea este blocată/);
    const before = h.calls.length; await h.api.reviewSave(); assert.equal(h.calls.length, before);
  });

  it('prechecks overlap and opens an escaped conflict action without issuing an RPC', async () => {
    const conflict = special('s', '2027-03-01', '2027-03-08', 'ongoing', '<script>');
    const h = harness({ snapshot: snapshot([base('b', '2026-11-02'), conflict]) });
    await flush(); h.api.openEditor('create-special'); await h.api.reviewSave();
    assert.equal(h.calls.length, 1);
    assert.match(h.select('[data-price-error]').innerHTML, /Se suprapune cu „&lt;script&gt;”/);
    assert.match(h.select('[data-price-error]').innerHTML, /data-price-open-conflict="s"/);
    assert.doesNotMatch(h.select('[data-price-error]').innerHTML, /<script>/);
  });

  it('counts bookings across ranges, pages fully and unions reservation ids', async () => {
    const calls = [];
    const client = { from(table) {
      const current = { table, filters: [] }; calls.push(current);
      const builder = { select(value) { current.select = value; return this; }, order() { return this; }, range(from, until) { current.page = [from, until]; return Promise.resolve({ data: from === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })) : [{ id: 'last' }] }); } };
      for (const method of ['is', 'neq', 'gt', 'lte']) builder[method] = (...args) => { current.filters.push([method, ...args]); return builder; };
      return builder;
    } };
    assert.equal(await api.countExistingBookings(client, [{ from: '2027-03-03', until: '2027-03-08' }, { from: '2027-04-01', until: null }]), 1001);
    assert.equal(calls.length, 4);
    assert.deepEqual(calls[0].filters, [['is', 'cancelled_at', null], ['neq', 'payment_status', 'cancelled'], ['gt', 'check_out', '2027-03-03'], ['lte', 'check_in', '2027-03-08']]);
    assert.equal(calls[2].filters.some((filter) => filter[0] === 'lte'), false);
    assert.ok(calls.every((call) => call.select === 'id'));
    assert.deepEqual(calls[1].page, [1000, 1999]);
  });

  it('allows confirmation if bookings cannot be checked and works without BroadcastChannel', async () => {
    const h = harness({ noBroadcast: true, bookingsError: true, apply: async () => ({ data: { changed_ranges: [{ from: '2027-03-03', until: null, before_rates: rates(), after_rates: rates(2000) }] } }) });
    await flush(); h.api.openEditor('create-standard'); await h.api.reviewSave();
    assert.match(h.select('[data-price-review-body]').innerHTML, /Nu am putut verifica rezervările existente/);
    await h.api.confirmSave();
    assert.deepEqual(h.events, ['ecovila:pricing-changed']);
  });

  it('fetches fresh stay data on view entry and invalidates reviews on another tab’s price change', async () => {
    const h = harness(); await flush();
    h.views[1].fire('click'); await flush();
    assert.equal(h.tierReads, 1);
    h.views[0].fire('click'); h.views[1].fire('click'); await flush();
    assert.equal(h.tierReads, 2);
    h.api.openEditor('create-special'); await h.api.reviewSave();
    h.broadcasts[0].onmessage({ data: { type: 'changed' } });
    assert.equal(h.select('[data-price-editor]').hidden, false);
    assert.equal(h.select('[data-price-review]').hidden, true);
    const before = h.calls.length; await h.api.confirmSave(); assert.equal(h.calls.length, before);
  });

  it('submits the stay form using fresh tiers and shows the same quote as the public engine', async () => {
    const h = harness(); await flush();
    h.views[1].fire('click'); await flush();
    await h.select('[data-stay-form]').fire('submit');
    const quote = api.calculateStay({ roomType: 'large', checkIn: '2027-03-05', checkOut: '2027-03-09', adults: '4', kidsAges: '5, 1', units: '' }, rates().map((rate) => ({ ...rate, effective_from: '2026-01-01' })), holidays);
    assert.equal(h.select('[data-stay-result]').innerHTML, api.renderStayResult(quote, holidays));
    assert.equal(h.select('[data-stay-error]').hidden, true);
  });

  it('adds a recurring holiday, clears the form and refreshes the digest-dependent schedule', async () => {
    const mutations = [];
    const h = harness({ onHoliday: (...args) => mutations.push(args) }); await flush();
    await h.select('[data-add-holiday-form]').fire('submit');
    assert.equal(mutations[0][0], 'insert');
    assert.deepEqual(plain(mutations[0][1][1]), { date: '2000-03-08', label: 'Nouă', created_by: 'staff' });
    assert.deepEqual(h.events, ['ecovila:pricing-changed']);
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
    assert.equal(h.select('[data-add-holiday-form]').querySelector('[data-holiday-day]').value, '');
  });

  it('reloads the snapshot/holidays and broadcasts after a holiday deletion', async () => {
    const mutations = [];
    const h = harness({ onHoliday: (...args) => mutations.push(args) }); await flush();
    const button = element({ 'data-delete-holiday': '2000-03-08' });
    await h.select('[data-holiday-list]').fire('click', { target: button });
    assert.equal(mutations[0][0], 'delete');
    assert.equal(mutations[0][1][1], '2000-03-08');
    assert.deepEqual(h.events, ['ecovila:pricing-changed']);
    assert.equal(h.calls.filter((call) => call.name === 'pricing_schedule_snapshot').length, 2);
    assert.ok(h.holidayReads >= 2);
    assert.ok(h.tierReads >= 1);
  });
});

describe('ADR-120 asset and public boundary', () => {
  it('stamps only admin pages with 2026111301 and retains public tokens', async () => {
    const files = await collectHtmlFiles(root, TOPHOST_UPLOAD_ENTRIES);
    for (const file of files) {
      const tokens = [...read(file).matchAll(/\?v=(\d+)/g)].map((match) => match[1]);
      if (!tokens.length) continue;
      assert.ok(tokens.every((token) => token === (file.startsWith('admin/') ? '2026111301' : '2026092901')), file);
    }
  });

  it('leaves the public Supabase helper byte-identical and adds no runtime dependency', () => {
    assert.equal(createHash('sha256').update(read('js/supabase.js')).digest('hex'), '8cede2fec25d3306e129c4e783a95af694225be0b09bc16ecda9f981d3fc95c5');
    assert.equal(JSON.parse(read('package.json')).dependencies, undefined);
  });
});
