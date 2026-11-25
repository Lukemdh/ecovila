// ADR-088: a MAIB refund is only "done" when the provider says so. These tests
// pin the interpretation rules the whole refund pipeline keys on.
import { assertEquals } from 'std/assert';
import { interpretMaibRefundResponse } from '../_shared/refunds.ts';

Deno.test('interpretMaibRefundResponse treats result.status OK as completed', () => {
  const verdict = interpretMaibRefundResponse({
    ok: true,
    result: { payId: 'p1', status: 'OK', refundId: 42 },
  });
  assertEquals(verdict.completed, true);
  assertEquals(verdict.alreadyRefunded, false);
  assertEquals(verdict.providerStatus, 'OK');
  assertEquals(verdict.refundId, '42');
});

Deno.test('interpretMaibRefundResponse treats CREATED as completed (MIA instant refund success)', () => {
  // MAIB reports a successful MIA refund as result.status CREATED; the money
  // settles immediately (verified against the maibmerchants statement, ADR-094).
  const verdict = interpretMaibRefundResponse({
    ok: true,
    result: { status: 'CREATED', refundId: 'r-mia-1' },
  });
  assertEquals(verdict.completed, true);
  assertEquals(verdict.alreadyRefunded, false);
  assertEquals(verdict.providerStatus, 'CREATED');
  assertEquals(verdict.refundId, 'r-mia-1');
});

Deno.test('interpretMaibRefundResponse treats REVERSED as already refunded, not a new completion', () => {
  const verdict = interpretMaibRefundResponse({
    ok: true,
    result: { payId: 'p1', status: 'REVERSED' },
  });
  assertEquals(verdict.completed, false);
  assertEquals(verdict.alreadyRefunded, true);
  assertEquals(verdict.providerStatus, 'REVERSED');
});

Deno.test('interpretMaibRefundResponse leaves any other status unresolved (insufficient funds shape)', () => {
  for (const status of ['FAILED', 'PENDING', 'DECLINED', 'error']) {
    const verdict = interpretMaibRefundResponse({ ok: true, result: { status } });
    assertEquals(verdict.completed, false, `status ${status} must not complete`);
    assertEquals(verdict.alreadyRefunded, false);
    assertEquals(verdict.providerStatus, status.toUpperCase());
  }
});

Deno.test('interpretMaibRefundResponse keeps the legacy no-status response as completed', () => {
  // Pre-ADR-088 responses carried no status field. ADR-121 keeps them completed
  // only with ok:true AND a refundId as evidence that money moved.
  const verdict = interpretMaibRefundResponse({ ok: true, result: { refundId: 'r-9' } });
  assertEquals(verdict.completed, true);
  assertEquals(verdict.refundId, 'r-9');
});

// B-54 / ADR-121: the exact body MAIB returned for two MIA refunds that never
// executed. It has no `ok` and no `result`, and used to be read as a success.
const PRODUCTION_ERROR_BODY = {
  errors: [{
    errorArgs: null,
    errorCode: 'maib.common-2',
    errorMessage: 'Technical error occurred in the system. Call system administrators.',
  }],
};

Deno.test('interpretMaibRefundResponse never completes the production maib.common-2 error body', () => {
  const verdict = interpretMaibRefundResponse(PRODUCTION_ERROR_BODY);
  assertEquals(verdict.completed, false);
  assertEquals(verdict.alreadyRefunded, false);
  assertEquals(verdict.refundId, null);
});

Deno.test('interpretMaibRefundResponse leaves malformed and evidence-free bodies unresolved', () => {
  const bodies: unknown[] = [
    null,
    undefined,
    'nope',
    42,
    [],
    {},
    { ok: true },
    { ok: true, result: {} },
    { ok: true, result: null },
    { ok: true, result: { status: '' } },
    { ok: true, result: [] },
  ];
  for (const body of bodies) {
    const verdict = interpretMaibRefundResponse(body);
    assertEquals(verdict.completed, false, `${JSON.stringify(body)} must not complete`);
    assertEquals(verdict.alreadyRefunded, false, `${JSON.stringify(body)} is not REVERSED`);
  }
});

Deno.test('interpretMaibRefundResponse needs an explicit ok:true and no errors for every success status', () => {
  const bodies: unknown[] = [
    { result: { status: 'Created', refundId: 'r-1' } },
    { ok: false, result: { status: 'OK' } },
    { ok: false, result: { status: 'CREATED', refundId: 'r-1' } },
    { ok: 'true', result: { status: 'OK' } },
    { ok: true, result: { status: 'OK' }, errors: [{ errorCode: 'x' }] },
    { ...PRODUCTION_ERROR_BODY, result: { status: 'REVERSED' } },
    { ok: false, result: { status: 'REVERSED' } },
  ];
  for (const body of bodies) {
    const verdict = interpretMaibRefundResponse(body);
    assertEquals(verdict.completed, false, `${JSON.stringify(body)} must not complete`);
    assertEquals(verdict.alreadyRefunded, false, `${JSON.stringify(body)} must not resolve`);
  }
});

Deno.test('interpretMaibRefundResponse accepts the 45 production success shapes', () => {
  // Every successful refund recorded in production (2026-11-25) has this shape.
  const verdict = interpretMaibRefundResponse({
    ok: true,
    result: { refundId: '381fac97-2703-4297-98a5-5922470e7b62', status: 'Created' },
  });
  assertEquals(verdict.completed, true);
  assertEquals(verdict.providerStatus, 'CREATED');
  assertEquals(verdict.refundId, '381fac97-2703-4297-98a5-5922470e7b62');
  // An empty errors list is not an error.
  assertEquals(
    interpretMaibRefundResponse({ ok: true, errors: [], result: { status: 'OK' } }).completed,
    true,
  );
});
