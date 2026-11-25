import { assertEquals } from 'std/assert';

Deno.test('verifyMaibCallbackSignature validates raw body HMAC and replay window', async () => {
  const { createMaibCallbackSignature, verifyMaibCallbackSignature } = await import(
    '../_shared/maib.ts'
  );
  const rawBody =
    '{"checkoutId":"checkout-a","paymentId":"payment-a","paymentStatus":"Executed","orderId":"order-a"}';
  const timestamp = '1761032516817';
  const key = 'signature-key';
  const signature = await createMaibCallbackSignature(rawBody, timestamp, key);
  const headers = new Headers({
    'X-Signature': `sha256=${signature}`,
    'X-Signature-Timestamp': timestamp,
  });

  assertEquals(
    await verifyMaibCallbackSignature(rawBody, headers, key, {
      now: Number(timestamp) + 60_000,
      toleranceMs: 5 * 60_000,
    }),
    true,
  );
  assertEquals(
    await verifyMaibCallbackSignature(`${rawBody} `, headers, key, {
      now: Number(timestamp) + 60_000,
      toleranceMs: 5 * 60_000,
    }),
    false,
  );
  assertEquals(
    await verifyMaibCallbackSignature(rawBody, headers, key, {
      now: Number(timestamp) + 6 * 60_000,
      toleranceMs: 5 * 60_000,
    }),
    false,
  );
});

Deno.test('normalizeMaibCallbackStatus accepts Maib zero processing codes as paid', async () => {
  const {
    getMaibCallbackStatus,
    isMaibCallbackApproved,
    normalizeMaibCallbackStatus,
  } = await import('../_shared/maib.ts');
  const sandboxCallback = {
    checkoutId: '670ff6f5-21ea-423d-83eb-88d507371df0',
    paymentId: '49d55bbb-c8eb-49a7-8fe8-33e921f8261f',
    orderId: 'e9a964a1-6c0c-4c94-89c6-06c409ca2cc9',
    paymentStatus: 'Executed',
    processingStatus: 'OK',
    processingStatusCode: '000',
    paymentMethod: 'Card',
  };

  assertEquals(
    normalizeMaibCallbackStatus({
      ...sandboxCallback,
      processingStatusCode: '00',
    }),
    'paid',
  );
  assertEquals(normalizeMaibCallbackStatus(sandboxCallback), 'paid');
  assertEquals(getMaibCallbackStatus(sandboxCallback), 'paid');
  assertEquals(isMaibCallbackApproved(sandboxCallback), true);
});

Deno.test('normalizeMaibCallbackStatus does not fail unknown or non-terminal callbacks', async () => {
  const { normalizeMaibCallbackStatus } = await import('../_shared/maib.ts');

  assertEquals(normalizeMaibCallbackStatus({ paymentStatus: 'Failed' }), 'failed');
  assertEquals(normalizeMaibCallbackStatus({ paymentStatus: 'Cancelled' }), 'cancelled');
  assertEquals(normalizeMaibCallbackStatus({ paymentStatus: 'Canceled' }), 'cancelled');
  assertEquals(normalizeMaibCallbackStatus({ paymentStatus: 'Initialized' }), 'pending');
  assertEquals(
    normalizeMaibCallbackStatus({
      paymentStatus: 'Executed',
      processingStatus: 'OK',
      processingStatusCode: '05',
    }),
    'pending',
  );
});

Deno.test('buildMaibCheckoutPayload maps EcoVila booking context to Checkout v2 body', async () => {
  const { buildMaibCheckoutPayload } = await import('../_shared/maib.ts');

  assertEquals(
    buildMaibCheckoutPayload({
      amount: 3100,
      bookingGroupId: '00000000-0000-4000-8000-000000000001',
      description: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
      guestEmail: 'ana@example.md',
      guestName: 'Ana Munteanu',
      guestPhone: '+37360123456',
      language: 'ro',
      createdAt: '2026-05-26T00:00:00.000Z',
      callbackUrl: 'https://project.supabase.co/functions/v1/maib-callback',
      successUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=success',
      failUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=failed',
      ip: '203.0.113.10',
      userAgent: 'Unit Test',
    }),
    {
      amount: 3100,
      currency: 'MDL',
      orderInfo: {
        id: '00000000-0000-4000-8000-000000000001',
        description: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
        date: '2026-05-26T00:00:00.000Z',
        orderAmount: 3100,
        orderCurrency: 'MDL',
        deliveryAmount: null,
        deliveryCurrency: null,
        items: [
          {
            externalId: 'ecovila-booking',
            title: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
            amount: 3100,
            currency: 'MDL',
            quantity: 1,
            displayOrder: 1,
          },
        ],
      },
      payerInfo: {
        name: 'Ana Munteanu',
        email: 'ana@example.md',
        phone: '+37360123456',
        ip: '203.0.113.10',
        userAgent: 'Unit Test',
      },
      language: 'ro',
      callbackUrl: 'https://project.supabase.co/functions/v1/maib-callback',
      successUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=success',
      failUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=failed',
    },
  );
});

Deno.test('buildMaibCheckoutPayload omits empty optional payer fields', async () => {
  const { buildMaibCheckoutPayload } = await import('../_shared/maib.ts');
  const payload = buildMaibCheckoutPayload({
    amount: 2600,
    bookingGroupId: '00000000-0000-4000-8000-000000000001',
    description: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
    guestEmail: 'ana@example.md',
    guestName: 'Ana Munteanu',
    guestPhone: '+37360123456',
    callbackUrl: 'https://project.supabase.co/functions/v1/maib-callback',
    successUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=success',
    failUrl: 'https://ecovila.md/confirmare.html?id=reservation-a&payment=failed',
  });

  assertEquals(Object.hasOwn(payload.payerInfo, 'ip'), false);
  assertEquals(Object.hasOwn(payload.payerInfo, 'userAgent'), false);
});

Deno.test('getMaibCallbackAmount reads the captured amount from known payload fields', async () => {
  const { getMaibCallbackAmount } = await import('../_shared/maib.ts');

  assertEquals(getMaibCallbackAmount({ amount: 3100 }), 3100);
  assertEquals(getMaibCallbackAmount({ amount: '3100.50' }), 3100.5);
  assertEquals(getMaibCallbackAmount({ orderAmount: 2600 }), 2600);
  assertEquals(getMaibCallbackAmount({ result: { amount: 1800 } }), 1800);
  assertEquals(getMaibCallbackAmount({ amount: 'not-a-number' }), null);
  assertEquals(getMaibCallbackAmount({}), null);
});

Deno.test('buildMaibMiaQrPayload builds a dynamic fixed-amount MIA QR request', async () => {
  const { buildMaibMiaQrPayload } = await import('../_shared/maib.ts');

  assertEquals(
    buildMaibMiaQrPayload({
      amount: 3100,
      orderId: '00000000-0000-4000-8000-000000000001',
      description: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
      callbackUrl: 'https://project.supabase.co/functions/v1/maib-mia-callback',
      expiresAt: '2026-06-17T10:05:00.000Z',
    }),
    {
      type: 'Dynamic',
      amountType: 'Fixed',
      amount: 3100,
      currency: 'MDL',
      orderId: '00000000-0000-4000-8000-000000000001',
      description: 'EcoVila reservation 00000000-0000-4000-8000-000000000001',
      callbackUrl: 'https://project.supabase.co/functions/v1/maib-mia-callback',
      expiresAt: '2026-06-17T10:05:00.000Z',
    },
  );
});

Deno.test('normalizeMaibMiaPaymentStatus maps MIA payment states', async () => {
  const { normalizeMaibMiaPaymentStatus, isMaibMiaPaymentExecuted } = await import(
    '../_shared/maib.ts'
  );

  assertEquals(normalizeMaibMiaPaymentStatus({ status: 'Executed' }), 'paid');
  assertEquals(normalizeMaibMiaPaymentStatus({ status: 'Declined' }), 'failed');
  assertEquals(normalizeMaibMiaPaymentStatus({ status: 'Cancelled' }), 'cancelled');
  assertEquals(normalizeMaibMiaPaymentStatus({ status: 'Pending' }), 'pending');
  assertEquals(normalizeMaibMiaPaymentStatus({}), 'pending');
  assertEquals(isMaibMiaPaymentExecuted({ status: 'Executed' }), true);
  assertEquals(isMaibMiaPaymentExecuted({ status: 'Pending' }), false);
});

Deno.test('getMaibMiaCallback* helpers read flat and nested ids', async () => {
  const { getMaibMiaCallbackOrderId, getMaibMiaCallbackQrId } = await import('../_shared/maib.ts');

  assertEquals(getMaibMiaCallbackOrderId({ orderId: 'order-1' }), 'order-1');
  assertEquals(getMaibMiaCallbackOrderId({ result: { orderId: 'order-2' } }), 'order-2');
  assertEquals(getMaibMiaCallbackOrderId({}), '');
  assertEquals(getMaibMiaCallbackQrId({ qrId: 'qr-1' }), 'qr-1');
  assertEquals(getMaibMiaCallbackQrId({ result: { qrId: 'qr-2' } }), 'qr-2');
});

Deno.test('createMaibMiaQr posts a dynamic QR body and parses the result', async () => {
  const { createMaibMiaQr } = await import('../_shared/maib.ts');
  const calls: Array<{ url: string; body: unknown }> = [];
  const fetcher = ((url: string | URL, init?: RequestInit) => {
    const href = String(url);
    calls.push({ url: href, body: init?.body ? JSON.parse(String(init.body)) : null });

    if (href.endsWith('/v2/auth/token')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({ ok: true, result: { accessToken: 'tok', tokenType: 'Bearer' } }),
          { status: 200 },
        ),
      );
    }

    return Promise.resolve(
      new Response(
        JSON.stringify({
          ok: true,
          result: {
            qrId: 'qr-1',
            orderId: 'group-1',
            url: 'https://mia-qr.bnm.md/1/m/BNM/AGR',
            expiresAt: '2026-06-17T10:05:00.000Z',
          },
        }),
        { status: 200 },
      ),
    );
  }) as typeof fetch;

  const result = await createMaibMiaQr(
    {
      amount: 3100,
      orderId: 'group-1',
      description: 'EcoVila reservation group-1',
      callbackUrl: 'https://x/functions/v1/maib-mia-callback',
      expiresAt: '2026-06-17T10:05:00.000Z',
    },
    { fetcher, baseUrl: 'https://api.test', clientId: 'id', clientSecret: 'secret' },
  );

  assertEquals(result.qrId, 'qr-1');
  assertEquals(result.url, 'https://mia-qr.bnm.md/1/m/BNM/AGR');

  const qrCall = calls.find((call) => call.url.endsWith('/v2/mia/qr'));
  assertEquals((qrCall?.body as Record<string, unknown>)?.type, 'Dynamic');
  assertEquals((qrCall?.body as Record<string, unknown>)?.amountType, 'Fixed');
  assertEquals((qrCall?.body as Record<string, unknown>)?.orderId, 'group-1');
});

Deno.test('getMaibMiaPaymentByOrderId prefers the executed payment attempt', async () => {
  const { getMaibMiaPaymentByOrderId } = await import('../_shared/maib.ts');
  const fetcher = ((url: string | URL) => {
    const href = String(url);
    if (href.endsWith('/v2/auth/token')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({ ok: true, result: { accessToken: 'tok', tokenType: 'Bearer' } }),
          { status: 200 },
        ),
      );
    }

    return Promise.resolve(
      new Response(
        JSON.stringify({
          ok: true,
          result: {
            totalCount: 2,
            items: [
              {
                payId: 'p-pending',
                status: 'Pending',
                amount: 3100,
                currency: 'MDL',
                orderId: 'g',
                qrId: 'qr',
              },
              {
                payId: 'p-exec',
                status: 'Executed',
                amount: 3100,
                currency: 'MDL',
                orderId: 'g',
                qrId: 'qr',
              },
            ],
          },
        }),
        { status: 200 },
      ),
    );
  }) as typeof fetch;

  const payment = await getMaibMiaPaymentByOrderId('g', {
    fetcher,
    baseUrl: 'https://api.test',
    clientId: 'id',
    clientSecret: 'secret',
  });

  assertEquals(payment?.payId, 'p-exec');
  assertEquals(payment?.status, 'Executed');
  assertEquals(payment?.amount, 3100);
});

// ── B-54 / ADR-121: one success test for every MAIB call ────────────────────
// The exact body MAIB returned, with HTTP 2xx, for two MIA refunds that never
// executed. It has no `ok` and no `result`.
const MAIB_COMMON_2 = {
  errors: [{
    errorArgs: null,
    errorCode: 'maib.common-2',
    errorMessage: 'Technical error occurred in the system. Call system administrators.',
  }],
};

const TEST_OPTIONS = { baseUrl: 'https://api.test', clientId: 'id', clientSecret: 'secret' };

// Token succeeds unless `tokenBody` is given; every other call gets `body`.
function answeringFetcher(
  body: unknown,
  init: { status?: number; raw?: string; tokenBody?: unknown } = {},
) {
  return ((url: string | URL | Request) => {
    if (String(url).endsWith('/v2/auth/token')) {
      const tokenBody = init.tokenBody ??
        { ok: true, result: { accessToken: 'tok', tokenType: 'Bearer' } };
      return Promise.resolve(new Response(JSON.stringify(tokenBody), { status: 200 }));
    }
    const text = init.raw ?? JSON.stringify(body);
    const status = init.status ?? 200;
    // A 204 cannot carry a body at all.
    return Promise.resolve(new Response(status === 204 ? null : text, { status }));
  }) as typeof fetch;
}

async function assertMaibApiError(
  call: () => Promise<unknown>,
  expected: { httpStatus: number; codes: string[]; message: string; detail?: string },
) {
  const { MaibApiError, maibErrorDetail } = await import('../_shared/maib.ts');
  let thrown: unknown = null;
  try {
    await call();
  } catch (error) {
    thrown = error;
  }
  if (!(thrown instanceof MaibApiError)) {
    throw new Error(`expected MaibApiError, got ${String(thrown)}`);
  }
  assertEquals(thrown.httpStatus, expected.httpStatus);
  assertEquals(thrown.codes, expected.codes);
  assertEquals(thrown.message, expected.message);
  assertEquals(maibErrorDetail(thrown), expected.detail ?? expected.message);
  return thrown;
}

Deno.test('every throwing MAIB helper rejects a 2xx maib.common-2 body with the code in the message', async () => {
  const maib = await import('../_shared/maib.ts');
  const options = { ...TEST_OPTIONS, fetcher: answeringFetcher(MAIB_COMMON_2) };
  // The message stays MAIB's bare text (some payment endpoints already show it
  // to guests, B-57); refund records and alerts use the code-prefixed detail.
  const expected = {
    httpStatus: 200,
    codes: ['maib.common-2'],
    message: 'Technical error occurred in the system. Call system administrators.',
    detail: 'maib.common-2: Technical error occurred in the system. Call system administrators.',
  };
  const calls: Array<[string, () => Promise<unknown>]> = [
    ['refundMaibPayment', () => maib.refundMaibPayment('pay-1', 2564, 'test', options)],
    [
      'createMaibCheckout',
      () =>
        maib.createMaibCheckout({
          amount: 2600,
          orderId: 'g-1',
          description: 'EcoVila',
          guestEmail: 'guest@example.test',
          guestName: 'Guest',
          guestPhone: '+37360000000',
          callbackUrl: 'https://cb.test',
          successUrl: 'https://ok.test',
          failUrl: 'https://fail.test',
        }, options),
    ],
    ['getMaibCheckout', () => maib.getMaibCheckout('checkout-1', options)],
    [
      'createMaibMiaQr',
      () =>
        maib.createMaibMiaQr({
          amount: 2600,
          orderId: 'g-1',
          description: 'EcoVila',
          callbackUrl: 'https://cb.test',
          expiresAt: '2026-11-25T10:00:00Z',
        }, options),
    ],
    ['getMaibMiaPaymentByOrderId', () => maib.getMaibMiaPaymentByOrderId('g-1', options)],
    ['cancelMaibMiaQr', () => maib.cancelMaibMiaQr('qr-1', 'superseded', options)],
    [
      'getMaibAccessToken',
      () =>
        maib.getMaibAccessToken({
          ...TEST_OPTIONS,
          fetcher: answeringFetcher({}, { tokenBody: MAIB_COMMON_2 }),
        }),
    ],
  ];

  for (const [name, call] of calls) {
    const error = await assertMaibApiError(call, expected);
    assertEquals(error.toPayload().errors, MAIB_COMMON_2.errors, name);
    assertEquals(error.toPayload().httpStatus, 200, name);
  }
});

Deno.test('cancelMaibCheckout stays best-effort on a 2xx maib.common-2 body', async () => {
  const { cancelMaibCheckout } = await import('../_shared/maib.ts');
  const originalError = console.error;
  console.error = () => {};
  try {
    assertEquals(
      await cancelMaibCheckout('checkout-1', 'late', {
        ...TEST_OPTIONS,
        fetcher: answeringFetcher(MAIB_COMMON_2),
      }),
      false,
    );
  } finally {
    console.error = originalError;
  }
});

Deno.test('refundMaibPayment only accepts an explicit ok:true answer', async () => {
  const { refundMaibPayment } = await import('../_shared/maib.ts');
  const fallback = 'Maib refund could not be created.';
  const unconfirmed: Array<[unknown, { raw?: string }]> = [
    [{ result: { status: 'Created', refundId: 'r-1' } }, {}],
    [{}, {}],
    [{ ok: true, result: { status: 'OK' }, errors: [{ errorCode: 'warn-1' }] }, {}],
    [null, {}],
    [[], {}],
    [null, { raw: '' }],
    [null, { raw: '<html>502 Bad Gateway</html>' }],
  ];
  for (const [body, init] of unconfirmed) {
    const codes = Array.isArray((body as { errors?: unknown })?.errors) ? ['warn-1'] : [];
    const error = await assertMaibApiError(
      () =>
        refundMaibPayment('pay-1', 100, 'test', {
          ...TEST_OPTIONS,
          fetcher: answeringFetcher(body, init),
        }),
      { httpStatus: 200, codes, message: codes.length ? 'warn-1' : fallback },
    );
    // The stored evidence is always a JSON object, never null.
    assertEquals(typeof error.toPayload(), 'object');
  }

  const html = await assertMaibApiError(
    () =>
      refundMaibPayment('pay-1', 100, 'test', {
        ...TEST_OPTIONS,
        fetcher: answeringFetcher(null, { raw: '<html>502 Bad Gateway</html>' }),
      }),
    { httpStatus: 200, codes: [], message: fallback },
  );
  assertEquals(html.toPayload(), { raw: '<html>502 Bad Gateway</html>', httpStatus: 200 });

  const success = { ok: true, result: { refundId: 'r-1', status: 'Created' } };
  assertEquals(
    await refundMaibPayment('pay-1', 100, 'test', {
      ...TEST_OPTIONS,
      fetcher: answeringFetcher(success),
    }),
    success,
  );
});

Deno.test('non-refund MAIB calls tolerate an errors list next to ok:true', async () => {
  // Payment sessions must never be blocked by an advisory warning (ADR-121).
  const { createMaibMiaQr } = await import('../_shared/maib.ts');
  const qr = await createMaibMiaQr({
    amount: 2600,
    orderId: 'g-1',
    description: 'EcoVila',
    callbackUrl: 'https://cb.test',
    expiresAt: '2026-11-25T10:00:00Z',
  }, {
    ...TEST_OPTIONS,
    fetcher: answeringFetcher({
      ok: true,
      errors: [{ errorCode: 'advisory' }],
      result: { qrId: 'qr-1', url: 'https://qr.test/1' },
    }),
  });
  assertEquals(qr.qrId, 'qr-1');
});

Deno.test('a non-2xx MAIB answer still fails with the provider code', async () => {
  const { getMaibMiaPaymentByOrderId } = await import('../_shared/maib.ts');
  await assertMaibApiError(
    () =>
      getMaibMiaPaymentByOrderId('g-1', {
        ...TEST_OPTIONS,
        fetcher: answeringFetcher(
          { ok: false, errors: [{ errorCode: 'mia-9', errorMessage: 'Not found' }] },
          { status: 404 },
        ),
      }),
    { httpStatus: 404, codes: ['mia-9'], message: 'Not found', detail: 'mia-9: Not found' },
  );
});

Deno.test('reads and cancels keep an empty 2xx body a no-op; refunds and sessions do not', async () => {
  const maib = await import('../_shared/maib.ts');
  for (const status of [200, 204]) {
    const options = {
      ...TEST_OPTIONS,
      fetcher: answeringFetcher(null, { status, raw: '' }),
    };
    assertEquals(await maib.getMaibMiaPaymentByOrderId('g-1', options), null);
    assertEquals((await maib.getMaibCheckout('checkout-1', options)).status, '');
    assertEquals(await maib.cancelMaibCheckout('checkout-1', 'late', options), true);
    assertEquals(await maib.cancelMaibMiaQr('qr-1', 'late', options), {});
  }

  const empty = { ...TEST_OPTIONS, fetcher: answeringFetcher(null, { raw: '' }) };
  await assertMaibApiError(
    () => maib.refundMaibPayment('pay-1', 100, 'test', empty),
    { httpStatus: 200, codes: [], message: 'Maib refund could not be created.' },
  );
  await assertMaibApiError(
    () =>
      maib.createMaibMiaQr({
        amount: 2600,
        orderId: 'g-1',
        description: 'EcoVila',
        callbackUrl: 'https://cb.test',
        expiresAt: '2026-11-25T10:00:00Z',
      }, empty),
    { httpStatus: 200, codes: [], message: 'Maib MIA QR could not be created.' },
  );
});

Deno.test('getMaibMiaPaymentByOrderId still reads "no payments yet" as null', async () => {
  const { getMaibMiaPaymentByOrderId } = await import('../_shared/maib.ts');
  for (
    const body of [{ ok: true, result: { items: [], totalCount: 0 } }, { ok: true, result: null }]
  ) {
    assertEquals(
      await getMaibMiaPaymentByOrderId('g-1', { ...TEST_OPTIONS, fetcher: answeringFetcher(body) }),
      null,
    );
  }
});

Deno.test('a 2xx ok:false body and multiple errors fail with every code kept', async () => {
  const { getMaibCheckout } = await import('../_shared/maib.ts');
  await assertMaibApiError(
    () =>
      getMaibCheckout('checkout-1', {
        ...TEST_OPTIONS,
        fetcher: answeringFetcher({
          ok: false,
          errors: [
            { errorCode: 'a-1', errorMessage: 'First' },
            { errorCode: 'b-2', errorMessage: 'Second' },
          ],
        }),
      }),
    {
      httpStatus: 200,
      codes: ['a-1', 'b-2'],
      message: 'First; Second',
      detail: 'a-1, b-2: First; Second',
    },
  );
  // A read with an advisory error next to ok:true still answers.
  const checkout = await getMaibCheckout('checkout-1', {
    ...TEST_OPTIONS,
    fetcher: answeringFetcher({
      ok: true,
      errors: [{ errorCode: 'advisory' }],
      result: { status: 'Completed', amount: 2600, currency: 'MDL' },
    }),
  });
  assertEquals(checkout.status, 'Completed');
});
