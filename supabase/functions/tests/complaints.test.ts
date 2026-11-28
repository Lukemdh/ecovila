Deno.test('complaint category validation accepts the four buttons and rejects others', async () => {
  const { assertValidComplaintCategory, isComplaintCategory } = await import(
    '../_shared/complaints.ts'
  );

  for (const category of ['casuta', 'facilitati', 'personal', 'altceva']) {
    if (!isComplaintCategory(category)) {
      throw new Error(`${category} should be a valid category`);
    }
    if (assertValidComplaintCategory(category) !== category) {
      throw new Error(`${category} should pass assertion unchanged`);
    }
  }

  const { HttpError } = await import('../_shared/http.ts');

  for (const bad of ['', 'food', 'CASUTA', null, undefined]) {
    let thrown: unknown;
    try {
      assertValidComplaintCategory(bad);
    } catch (error) {
      thrown = error;
    }
    if (!thrown) {
      throw new Error(`${String(bad)} should be rejected`);
    }
    // A bad category is the caller's mistake: 400, not the 500 that errorResponse
    // gives anything untyped.
    if (!(thrown instanceof HttpError) || thrown.status !== 400) {
      throw new Error(`${String(bad)} should be rejected with HttpError(400)`);
    }
  }
});

Deno.test('complaint description trims and enforces the 1..2000 bound', async () => {
  const { normalizeComplaintDescription } = await import('../_shared/complaints.ts');

  if (normalizeComplaintDescription('  hello  ') !== 'hello') {
    throw new Error('description should be trimmed');
  }

  const { HttpError } = await import('../_shared/http.ts');

  for (const bad of ['', '   ', 'a'.repeat(2001)]) {
    let thrown: unknown;
    try {
      normalizeComplaintDescription(bad);
    } catch (error) {
      thrown = error;
    }
    if (!thrown) {
      throw new Error('out-of-bound description should be rejected');
    }
    if (!(thrown instanceof HttpError) || thrown.status !== 400) {
      throw new Error('an out-of-bound description should be rejected with HttpError(400)');
    }
  }

  if (normalizeComplaintDescription('a'.repeat(2000)).length !== 2000) {
    throw new Error('exactly 2000 chars should be allowed');
  }
});

Deno.test('complaint language normalizes to ro/ru/en', async () => {
  const { normalizeComplaintLanguage } = await import('../_shared/complaints.ts');

  if (normalizeComplaintLanguage('RU') !== 'ru') {
    throw new Error('RU should normalize to ru');
  }
  if (normalizeComplaintLanguage('en') !== 'en') {
    throw new Error('en should pass through');
  }
  for (const fallback of ['', 'fr', null, undefined]) {
    if (normalizeComplaintLanguage(fallback) !== 'ro') {
      throw new Error('unknown languages should fall back to ro');
    }
  }
});

Deno.test('casuta complaints prefix the cabin number into the description', async () => {
  const { normalizeComplaintRoom, composeCasutaDescription, COMPLAINT_DESCRIPTION_MAX } =
    await import('../_shared/complaints.ts');

  if (normalizeComplaintRoom('  5  ') !== '5') {
    throw new Error('room should be trimmed');
  }
  if (normalizeComplaintRoom('  A   2  ') !== 'A 2') {
    throw new Error('internal whitespace should collapse to single spaces');
  }
  if (normalizeComplaintRoom('x'.repeat(60)).length !== 40) {
    throw new Error('room should be capped at 40 chars');
  }
  for (const blank of ['', '   ', null, undefined]) {
    if (normalizeComplaintRoom(blank) !== '') {
      throw new Error('blank room should normalize to an empty string');
    }
  }

  const composed = composeCasutaDescription('5', 'apa caldă nu funcționează');
  if (!composed.startsWith('Căsuța 5 — ')) {
    throw new Error('description should carry the "Căsuța <n> — " prefix');
  }
  if (!composed.includes('apa caldă nu funcționează')) {
    throw new Error('the guest text should follow the prefix');
  }

  const capped = composeCasutaDescription('5', 'x'.repeat(COMPLAINT_DESCRIPTION_MAX));
  if (capped.length > COMPLAINT_DESCRIPTION_MAX) {
    throw new Error('composed description must stay within the 2000-char bound');
  }
});

Deno.test('optional follow-up phone normalizes or drops to null', async () => {
  const { normalizeOptionalPhone } = await import('../_shared/complaints.ts');

  if (normalizeOptionalPhone('+373 600 12 345') !== '+37360012345') {
    throw new Error('a valid phone should have its separators stripped');
  }
  for (const blank of ['', '   ', '+', '+373', 'abc', '12345', null, undefined]) {
    if (normalizeOptionalPhone(blank) !== null) {
      throw new Error(`"${String(blank)}" should normalize to null`);
    }
  }
});

Deno.test('check-in welcome SMS is localized, links the complaints page, and stays within limits', async () => {
  const { composeCheckinWelcome } = await import('../_shared/notifications.ts');

  const base = {
    id: '1',
    check_in: '2026-06-19',
    check_out: '2026-06-20',
    total_price: 0,
    payment_type: 'cash',
    guest_email: '',
    guest_phone: '+37360000000',
    guest_first_name: 'Ana',
    guest_last_name: 'Pop',
  };

  const limits: Record<string, number> = { ro: 160, ru: 134, en: 160 }; // RU: two UCS-2 segments (67 chars each)
  const messages = new Set<string>();

  for (const language of ['ro', 'ru', 'en']) {
    const message = composeCheckinWelcome({ ...base, guest_language: language });

    if (message.sms.to !== base.guest_phone) {
      throw new Error('welcome SMS should target the guest phone');
    }
    if (message.email.to !== '') {
      throw new Error('welcome notification must be SMS-only (empty email recipient)');
    }
    if (!message.sms.message.includes('ecovila.md/complaints')) {
      throw new Error(`${language} welcome SMS must link the complaints page`);
    }
    if (message.sms.message.length > limits[language]) {
      throw new Error(
        `${language} welcome SMS is ${message.sms.message.length} chars, over ${limits[language]}`,
      );
    }
    messages.add(message.sms.message);
  }

  if (messages.size !== 3) {
    throw new Error('each language should produce a distinct welcome SMS');
  }
});

Deno.test('complaintStaffAlertSms builds a diacritic-free single-segment staff alert (ADR-097)', async () => {
  const { complaintStaffAlertSms } = await import('../_shared/notifications.ts');

  const casuta = complaintStaffAlertSms({
    category: 'casuta',
    roomNumber: '7',
    phone: '+37360111222',
  });
  if (
    casuta !==
      'Problema noua la EcoVila: Casuta, casuta 7. Tel oaspete: +37360111222. Detalii in CRM > Probleme.'
  ) {
    throw new Error(`unexpected casuta alert: ${casuta}`);
  }

  const facilities = complaintStaffAlertSms({ category: 'facilitati', phone: null });
  if (
    facilities !==
      'Problema noua la EcoVila: Facilitati. Fara telefon oaspete. Detalii in CRM > Probleme.'
  ) {
    throw new Error(`unexpected facilities alert: ${facilities}`);
  }

  // Only casuta carries the cabin; other categories never do.
  const personal = complaintStaffAlertSms({ category: 'personal', roomNumber: '9', phone: null });
  if (personal.includes('casuta')) {
    throw new Error('non-casuta alert must not include a cabin');
  }

  // Unknown category degrades to Altceva rather than leaking a raw value.
  const unknown = complaintStaffAlertSms({ category: 'nope', phone: null });
  if (!unknown.startsWith('Problema noua la EcoVila: Altceva.')) {
    throw new Error(`unknown category should fall back to Altceva: ${unknown}`);
  }

  for (const message of [casuta, facilities, personal, unknown]) {
    if (/[ăâîșțĂÂÎȘȚ]/.test(message)) {
      throw new Error(`staff alert must be diacritic-free (GSM-7): ${message}`);
    }
    if (message.length > 160) {
      throw new Error(`staff alert must fit one GSM-7 segment: ${message.length} chars`);
    }
  }
});
