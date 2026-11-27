(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.EcoVilaCrmPricing = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const MONTHS = [
    'ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie',
    'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie',
  ];
  const DAYS = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
  const TIERS = ['1 noapte', '2 nopți', '3+ nopți'];
  const STALE_HINTS = ['revision_stale', 'cutoff_changed', 'holidays_changed'];
  const STALE_MESSAGE = 'Programul de prețuri s-a schimbat între timp. Am reîncărcat datele — verifică din nou.';
  const DIVERGED_MESSAGE = 'Prețurile au fost modificate din afara CRM-ului. '
    + 'Salvarea este blocată până când administratorul le sincronizează.';
  let state = null;
  let toastTimer = null;
  const pricing = () => root.EcoVilaPricing;
  const qs = (selector, scope) => (scope || root.document)?.querySelector(selector);
  const qsa = (selector, scope) => Array.from((scope || root.document)?.querySelectorAll(selector) || []);
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function escapeHtml(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, (char) => entities[char]);
  }

  function formatScheduleDate(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return match ? `${match[3]}.${match[2]}.${match[1]}` : String(iso || '');
  }

  function addDays(iso, amount) {
    return pricing().addDays(iso, amount);
  }

  const dayBeforeISO = (iso) => addDays(iso, -1);
  const lastDepartureDate = (iso) => addDays(iso, 1);
  const dateLong = (iso) => new Intl.DateTimeFormat('ro-MD', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(pricing().parseISODate(iso));
  const titleFor = (period) => period?.label
    || (period?.kind === 'temporary' ? 'Perioadă specială' : 'Tarif standard');
  const periodsOf = (snapshot) => Array.isArray(snapshot) ? snapshot : (snapshot?.periods || []);

  function ratesToGrid(rates) {
    return [1, 2, 3].map((tier) => ['weekday', 'holiday'].flatMap((type) => {
      const row = (rates || []).find((rate) => Number(rate.nights_tier) === tier && rate.day_type === type);
      return [row?.adult_price ?? '', row?.kid_price ?? ''];
    }));
  }

  function gridToRates(grid) {
    const number = (value) => String(value).trim() === '' ? NaN : Number(value);
    return [1, 2, 3].flatMap((tier) => ['weekday', 'holiday'].map((day_type, index) => ({
      nights_tier: tier, day_type,
      adult_price: number(grid[tier - 1][index * 2]),
      kid_price: number(grid[tier - 1][index * 2 + 1]),
    })));
  }

  function changedCells(before, after) {
    const left = ratesToGrid(before);
    return ratesToGrid(after).map((row, r) => row.map((value, c) => String(value) !== String(left[r][c])));
  }

  function resolveStandard(snapshot, night) {
    return periodsOf(snapshot).filter((period) => period.kind === 'base' && period.first_night <= night)
      .sort((a, b) => b.first_night.localeCompare(a.first_night))[0] || null;
  }

  function resolvePeriod(snapshot, night) {
    return periodsOf(snapshot).find((period) => period.kind === 'temporary'
      && period.first_night <= night && period.last_night >= night)
      || resolveStandard(snapshot, night);
  }

  function afterSpecial(snapshot, period) {
    const from = lastDepartureDate(period.last_night);
    return { from, period: resolvePeriod(snapshot, from) };
  }

  function nextChange(snapshot) {
    const boundaries = [...new Set(periodsOf(snapshot).flatMap((period) => [
      period.first_night,
      ...(period.last_night ? [lastDepartureDate(period.last_night)] : []),
    ]))].sort();
    const active = resolvePeriod(snapshot, snapshot.cutoff);
    for (const from of boundaries.filter((date) => date > snapshot.cutoff)) {
      const period = resolvePeriod(snapshot, from);
      if (period?.id !== active?.id) return { from, period };
    }
    return null;
  }

  function nightList(first, last, holidays) {
    return pricing().enumerateNights(first, lastDepartureDate(last)).map((date) => {
      const next = addDays(date, 1);
      const holiday = (holidays || []).find((item) => pricing().toHolidayKey(item) === next.slice(5));
      const premium = pricing().getDayType(date, holidays || []) === 'holiday';
      const holidayLabel = holiday?.label || `${next.slice(8)}.${next.slice(5, 7)}`;
      const reason = premium ? (holiday ? `ajun de ${holidayLabel}` : 'sâmbătă → duminică') : '';
      return { date, premium, reason, label: `${DAYS[pricing().parseISODate(date).getUTCDay()]} ${date.slice(8)}` };
    });
  }

  function romanianCount(count, singular, plural) {
    const lastTwo = count % 100;
    const noun = count === 1 ? singular : plural;
    const separator = count >= 20 && (lastTwo === 0 || lastTwo >= 20) ? ' de ' : ' ';
    return `${count}${separator}${noun}`;
  }

  function dateRange(first, last) {
    return first === last
      ? formatScheduleDate(first)
      : `${formatScheduleDate(first)} – ${formatScheduleDate(last)}`;
  }

  function nightCount(first, last) {
    return Math.round((pricing().parseISODate(last) - pricing().parseISODate(first)) / 86400000) + 1;
  }

  function dateHelper(form) {
    if (form.kind === 'base') return `Se aplică din ${dateLong(form.first_night)} până la următorul tarif standard`;
    const count = nightCount(form.first_night, form.last_night);
    if (count < 1) throw new Error('Ultima noapte trebuie să fie după prima noapte sau în aceeași zi.');
    let text = romanianCount(count, 'noapte', 'nopți');
    if (count <= 14) {
      const nights = pricing().enumerateNights(form.first_night, lastDepartureDate(form.last_night));
      text += ': ' + nights.map((date, i) => {
        const next = nights[i + 1];
        const month = !next || next.slice(0, 7) !== date.slice(0, 7)
          ? ` ${MONTHS[Number(date.slice(5, 7)) - 1]}` : '';
        return `${Number(date.slice(8))}${month}`;
      }).join(', ');
    }
    return `${text} · ultima plecare: ${dateLong(lastDepartureDate(form.last_night))}`;
  }

  function periodDates(period, snapshot) {
    if (period.kind === 'temporary') {
      const count = nightCount(period.first_night, period.last_night);
      const dates = dateRange(period.first_night, period.last_night);
      const departure = formatScheduleDate(lastDepartureDate(period.last_night));
      return `${dates} · ${romanianCount(count, 'noapte', 'nopți')} · ultima plecare ${departure}`;
    }
    const later = periodsOf(snapshot).filter((item) => item.kind === 'base' && item.first_night > period.first_night)
      .sort((a, b) => a.first_night.localeCompare(b.first_night))[0];
    const end = later ? ` până la ${formatScheduleDate(dayBeforeISO(later.first_night))}` : '';
    return `din ${formatScheduleDate(period.first_night)}${end}`;
  }

  function renderGrid(rates, options) {
    const settings = options || {};
    const grid = ratesToGrid(rates);
    const before = ratesToGrid(settings.before);
    const diff = changedCells(settings.before, rates);
    const modifier = settings.edit ? '--edit' : settings.before ? '--diff' : '--compact';
    const caption = settings.edit ? 'Prețuri per persoană, per noapte (MDL)' : 'MDL / persoană / noapte';
    const weekend = settings.edit
      ? 'Weekend / ajun de sărbătoare'
      : 'Noapte de weekend sau ajun de sărbătoare';
    const displayPrice = (value) => escapeHtml(value === '' ? '—' : value);
    const cell = (value, r, c) => {
      const changed = settings.before && diff[r][c];
      let content = displayPrice(value);
      if (settings.edit) {
        const type = c < 2 ? 'noapte obișnuită' : 'weekend / ajun de sărbătoare';
        const label = `${TIERS[r]}, ${type}, ${c % 2 ? 'copil' : 'adult'}`;
        content = `<input type="number" step="1" min="${escapeHtml(c % 2 ? 0 : 1)}" max="100000"
          required value="${escapeHtml(value)}" data-price-cell="${escapeHtml(`${r}-${c}`)}"
          aria-label="${escapeHtml(label)}">`;
      } else if (changed) {
        content = `<span class="crm-price-grid__before">${displayPrice(before[r][c])}</span> → `
          + `<span class="crm-price-grid__after">${displayPrice(value)}</span>`;
      }
      return `<td class="crm-price-grid__cell${changed ? ' is-changed' : ''}">${content}</td>`;
    };
    const rows = grid.map((row, r) => `
      <tr>
        <th scope="row">${escapeHtml(TIERS[r])}${settings.edit
          ? '<small>durata totală a sejurului</small>' : ''}</th>
        ${row.map((value, c) => cell(value, r, c)).join('')}
      </tr>`).join('');
    return `<table class="crm-price-grid crm-price-grid${escapeHtml(modifier)}">
      <caption>${escapeHtml(caption)}</caption>
      <thead>
        <tr>
          <th rowspan="2" scope="col">Durată</th>
          <th colspan="2" scope="colgroup" class="crm-price-grid__group">Noapte obișnuită</th>
          <th colspan="2" scope="colgroup" class="crm-price-grid__group">${escapeHtml(weekend)}</th>
        </tr>
        <tr>
          <th scope="col">Adult</th><th scope="col">Copil</th>
          <th scope="col">Adult</th><th scope="col">Copil</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  function renderPeriodCard(period, snapshot) {
    const special = period.kind === 'temporary';
    const completed = period.status === 'completed';
    const ongoing = period.status === 'ongoing';
    const action = (mode, text) => `
      <button type="button" class="crm-button crm-button--small"
        data-price-action="${escapeHtml(mode)}" data-period-id="${escapeHtml(period.id)}">${escapeHtml(text)}</button>`;
    const after = special ? afterSpecial(snapshot, period) : null;
    const classes = [
      'crm-period-card',
      special ? 'crm-period-card--special' : 'crm-period-card--standard',
      ongoing ? 'crm-period-card--ongoing' : '',
      completed ? 'crm-period-card--completed' : '',
    ].filter(Boolean).join(' ');
    const badge = completed ? '' : `
      <span class="crm-period-card__badge crm-period-card__badge--${ongoing ? 'ongoing' : 'future'}">${ongoing
        ? 'Activă acum' : 'Programată'}</span>`;
    const actions = ongoing
      ? action('split', 'Schimbă prețurile de azi') + (special ? action('end', 'Schimbă ultima noapte') : '')
      : action('edit', 'Modifică') + action('archive', 'Șterge');
    return `<article class="${escapeHtml(classes)}">
      <header class="crm-period-card__head">
        <h3 class="crm-period-card__title">${escapeHtml(titleFor(period))}</h3>
        <div class="crm-period-card__badges">${badge}
          <span class="crm-period-card__kind">${special
            ? 'Specială · revine automat' : 'Standard · permanent'}</span>
        </div>
      </header>
      <p class="crm-period-card__dates">${escapeHtml(periodDates(period, snapshot))}</p>
      ${renderGrid(period.rates)}
      ${after ? `<div class="crm-period-card__after">
        După perioadă, din ${escapeHtml(formatScheduleDate(after.from))}: ${after.period
          ? `${escapeHtml(titleFor(after.period))}${renderGrid(after.period.rates)}`
          : 'Nu există tarif standard.'}</div>` : ''}
      ${completed ? '' : `<div class="crm-period-card__actions">${actions}</div>`}
    </article>`;
  }

  function renderPeriods(snapshot) {
    const periods = periodsOf(snapshot);
    const active = resolvePeriod(snapshot, snapshot.cutoff);
    const next = nextChange(snapshot);
    const scheduled = periods.filter((period) => period.status !== 'completed')
      .sort((a, b) => a.first_night.localeCompare(b.first_night));
    const completed = periods.filter((period) => period.status === 'completed')
      .sort((a, b) => b.first_night.localeCompare(a.first_night));
    let source = 'Nu există tarife active.';
    if (active?.kind === 'temporary') {
      const label = active.label ? `${active.label} · ` : '';
      const kind = active.label ? 'perioadă specială' : 'Perioadă specială';
      source = `${label}${kind} ${dateRange(active.first_night, active.last_night)}`;
    } else if (active) {
      source = `Tarif standard din ${formatScheduleDate(active.first_night)}`;
    }
    return `<section class="crm-price-today">
      <h2>Tarife active azi · ${escapeHtml(formatScheduleDate(snapshot.cutoff))}</h2>
      <p>${escapeHtml(source)}</p>${active ? renderGrid(active.rates) : ''}
      ${next ? `<p>Următoarea schimbare: ${escapeHtml(formatScheduleDate(next.from))} — ${escapeHtml(
        titleFor(next.period)
      )}</p>` : ''}
      </section>
      <div class="crm-price-toolbar">
        <button class="crm-button crm-button--primary" type="button"
          data-price-action="create-special">+ Perioadă specială</button>
        <button class="crm-button" type="button" data-price-action="create-standard">+ Tarif standard nou</button>
      </div>
      <h2>Programate</h2>
      <div class="crm-period-list">${scheduled.map((period) => renderPeriodCard(period, snapshot)).join('')
        || '<p class="crm-empty">Nu există perioade programate.</p>'}</div>
      <details class="crm-period-history"><summary>Perioade încheiate (${escapeHtml(completed.length)})</summary>
        ${completed.map((period) => renderPeriodCard(period, snapshot)).join('')
          || '<p class="crm-empty">Nu există perioade încheiate.</p>'}
      </details>`;
  }

  function buildOps(mode, form, period, cutoff) {
    const values = {
      kind: form.kind,
      label: String(form.label || '').trim() || null,
      first_night: form.first_night,
      last_night: form.kind === 'temporary' ? form.last_night : null,
      rates: gridToRates(ratesToGrid(form.rates)),
    };
    if (mode === 'archive') return [{ op: 'archive', id: period.id }];
    if (mode === 'end') return [{ op: 'update', id: period.id, last_night: form.last_night }];
    if (mode === 'edit') {
      const update = { op: 'update', id: period.id };
      ['label', 'first_night', 'last_night'].forEach((key) => {
        if (values[key] !== (period[key] ?? null)) update[key] = values[key];
      });
      if (changedCells(period.rates, values.rates).some((row) => row.some(Boolean))) update.rates = values.rates;
      return [update];
    }
    if (mode === 'split') {
      const create = { op: 'create', ...values, first_night: cutoff };
      return period.kind === 'temporary'
        ? [{ op: 'update', id: period.id, last_night: dayBeforeISO(cutoff) }, create] : [create];
    }
    return [{ op: 'create', ...values }];
  }

  function validRate(rate) {
    return Number.isInteger(rate.adult_price) && rate.adult_price >= 1 && rate.adult_price <= 100000
      && Number.isInteger(rate.kid_price) && rate.kid_price >= 0 && rate.kid_price <= 100000;
  }

  function validateForm(mode, form, period, snapshot) {
    if (mode === 'archive') {
      return period?.status === 'future' ? null : { message: 'Doar perioadele programate pot fi șterse.' };
    }
    try {
      pricing().parseISODate(form.first_night);
      if (form.kind === 'temporary') pricing().parseISODate(form.last_night);
    } catch (_error) {
      return { message: 'Alege date calendaristice valide.' };
    }
    if (String(form.label || '').length > 80) return { message: 'Denumirea poate avea cel mult 80 de caractere.' };
    if (mode === 'edit' && period?.status !== 'future') {
      return { message: 'Perioada a început deja. Reîncarcă programul de prețuri.' };
    }
    if (mode === 'end' && (period?.status !== 'ongoing' || period.kind !== 'temporary')) {
      return { message: 'Poți schimba ultima noapte doar pentru o perioadă specială activă.' };
    }
    if (mode !== 'end' && form.first_night < snapshot.cutoff) {
      return { message: 'Nopțile din trecut nu pot fi modificate.' };
    }
    if (mode === 'split' && form.first_night !== snapshot.cutoff) {
      return { message: 'Schimbarea începe din ziua curentă.' };
    }
    const earliestLast = mode === 'end' ? dayBeforeISO(snapshot.cutoff) : form.first_night;
    if (form.kind === 'temporary' && form.last_night < earliestLast) {
      return { message: 'Ultima noapte nu poate fi înaintea primei nopți permise.' };
    }
    if (mode !== 'end' && (form.rates?.length !== 6 || form.rates.some((rate) => !validRate(rate)))) {
      return { message: 'Introdu prețuri întregi: adult între 1 și 100000 MDL, copil între 0 și 100000 MDL.' };
    }
    const overlap = periodsOf(snapshot).find((item) => item.id !== period?.id
      && item.kind === 'temporary' && item.status !== 'completed' && form.kind === 'temporary'
      && item.first_night <= form.last_night && item.last_night >= form.first_night);
    if (overlap) {
      const dates = `${formatScheduleDate(overlap.first_night)} – ${formatScheduleDate(overlap.last_night)}`;
      return { message: `Se suprapune cu „${titleFor(overlap)}” (${dates}).`, conflict: overlap };
    }
    const sameBase = periodsOf(snapshot).find((item) => item.id !== (mode === 'edit' ? period?.id : null)
      && item.kind === 'base' && form.kind === 'base' && item.first_night === form.first_night);
    if (sameBase) {
      return { message: 'Există deja un tarif standard care începe în această noapte.', conflict: sameBase };
    }
    return null;
  }

  function errorMessage(error) {
    if (STALE_HINTS.includes(error?.hint)) return STALE_MESSAGE;
    if (error?.hint === 'schedule_diverged') return DIVERGED_MESSAGE;
    return error?.message || 'Prețurile nu au putut fi salvate.';
  }

  function invalidateReview(model) {
    model.review = null;
    model.version = (model.version || 0) + 1;
  }

  function reviewIsCurrent(model) {
    return Boolean(model.review && model.review.version === model.version
      && model.review.signature === JSON.stringify(model.form));
  }

  function renderReview(result, bookings) {
    const ranges = (result.changed_ranges || []).map((range) => {
      const heading = range.until ? dateRange(range.from, range.until) : `din ${formatScheduleDate(range.from)}`;
      return `<section class="crm-price-review__range">
        <h4>${escapeHtml(heading)}</h4>
        ${renderGrid(range.after_rates, { before: range.before_rates || [] })}
        ${range.resumes_on ? `<div class="crm-price-review__resume">Din ${escapeHtml(
          formatScheduleDate(range.resumes_on)
        )} se aplică: ${renderGrid(range.resumes_rates)}</div>` : ''}
      </section>`;
    }).join('');
    let impact = '';
    if (bookings === null) {
      impact = '<p class="crm-price-review__bookings">Nu am putut verifica rezervările existente.</p>';
    } else if (bookings > 0) {
      const count = romanianCount(bookings, 'vilă', 'vile');
      const message = `${count} ${bookings === 1 ? 'are' : 'au'} deja rezervări în aceste nopți. `
        + 'Salvarea nu le schimbă suma; o editare ulterioară în Situația zilnică le poate recalcula.';
      impact = `<p class="crm-price-review__bookings">${escapeHtml(message)}</p>`;
    }
    return `<h3>Verifică modificarea</h3>${ranges
      || '<p class="crm-price-review__empty">Nicio noapte nu își schimbă prețul.</p>'}${impact}`;
  }

  async function countExistingBookings(client, ranges) {
    const ids = new Set();
    for (const range of ranges) {
      for (let offset = 0; ; offset += 1000) {
        let query = client.from('reservations').select('id').is('cancelled_at', null)
          .neq('payment_status', 'cancelled').gt('check_out', range.from);
        if (range.until) query = query.lte('check_in', range.until);
        const { data, error } = await query.order('id', { ascending: true }).range(offset, offset + 999);
        if (error) throw error;
        (data || []).forEach((row) => ids.add(row.id));
        if ((data || []).length < 1000) break;
      }
    }
    return ids.size;
  }

  function toRecurringHolidayDate(input) {
    const month = Number(input?.month);
    const day = Number(input?.day);
    const iso = `2000-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    try {
      pricing().parseISODate(iso);
    } catch (_error) {
      throw new Error('Alege o zi și o lună valide.');
    }
    return iso;
  }

  function formatRecurringHoliday(holiday) {
    const key = pricing().toHolidayKey(holiday);
    return `${Number(key.slice(3))} ${MONTHS[Number(key.slice(0, 2)) - 1]}`;
  }

  function holidayNight(holiday) {
    const key = pricing().toHolidayKey(holiday);
    // Recurring 29 February is valid, but the ordinary 1 March eve is 28 February.
    const date = `${key === '02-29' ? '2000' : '2001'}-${key}`;
    const before = dayBeforeISO(date);
    const left = before.slice(5, 7) === date.slice(5, 7)
      ? Number(before.slice(8))
      : `${Number(before.slice(8))} ${MONTHS[Number(before.slice(5, 7)) - 1]}`;
    const leapNote = key === '03-01' ? ' (29 februarie în anii bisecți)' : '';
    return `Se taxează ca weekend noaptea ${left} → ${formatRecurringHoliday(holiday)}${leapNote}`;
  }

  function renderHolidays(holidays) {
    return [...holidays].sort((a, b) => pricing().toHolidayKey(a).localeCompare(pricing().toHolidayKey(b)))
      .map((holiday) => `<article class="crm-holiday-item">
        <div class="crm-holiday-item__text">
          <strong>${escapeHtml(formatRecurringHoliday(holiday))}</strong>
          ${holiday.label ? `<span>${escapeHtml(holiday.label)}</span>` : ''}
          <span class="crm-holiday-item__night">${escapeHtml(holidayNight(holiday))}</span>
        </div>
        <button class="crm-button crm-button--small" type="button"
          data-delete-holiday="${escapeHtml(holiday.date)}">Șterge</button>
      </article>`).join('') || '<p class="crm-empty">Nu sunt zile de sărbătoare adăugate manual.</p>';
  }

  function calculateStay(form, tiers, holidays) {
    const adults = Number(form.adults);
    const rawAges = String(form.kidsAges || '').trim();
    const kidsAges = rawAges ? rawAges.split(',').map((age) => age.trim() === '' ? NaN : Number(age.trim())) : [];
    const units = form.units === '' || form.units == null ? null : Number(form.units);
    if (!pricing().ROOM_TYPES[form.roomType]) throw new Error('Alege tipul de cazare.');
    if (!Number.isInteger(adults) || adults < 1) throw new Error('Introdu cel puțin un adult.');
    if (kidsAges.some((age) => !Number.isInteger(age) || age < 1 || age > 17)) {
      throw new Error('Vârstele copiilor trebuie să fie numere întregi între 1 și 17, separate prin virgulă.');
    }
    try {
      pricing().parseISODate(form.checkIn);
      pricing().parseISODate(form.checkOut);
    } catch (_error) {
      throw new Error('Alege date calendaristice valide pentru sosire și plecare.');
    }
    if (form.checkOut <= form.checkIn) throw new Error('Plecare trebuie să fie după sosire.');
    if (units !== null && (!Number.isInteger(units) || units < 1)) {
      throw new Error('Numărul de unități trebuie să fie un întreg de cel puțin 1.');
    }
    const party = { adults, kidsAges };
    if (!pricing().isTypeAvailableForParty(form.roomType, party)) {
      throw new Error('Tipul de cazare nu este disponibil pentru acest număr de adulți și copii.');
    }
    if (units !== null && units < pricing().getUnitsNeeded(form.roomType, party)) {
      throw new Error('Numărul de unități este prea mic pentru oaspeții aleși.');
    }
    if (!tiers?.length) throw new Error('Tarifele nu sunt disponibile. Reîncearcă.');
    return pricing().calculateStayPrice({
      roomType: form.roomType, checkIn: form.checkIn, checkOut: form.checkOut, adults, kidsAges,
      ...(units === null ? {} : { units }), pricingTiers: tiers, holidays,
    });
  }

  function renderStayResult(result, holidays) {
    const billable = [
      romanianCount(result.billable.billableAdults, 'adult', 'adulți'),
      romanianCount(result.billable.billableKids, 'copil', 'copii'),
      romanianCount(result.billable.freeKids, 'copil gratuit', 'copii gratuiți'),
    ].join(', ');
    const duration = romanianCount(result.nights, 'noapte', 'nopți');
    const summary = `${duration} · tarif „${TIERS[result.nightsTier - 1]}” · `
      + `${romanianCount(result.units, 'unitate', 'unități')} · facturat: ${billable}`;
    const nights = result.nightlyBreakdown.map((night) => {
      const info = nightList(night.date, night.date, holidays)[0];
      const type = night.dayType === 'weekday'
        ? 'Obișnuită' : info.reason.startsWith('ajun') ? 'Ajun de sărbătoare' : 'Weekend';
      const date = `${DAYS[pricing().parseISODate(night.date).getUTCDay()]} ${formatScheduleDate(night.date)}`;
      return `<tr>
        <td>${escapeHtml(date)}</td><td>${escapeHtml(type)}</td>
        <td>${escapeHtml(pricing().formatMDL(night.adultPrice))}</td>
        <td>${escapeHtml(pricing().formatMDL(night.kidPrice))}</td>
        <td>${escapeHtml(pricing().formatMDL(night.subtotal))}</td>
      </tr>`;
    }).join('');
    return `<strong class="crm-stay-check__total">${escapeHtml(pricing().formatMDL(result.total))}</strong>
      <p class="crm-stay-check__summary">${escapeHtml(summary)}</p>
      <table class="crm-stay-check__table">
        <thead><tr>
          <th scope="col">Noapte</th><th scope="col">Tip</th><th scope="col">Adult</th>
          <th scope="col">Copil</th><th scope="col">Subtotal</th>
        </tr></thead>
        <tbody>${nights}</tbody>
      </table>`;
  }

  function setText(selector, message) {
    const element = qs(selector);
    if (element) {
      element.textContent = message || '';
      element.hidden = !message;
    }
  }

  function showPricingToast(message) {
    const toast = qs('[data-crm-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.hidden = false;
    toast.classList.remove('is-hiding');
    toast.classList.add('is-visible');
    root.clearTimeout(toastTimer);
    toastTimer = root.setTimeout(() => {
      toast.hidden = true;
      toast.classList.remove('is-visible');
    }, 3000);
  }

  function broadcastChange() {
    const id = `${Date.now()}-${Math.random()}`;
    root.document.dispatchEvent(new root.CustomEvent('ecovila:pricing-changed', { detail: { id } }));
    state?.channel?.postMessage({ type: 'changed', id });
  }

  async function rpc(name, args) {
    const { data, error } = await state.context.client.rpc(name, args);
    if (error) throw error;
    if (!data || Array.isArray(data)) throw new Error('Programul de prețuri nu este disponibil.');
    return data;
  }

  async function loadPricing() {
    return loadPricingFor();
  }

  async function loadPricingFor(model) {
    const generation = ++state.loadGeneration;
    const container = qs('[data-price-periods]');
    if (container && !model) {
      container.innerHTML = '<p class="crm-empty" role="status">Se încarcă programul de prețuri…</p>';
    }
    try {
      const [snapshot, holidays] = await Promise.all([
        rpc('pricing_schedule_snapshot'), root.EcoVilaSupabase.fetchHolidays(state.context.client),
      ]);
      if (generation !== state.loadGeneration || (model && state.dialog !== model)) return;
      state.snapshot = snapshot;
      state.diverged = false;
      state.holidays = holidays;
      if (container) container.innerHTML = renderPeriods(snapshot);
      const list = qs('[data-holiday-list]');
      if (list) list.innerHTML = renderHolidays(holidays);
      return snapshot;
    } catch (error) {
      if (generation !== state.loadGeneration || (model && state.dialog !== model)) return;
      state.snapshot = null;
      if (container) {
        container.innerHTML = `<p class="crm-empty" role="alert">${escapeHtml(errorMessage(error))}</p>
          <button type="button" class="crm-button" data-price-retry>Reîncearcă</button>`;
      }
      throw error;
    }
  }

  async function refreshStayData() {
    const generation = ++state.stayGeneration;
    state.stayData = null;
    const result = qs('[data-stay-result]');
    if (result) result.innerHTML = '';
    setText('[data-stay-error]', 'Se încarcă tarifele…');
    const [tiers, holidays] = await Promise.all([
      root.EcoVilaSupabase.fetchPricingTiers(state.context.client),
      root.EcoVilaSupabase.fetchHolidays(state.context.client),
    ]);
    if (generation !== state.stayGeneration) return;
    state.stayData = { tiers, holidays };
    setText('[data-stay-error]', '');
  }

  function startOptions(model) {
    const standard = `<option value="standard">Tarif standard în vigoare pe ${escapeHtml(
      formatScheduleDate(model.form.first_night)
    )}</option>`;
    const periods = periodsOf(state.snapshot).filter((period) => period.id !== model.period?.id)
      .map((period) => {
        const label = `${titleFor(period)} · ${periodDates(period, state.snapshot)}`;
        return `<option value="${escapeHtml(period.id)}">${escapeHtml(label)}</option>`;
      }).join('');
    return standard + periods;
  }

  function updateGrid(model) {
    const values = ratesToGrid(model.form.rates);
    const changes = changedCells(model.startingRates, model.form.rates);
    qsa('[data-price-cell]').forEach((input) => {
      const [r, c] = input.dataset.priceCell.split('-').map(Number);
      input.value = values[r][c];
      input.closest('td').classList.toggle('is-changed', changes[r][c]);
    });
  }

  function updateHelpers(model) {
    const special = model.form.kind === 'temporary';
    const cutoff = state.snapshot?.cutoff;
    const last = qs('[data-price-last]');
    if (last) last.min = model.mode === 'end' ? (cutoff ? dayBeforeISO(cutoff) : '') : model.form.first_night;
    let helper = '';
    let nights = [];
    try {
      if (model.mode === 'end' && cutoff && model.form.last_night === dayBeforeISO(cutoff)) {
        const remaining = periodsOf(state.snapshot).filter((period) => period.id !== model.period.id);
        helper = `De azi se aplică: ${titleFor(resolvePeriod(remaining, cutoff))}`;
      } else if (model.form.last_night >= model.form.first_night || !special) {
        helper = dateHelper(model.form);
        if (special && nightCount(model.form.first_night, model.form.last_night) <= 31) {
          nights = nightList(model.form.first_night, model.form.last_night, state.holidays);
        }
      }
    } catch (_error) {
      helper = '';
    }
    setText('[data-price-helper]', helper);
    const nightContainer = qs('[data-price-nights]');
    if (nightContainer) {
      nightContainer.innerHTML = nights.map((night) => `
        <span class="crm-night-chip${night.premium ? ' crm-night-chip--premium' : ''}"
          title="${escapeHtml(night.reason)}">${escapeHtml(night.label)}</span>`).join('');
    }
    const later = special ? null : periodsOf(state.snapshot).filter((period) => period.kind === 'base'
      && (model.mode !== 'edit' || period.id !== model.period?.id) && period.first_night > model.form.first_night)
      .sort((a, b) => a.first_night.localeCompare(b.first_night))[0];
    const warning = later ? `Atenție: din ${formatScheduleDate(later.first_night)} este programat alt tarif standard; `
      + 'acesta îl înlocuiește de atunci.' : '';
    setText('[data-price-warning]', warning);
  }

  function editorTitle(model) {
    if (model.mode === 'archive') return 'Șterge perioada';
    if (model.mode === 'end') return 'Schimbă ultima noapte';
    if (model.mode === 'split') return 'Schimbă prețurile de azi';
    if (model.mode === 'edit') return 'Modifică perioada';
    return model.form.kind === 'temporary' ? 'Perioadă specială' : 'Tarif standard nou';
  }

  function renderEditorDates(model) {
    const special = model.form.kind === 'temporary';
    const locked = model.mode === 'split';
    return `<div class="crm-price-dialog__dates">
      ${model.mode !== 'end' ? `<label class="crm-field"><span>Prima noapte</span>
        <input type="date" required data-price-first min="${escapeHtml(state.snapshot?.cutoff || '')}"
          value="${escapeHtml(model.form.first_night)}"${locked ? ' readonly' : ''}></label>` : ''}
      ${special ? `<label class="crm-field"><span>Ultima noapte</span>
        <input type="date" required data-price-last value="${escapeHtml(model.form.last_night)}"></label>` : ''}
      </div>
      ${model.mode === 'end'
        ? '<p class="crm-note">Dacă alegi ieri, de azi se aplică tariful standard.</p>' : ''}
      <p class="crm-price-dialog__helper" data-price-helper></p>
      <p class="crm-price-dialog__warning" data-price-warning hidden></p>
      <div class="crm-price-dialog__nights" data-price-nights></div>`;
  }

  function renderEditor(model) {
    const special = model.form.kind === 'temporary';
    const create = model.mode.startsWith('create-');
    const simple = ['end', 'archive'].includes(model.mode);
    const form = qs('[data-price-editor]');
    const content = qs('[data-price-fields]');
    const chips = ['8 Martie', 'Paște', 'Crăciun și Revelion', 'Vacanța de vară'].map((label) => `
      <button class="crm-chip" type="button" data-price-label-chip="${escapeHtml(label)}">${escapeHtml(label)}</button>`
    ).join('');
    content.innerHTML = `
      ${model.mode === 'archive' ? `<p>Ștergi perioada „${escapeHtml(titleFor(model.period))}”
        (${escapeHtml(periodDates(model.period, state.snapshot))})?</p>` : ''}
      ${create ? `<div class="crm-price-dialog__kinds" role="group" aria-label="Tip perioadă">
        <button type="button" class="crm-button" data-price-kind="temporary"
          aria-pressed="${escapeHtml(special)}">Perioadă specială (temporară)</button>
        <button type="button" class="crm-button" data-price-kind="base"
          aria-pressed="${escapeHtml(!special)}">Tarif standard nou (permanent)</button>
      </div>` : ''}
      ${!simple ? `<label class="crm-field"><span>Denumire (opțional)</span>
        <input type="text" maxlength="80" data-price-label value="${escapeHtml(model.form.label)}"></label>
        <div class="crm-price-dialog__chips">${chips}</div>` : ''}
      ${model.mode !== 'archive' ? renderEditorDates(model) : ''}
      ${!simple ? `<label class="crm-field crm-price-dialog__start"><span>Pornește de la prețurile:</span>
        <select data-price-start>${!create ? '<option value="own">Prețurile acestei perioade</option>' : ''}
          ${startOptions(model)}</select></label>
        ${renderGrid(model.form.rates, { edit: true })}
        <p class="crm-note">Weekend = noaptea de sâmbătă spre duminică.
          Ajun de sărbătoare = noaptea dinaintea unei sărbători anuale.</p>
        <div class="crm-price-dialog__tools">
          <button type="button" class="crm-button crm-button--small"
            data-price-copy-row>Copiază rândul „1 noapte” pe 2 și 3+ nopți</button>
          <button type="button" class="crm-button crm-button--small"
            data-price-weekend>Toate nopțile la tarif de weekend</button>
        </div>` : ''}`;
    form.hidden = false;
    qs('[data-price-review]').hidden = true;
    setText('[data-price-error]', '');
    qs('[data-price-submit]').textContent = 'Verifică și salvează';
    qs('[data-price-title]').textContent = editorTitle(model);
    if (!simple) updateGrid(model);
    if (model.mode !== 'archive') updateHelpers(model);
    if (!state.snapshot) showReloadError();
  }

  function openEditor(mode, period) {
    if (!state.snapshot || state.dialog?.busy) return;
    if (!mode.startsWith('create-') && !periodsOf(state.snapshot).some((item) => item.id === period?.id)) {
      loadPricing().catch(() => {});
      return;
    }
    const first = mode === 'edit' || mode === 'end' || mode === 'archive' ? period.first_night : state.snapshot.cutoff;
    const kind = period?.kind || (mode === 'create-standard' ? 'base' : 'temporary');
    const rates = period?.rates || resolveStandard(state.snapshot, first)?.rates || [];
    const model = {
      mode, period,
      form: {
        kind, label: period?.label || '', first_night: first,
        last_night: kind === 'temporary' ? period?.last_night || first : null, rates: clone(rates),
      },
      startingRates: clone(rates), gridTouched: false, version: 0, review: null, busy: false,
    };
    state.dialog = model;
    renderEditor(model);
    const dialog = qs('[data-price-dialog]');
    if (!dialog.open) dialog.showModal();
  }

  function returnToEdit(model) {
    invalidateReview(model);
    qs('[data-price-editor]').hidden = false;
    qs('[data-price-review]').hidden = true;
  }

  function showFormError(error) {
    const element = qs('[data-price-error]');
    element.hidden = false;
    element.innerHTML = `${escapeHtml(error.message)}${error.conflict ? `
      <button class="crm-button crm-button--small" type="button"
        data-price-open-conflict="${escapeHtml(error.conflict.id)}">Deschide perioada</button>` : ''}${error.retry ? `
      <button class="crm-button crm-button--small" type="button" data-price-retry-editor>Reîncearcă</button>` : ''}`;
  }

  function showReloadError() {
    showFormError({
      message: 'Programul de prețuri nu s-a putut reîncărca. Reîncearcă înainte de salvare.', retry: true,
    });
  }

  function setBusy(model, busy) {
    if (state.dialog !== model) return;
    model.busy = busy;
    qs('[data-price-fields]').disabled = busy;
    qsa('[data-price-submit], [data-price-confirm], [data-price-back], [data-price-cancel]').forEach((button) => {
      button.disabled = busy;
    });
    qs('[data-price-dialog]').setAttribute('aria-busy', String(busy));
  }

  async function reloadEditor(model) {
    returnToEdit(model);
    const pending = loadPricingFor(model);
    const generation = state.loadGeneration;
    try {
      const snapshot = await pending;
      if (state.dialog !== model || generation !== state.loadGeneration || !snapshot) return;
      returnToEdit(model);
      const freshPeriod = periodsOf(snapshot).find((period) => period.id === model.period?.id);
      if (freshPeriod) model.period = freshPeriod;
      const first = qs('[data-price-first]');
      if (first) {
        first.min = snapshot.cutoff;
        if (model.mode === 'split') {
          model.form.first_night = snapshot.cutoff;
          first.value = snapshot.cutoff;
        }
      }
      updateHelpers(model);
      showFormError({ message: errorMessage({ hint: 'revision_stale' }) });
    } catch (_reloadError) {
      if (state.dialog !== model || generation !== state.loadGeneration) return;
      showReloadError();
    }
  }

  async function handleSaveError(error, model) {
    if (state.dialog !== model) return;
    if (STALE_HINTS.includes(error?.hint)) {
      await reloadEditor(model);
      return;
    }
    returnToEdit(model);
    if (error?.hint === 'schedule_diverged') state.diverged = true;
    let conflict = null;
    if (['period_overlap', 'base_date_taken'].includes(error?.hint)) {
      try {
        const detail = JSON.parse(error.details || error.detail || '{}');
        conflict = detail.conflicts?.[0] || detail.conflict || detail.conflicting_period || detail.period || detail;
        if (!conflict.id) conflict = null;
      } catch (_parseError) {
        conflict = null;
      }
    }
    showFormError({ message: errorMessage(error), conflict });
  }

  async function reviewSave() {
    const model = state.dialog;
    if (!model || model.busy) return;
    if (!state.snapshot) {
      showReloadError();
      return;
    }
    if (state.diverged) {
      showFormError({ message: DIVERGED_MESSAGE });
      return;
    }
    const invalid = validateForm(model.mode, model.form, model.period, state.snapshot);
    if (invalid) {
      showFormError(invalid);
      return;
    }
    invalidateReview(model);
    const version = model.version;
    const signature = JSON.stringify(model.form);
    const payload = clone({
      p_ops: buildOps(model.mode, model.form, model.period, state.snapshot.cutoff),
      p_expected_revision: state.snapshot.revision,
      p_expected_cutoff: state.snapshot.cutoff,
      p_expected_holidays_digest: state.snapshot.holidays_digest,
    });
    setBusy(model, true);
    setText('[data-price-error]', '');
    try {
      const result = await rpc('pricing_schedule_apply', { ...payload, p_dry_run: true });
      let bookings = null;
      try {
        bookings = await countExistingBookings(state.context.client, result.changed_ranges || []);
      } catch (_error) {
        bookings = null;
      }
      if (state.dialog !== model || model.version !== version || JSON.stringify(model.form) !== signature) return;
      model.review = { payload, version, signature };
      qs('[data-price-review-body]').innerHTML = renderReview(result, bookings);
      qs('[data-price-editor]').hidden = true;
      qs('[data-price-review]').hidden = false;
      const confirm = qs('[data-price-confirm]');
      confirm.textContent = model.mode === 'archive' ? 'Șterge perioada' : 'Confirmă salvarea';
      confirm.classList.toggle('crm-button--danger', model.mode === 'archive');
      confirm.classList.toggle('crm-button--primary', model.mode !== 'archive');
      confirm.focus();
    } catch (error) {
      await handleSaveError(error, model);
    } finally {
      setBusy(model, false);
    }
  }

  async function confirmSave() {
    const model = state.dialog;
    if (!model || model.busy) return;
    if (!state.snapshot) {
      returnToEdit(model);
      showReloadError();
      return;
    }
    if (!reviewIsCurrent(model)) {
      returnToEdit(model);
      return;
    }
    setBusy(model, true);
    setText('[data-price-error]', '');
    let committed = false;
    try {
      await rpc('pricing_schedule_apply', { ...clone(model.review.payload), p_dry_run: false });
      committed = true;
    } catch (error) {
      await handleSaveError(error, model);
    } finally {
      setBusy(model, false);
    }
    if (!committed) return;
    qs('[data-price-dialog]').close();
    state.dialog = null;
    showPricingToast(model.mode === 'archive' ? 'Perioada a fost ștearsă' : 'Prețurile au fost salvate');
    broadcastChange();
    await Promise.allSettled([
      loadPricing(), refreshStayData().catch((error) => setText('[data-stay-error]', error.message)),
    ]);
  }

  function editorChanged(event) {
    const model = state.dialog;
    if (!model || model.busy) return;
    const target = event.target;
    returnToEdit(model);
    if (state.snapshot) setText('[data-price-error]', '');
    if (target.matches('[data-price-label]')) model.form.label = target.value;
    if (target.matches('[data-price-first]')) {
      model.form.first_night = target.value;
      if (state.snapshot && model.mode.startsWith('create-') && !model.gridTouched
        && qs('[data-price-start]').value === 'standard') {
        model.form.rates = clone(resolveStandard(state.snapshot, target.value)?.rates || []);
        model.startingRates = clone(model.form.rates);
        updateGrid(model);
      }
      const option = qs('[data-price-start] option[value="standard"]');
      if (option) option.textContent = `Tarif standard în vigoare pe ${formatScheduleDate(target.value)}`;
    }
    if (target.matches('[data-price-last]')) model.form.last_night = target.value;
    if (target.matches('[data-price-cell]')) {
      const grid = ratesToGrid(model.form.rates);
      const [r, c] = target.dataset.priceCell.split('-').map(Number);
      grid[r][c] = target.value;
      model.form.rates = gridToRates(grid);
      model.gridTouched = true;
      target.closest('td').classList.toggle('is-changed', changedCells(model.startingRates, model.form.rates)[r][c]);
    }
    if (target.matches('[data-price-start]') && (state.snapshot || target.value === 'own')) {
      const period = target.value === 'standard'
        ? resolveStandard(state.snapshot, model.form.first_night)
        : target.value === 'own' ? model.period : periodsOf(state.snapshot).find((item) => item.id === target.value);
      model.form.rates = clone(period?.rates || []);
      model.startingRates = clone(model.form.rates);
      model.gridTouched = true;
      updateGrid(model);
    }
    updateHelpers(model);
  }

  function editorClick(event) {
    const model = state.dialog;
    if (!model || model.busy) return;
    const target = event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-price-kind')) {
      returnToEdit(model);
      model.form.kind = target.dataset.priceKind;
      model.mode = model.form.kind === 'base' ? 'create-standard' : 'create-special';
      model.form.last_night = model.form.kind === 'temporary' ? model.form.first_night : null;
      if (state.snapshot && !model.gridTouched) {
        model.form.rates = clone(resolveStandard(state.snapshot, model.form.first_night)?.rates || []);
        model.startingRates = clone(model.form.rates);
      }
      renderEditor(model);
    } else if (target.hasAttribute('data-price-label-chip')) {
      qs('[data-price-label]').value = target.dataset.priceLabelChip;
      model.form.label = target.dataset.priceLabelChip;
      returnToEdit(model);
    } else if (target.hasAttribute('data-price-copy-row') || target.hasAttribute('data-price-weekend')) {
      const grid = ratesToGrid(model.form.rates);
      if (target.hasAttribute('data-price-copy-row')) {
        grid[1] = grid[0].slice();
        grid[2] = grid[0].slice();
      } else {
        grid.forEach((row) => {
          row[0] = row[2];
          row[1] = row[3];
        });
      }
      model.form.rates = gridToRates(grid);
      model.gridTouched = true;
      returnToEdit(model);
      updateGrid(model);
    }
  }

  async function holidayChanged() {
    state.stayData = null;
    if (state.dialog) returnToEdit(state.dialog);
    broadcastChange();
    await Promise.allSettled([
      loadPricing(), refreshStayData().catch((error) => setText('[data-stay-error]', error.message)),
    ]);
  }

  async function addHoliday(form) {
    const button = qs('button[type="submit"]', form);
    if (button.disabled) return;
    button.disabled = true;
    setText('[data-holiday-error]', '');
    try {
      await root.EcoVilaSupabase.insertHoliday(state.context.client, {
        date: toRecurringHolidayDate({
          day: qs('[data-holiday-day]', form).value, month: qs('[data-holiday-month]', form).value,
        }),
        label: qs('[data-holiday-label]', form).value.trim() || null,
        created_by: state.context.session.user.id,
      });
      form.reset();
      await holidayChanged();
    } catch (error) {
      setText('[data-holiday-error]', error.message || 'Ziua nu a putut fi adăugată.');
    } finally {
      button.disabled = false;
    }
  }

  function showPanel() {
    if (!state || qs('[data-price-dialog]')?.open) return;
    loadPricing().catch(() => {});
    if (state.view === 'stay') refreshStayData().catch((error) => setText('[data-stay-error]', error.message));
  }

  function init(context) {
    if (state) return;
    state = {
      context, snapshot: null, holidays: [], dialog: null, loadGeneration: 0, stayGeneration: 0,
      stayData: null, view: 'periods', diverged: false,
    };
    qs('[data-price-periods]')?.addEventListener('click', (event) => {
      if (event.target.closest('[data-price-retry]')) {
        loadPricing().catch(() => {});
        return;
      }
      const action = event.target.closest('[data-price-action]');
      if (action) {
        const period = periodsOf(state.snapshot).find((item) => item.id === action.dataset.periodId);
        openEditor(action.dataset.priceAction, period);
      }
    });
    qsa('[data-price-view]').forEach((button) => button.addEventListener('click', () => {
      state.view = button.dataset.priceView;
      qsa('[data-price-view]').forEach((other) => {
        const active = other === button;
        other.classList.toggle('is-active', active);
        other.setAttribute('aria-selected', String(active));
      });
      qsa('[data-price-view-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.priceViewPanel !== state.view;
      });
      if (state.view === 'stay') refreshStayData().catch((error) => setText('[data-stay-error]', error.message));
      else if (state.view === 'holidays') loadPricing().catch(() => {});
    }));
    const dialog = qs('[data-price-dialog]');
    qs('[data-price-editor]')?.addEventListener('submit', (event) => {
      event.preventDefault();
      return reviewSave();
    });
    qs('[data-price-editor]')?.addEventListener('input', editorChanged);
    qs('[data-price-editor]')?.addEventListener('change', editorChanged);
    qs('[data-price-editor]')?.addEventListener('click', editorClick);
    qs('[data-price-confirm]')?.addEventListener('click', confirmSave);
    qs('[data-price-back]')?.addEventListener('click', () => {
      if (state.dialog && !state.dialog.busy) {
        returnToEdit(state.dialog);
        qs('[data-price-submit]').focus();
      }
    });
    qsa('[data-price-cancel]').forEach((button) => button.addEventListener('click', () => {
      if (!state.dialog?.busy) dialog.close();
    }));
    dialog?.addEventListener('cancel', (event) => {
      if (state.dialog?.busy) event.preventDefault();
    });
    dialog?.addEventListener('close', () => {
      state.dialog = null;
    });
    qs('[data-price-error]')?.addEventListener('click', async (event) => {
      const model = state.dialog;
      if (!model || model.busy) return;
      if (event.target.closest('[data-price-retry-editor]')) {
        await reloadEditor(model);
        return;
      }
      const button = event.target.closest('[data-price-open-conflict]');
      if (!button) return;
      const id = button.dataset.priceOpenConflict;
      let period = periodsOf(state.snapshot).find((item) => item.id === id);
      if (!period) {
        const pending = loadPricingFor(model);
        const generation = state.loadGeneration;
        try {
          const snapshot = await pending;
          if (state.dialog !== model || generation !== state.loadGeneration || !snapshot) return;
          period = periodsOf(snapshot).find((item) => item.id === id);
        } catch (_reloadError) {
          if (state.dialog !== model || generation !== state.loadGeneration) return;
          showFormError({
            message: 'Perioada nu s-a putut încărca. Reîncearcă.', conflict: { id }, retry: true,
          });
          return;
        }
      }
      if (period && period.status !== 'completed') openEditor(period.status === 'future' ? 'edit' : 'split', period);
      else showFormError({ message: 'Perioada nu mai este disponibilă pentru modificare.', conflict: { id } });
    });
    qs('[data-stay-form]')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const result = qs('[data-stay-result]');
      result.innerHTML = '';
      try {
        if (!state.stayData) await refreshStayData();
        if (!state.stayData) throw new Error('Tarifele se încarcă. Reîncearcă în câteva secunde.');
        const names = ['roomType', 'checkIn', 'checkOut', 'adults', 'kidsAges', 'units'];
        const input = Object.fromEntries(names.map((name) => [name, qs(`[name="${name}"]`, form).value]));
        const quote = calculateStay(input, state.stayData.tiers, state.stayData.holidays);
        result.innerHTML = renderStayResult(quote, state.stayData.holidays);
        setText('[data-stay-error]', '');
      } catch (error) {
        setText('[data-stay-error]', error.message);
      }
    });
    const roomSelect = qs('[data-stay-room-type]');
    if (roomSelect) {
      roomSelect.innerHTML = Object.values(pricing().ROOM_TYPES).map((type) => `
        <option value="${escapeHtml(type.type)}">${escapeHtml(type.label)}</option>`).join('');
    }
    qs('[data-add-holiday-form]')?.addEventListener('submit', (event) => {
      event.preventDefault();
      return addHoliday(event.currentTarget);
    });
    qs('[data-holiday-list]')?.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-delete-holiday]');
      if (!button || button.disabled) return;
      button.disabled = true;
      setText('[data-holiday-error]', '');
      try {
        await root.EcoVilaSupabase.deleteHoliday(context.client, button.dataset.deleteHoliday);
        await holidayChanged();
      } catch (error) {
        setText('[data-holiday-error]', error.message || 'Ziua nu a putut fi ștearsă.');
      } finally {
        button.disabled = false;
      }
    });
    if (typeof root.BroadcastChannel === 'function') {
      state.channel = new root.BroadcastChannel('ecovila-pricing');
      state.channel.onmessage = async (event) => {
        if (event.data?.type !== 'changed') return;
        state.stayData = null;
        if (state.dialog) await handleSaveError({ hint: 'revision_stale' }, state.dialog);
        else if (qs('[data-panel="pricing"]')?.classList.contains('is-active')) showPanel();
      };
    }
    showPanel();
  }

  return {
    init, showPanel, loadPricing, openEditor, reviewSave, confirmSave, showPricingToast, broadcastChange,
    ratesToGrid, gridToRates, changedCells, resolveStandard, resolvePeriod, afterSpecial, nextChange,
    nightList, lastDepartureDate, dayBeforeISO, formatScheduleDate, dateHelper, periodDates, renderGrid,
    renderPeriodCard, renderPeriods, buildOps, validateForm, errorMessage, invalidateReview, reviewIsCurrent,
    renderReview, countExistingBookings, toRecurringHolidayDate, formatRecurringHoliday, holidayNight,
    renderHolidays, calculateStay, renderStayResult,
  };
});
