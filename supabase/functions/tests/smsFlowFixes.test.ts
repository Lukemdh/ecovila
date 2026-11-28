import { assert, assertEquals } from 'std/assert';
import { notificationEventsTable } from './notificationEventsStore.ts';
import {
  dispatchImmediateNotificationOnce,
  dispatchScheduledNotificationOnce,
  NotificationDeliveryError,
  type NotificationMessage,
} from '../_shared/notifications.ts';
import {
  excludeEarlierPartialCancellations,
  PARTIAL_CANCELLATION_REASON,
} from '../_shared/reservations.ts';
import {
  claimVerificationAttempt,
  LOOKUP_MAX_ATTEMPTS,
  todayIso,
} from '../_shared/reservationManage.ts';
import { smsBodyFailure } from '../_shared/providers.ts';
import { retryFailedNotifications } from '../_shared/notificationRetries.ts';

const MESSAGE: NotificationMessage = {
  sms: { to: '+37360000000', message: 'hello' },
  email: { to: 'guest@example.md', subject: 's', html: '<p>h</p>', text: 'h' },
};

function eventsClient(rows: Array<Record<string, unknown>>) {
  return {
    from(table: string) {
      if (table !== 'notification_events') throw new Error(`unexpected table ${table}`);
      return notificationEventsTable(rows);
    },
  } as never;
}

// --- cancellation after a partial cancellation --------------------------------

Deno.test('a full CRM cancellation leaves villas from an earlier partial cancel out of the owner pick', () => {
  const rows = [
    { id: 'a', cancellation_reason: PARTIAL_CANCELLATION_REASON },
    { id: 'b', cancellation_reason: 'Anulat din CRM' },
    { id: 'c', cancellation_reason: 'Anulat din CRM' },
  ];
  // 'a' already owns the partial cancel's 'reservation_cancelled' row; keeping it
  // would make it the owner again and the final SMS would be skipped as a duplicate.
  assertEquals(excludeEarlierPartialCancellations(rows).map((row) => row.id), ['b', 'c']);
  // Nothing else cancelled: keep the rows, behaviour unchanged.
  const onlyPartial = [{ id: 'a', cancellation_reason: PARTIAL_CANCELLATION_REASON }];
  assertEquals(excludeEarlierPartialCancellations(onlyPartial), onlyPartial);
});

// --- immediate sends record failures truthfully --------------------------------

Deno.test('an immediate notification whose SMS fails is recorded failed, not sent, and is retryable', async () => {
  const rows: Array<Record<string, unknown>> = [];
  const client = eventsClient(rows);
  const failing = () =>
    Promise.reject(new NotificationDeliveryError('SMS provider failed: down', true, {}));

  const first = await dispatchImmediateNotificationOnce(
    client,
    'r1',
    'reservation_cancelled',
    MESSAGE,
    {},
    { dispatch: failing },
  );
  assertEquals(first.sent, false);
  assertEquals(first.emailDelivered, true);
  assert(first.error?.includes('SMS provider failed'));
  assertEquals(rows[0].delivery_status, 'failed');

  // A later call re-claims the failed row and resends the SMS without the email.
  const sentMessages: NotificationMessage[] = [];
  const second = await dispatchImmediateNotificationOnce(
    client,
    'r1',
    'reservation_cancelled',
    MESSAGE,
    {},
    {
      dispatch: (message) => {
        sentMessages.push(message);
        return Promise.resolve({ sms: { id: 'ok' }, email: { skipped: true } });
      },
    },
  );
  assertEquals(second.sent, true);
  assertEquals(rows[0].delivery_status, 'sent');
  assertEquals(sentMessages[0].email.to, '');
  assertEquals(sentMessages[0].sms?.to, MESSAGE.sms?.to);
});

Deno.test('a scheduled retry resends the email when the earlier attempt lost both channels', async () => {
  const rows: Array<Record<string, unknown>> = [];
  const client = eventsClient(rows);

  await dispatchScheduledNotificationOnce(client, 'r2', 'arrival_24h', MESSAGE, {}, {
    dispatch: () => Promise.reject(new NotificationDeliveryError('both down', false, {})),
  }).catch(() => undefined);

  const sent: NotificationMessage[] = [];
  await dispatchScheduledNotificationOnce(client, 'r2', 'arrival_24h', MESSAGE, {}, {
    dispatch: (message) => {
      sent.push(message);
      return Promise.resolve({ sms: {}, email: {} });
    },
  });
  assertEquals(sent[0].email.to, MESSAGE.email.to);
});

Deno.test('a message factory is not built when the claim is lost', async () => {
  const rows: Array<Record<string, unknown>> = [{
    reservation_id: 'r3',
    event_type: 'payment_confirmation',
    delivery_status: 'sent',
    attempt_count: 1,
    attempted_at: new Date().toISOString(),
  }];
  let built = 0;
  const outcome = await dispatchImmediateNotificationOnce(
    eventsClient(rows),
    'r3',
    'payment_confirmation',
    () => {
      built += 1;
      return MESSAGE;
    },
  );
  assertEquals(outcome.skipped_duplicate, true);
  assertEquals(built, 0);
});

// --- OTP attempts ---------------------------------------------------------------

function lookupCodesClient(row: { id: string; attempts: number }) {
  // Models PostgREST's conditional update: the patch lands only while every
  // eq() filter still matches the row at the moment the request is executed.
  return {
    from(_table: string) {
      return {
        update(patch: { attempts: number }) {
          const filters: Record<string, unknown> = {};
          const chain = {
            eq(column: string, value: unknown) {
              filters[column] = value;
              return chain;
            },
            async select() {
              await Promise.resolve();
              const matches = Object.entries(filters).every(
                ([column, value]) => (row as Record<string, unknown>)[column] === value,
              );
              if (!matches) return { data: [], error: null };
              row.attempts = patch.attempts;
              return { data: [{ id: row.id }], error: null };
            },
          };
          return chain;
        },
        select() {
          return {
            eq() {
              return {
                maybeSingle: () => Promise.resolve({ data: { ...row }, error: null }),
              };
            },
          };
        },
      };
    },
  } as never;
}

Deno.test('parallel guesses cannot spend more than the allowed verification attempts', async () => {
  const row = { id: 'lookup-1', attempts: 0 };
  const client = lookupCodesClient(row);
  // 40 guesses fired at once, all having read attempts = 0 (the old race).
  const claims = await Promise.all(
    Array.from({ length: 40 }, () => claimVerificationAttempt(client, { id: row.id, attempts: 0 })),
  );
  assertEquals(claims.filter(Boolean).length, LOOKUP_MAX_ATTEMPTS);
  assertEquals(row.attempts, LOOKUP_MAX_ATTEMPTS);
  assertEquals(await claimVerificationAttempt(client, { ...row }), false);
});

Deno.test('lookup "today" follows the Chisinau calendar, not UTC', () => {
  // 22:30 UTC on 14 July is already 01:30 on 15 July in Chisinau (EEST).
  assertEquals(todayIso(new Date('2026-07-14T22:30:00Z')), '2026-07-15');
  assertEquals(todayIso(new Date('2026-07-14T12:00:00Z')), '2026-07-14');
});

// --- sms.md error bodies ---------------------------------------------------------

Deno.test('an SMS gateway error reported inside an HTTP 200 body counts as a failure', () => {
  for (
    const body of [
      { success: false },
      { ok: false },
      { status: 'error', message: 'invalid number' },
      { status: 'FAILED' },
      { error: 'Insufficient balance' },
      { errors: ['bad sender'] },
    ]
  ) {
    assert(smsBodyFailure(body), JSON.stringify(body));
  }
  // Success shapes, including unknown ones, are left alone.
  for (const body of [{}, { id: 'abc' }, { status: 'success' }, { error: null }, { errors: [] }]) {
    assertEquals(smsBodyFailure(body), '', JSON.stringify(body));
  }
});

Deno.test('sendSms throws when sms.md answers 200 with an error', async () => {
  const { sendSms } = await import('../_shared/providers.ts');
  const previous = {
    token: Deno.env.get('SMSMD_API_TOKEN'),
    from: Deno.env.get('SMSMD_FROM'),
  };
  Deno.env.set('SMSMD_API_TOKEN', 'token');
  Deno.env.set('SMSMD_FROM', 'EcoVila');
  try {
    const fetcher = (() =>
      Promise.resolve(
        new Response('{"status":"error","message":"no credit"}', { status: 200 }),
      )) as typeof fetch;
    let failed = false;
    await sendSms({ to: '+37360000000', message: 'x' }, { fetcher }).catch(() => {
      failed = true;
    });
    assertEquals(failed, true);
  } finally {
    if (previous.token === undefined) Deno.env.delete('SMSMD_API_TOKEN');
    else Deno.env.set('SMSMD_API_TOKEN', previous.token);
    if (previous.from === undefined) Deno.env.delete('SMSMD_FROM');
    else Deno.env.set('SMSMD_FROM', previous.from);
  }
});

// --- retry sweep -----------------------------------------------------------------

function sweepClient(
  events: Array<Record<string, unknown>>,
  reservations: Array<Record<string, unknown>>,
) {
  return {
    from(table: string) {
      if (table === 'notification_events') {
        const base = notificationEventsTable(events);
        return {
          ...base,
          // The sweep's candidate query uses range filters the generic store lacks.
          select: () => {
            const filters: Array<(row: Record<string, unknown>) => boolean> = [];
            const chain = {
              in: (column: string, values: unknown[]) => {
                filters.push((row) => values.includes(row[column]));
                return chain;
              },
              lt: (column: string, value: number) => {
                filters.push((row) => Number(row[column]) < value);
                return chain;
              },
              gte: (column: string, value: string) => {
                filters.push((row) => String(row[column]) >= value);
                return chain;
              },
              lte: (column: string, value: string) => {
                filters.push((row) => String(row[column]) <= value);
                return chain;
              },
              order: () => chain,
              limit: () =>
                Promise.resolve({
                  data: events.filter((r) => filters.every((f) => f(r))),
                  error: null,
                }),
              eq: (column: string, value: unknown) => base.select('').eq(column, value),
            };
            return chain;
          },
        };
      }
      if (table === 'reservations') {
        const filters: Record<string, unknown> = {};
        const chain = {
          select: () => chain,
          eq: (column: string, value: unknown) => {
            filters[column] = value;
            return chain;
          },
          maybeSingle: () =>
            Promise.resolve({
              data: reservations.find((row) =>
                Object.entries(filters).every(([column, value]) => row[column] === value)
              ) ?? null,
              error: null,
            }),
          then: (resolve: (value: unknown) => unknown) =>
            Promise.resolve({
              data: reservations.filter((row) =>
                Object.entries(filters).every(([column, value]) => row[column] === value)
              ),
              error: null,
            }).then(resolve),
        };
        return chain;
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as never;
}

function expiredCash(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    booking_group_id: null,
    guest_first_name: 'Ana',
    guest_last_name: 'Pop',
    guest_phone: '+37360000000',
    guest_email: 'ana@example.md',
    guest_language: 'ro',
    check_in: '2026-07-20',
    check_out: '2026-07-21',
    total_price: 1000,
    payment_type: 'cash',
    payment_status: 'cancelled',
    cancellation_reason: 'cash_expired',
    rooms: { number: 3, type: 'small' },
    ...overrides,
  };
}

Deno.test('the retry sweep resends a failed cash-expiry SMS and drops one that no longer applies', async () => {
  const now = new Date('2026-07-15T10:00:00Z');
  const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const events: Array<Record<string, unknown>> = [
    {
      reservation_id: 'expired',
      event_type: 'cash_expired',
      delivery_status: 'failed',
      attempt_count: 1,
      attempted_at: tenMinutesAgo,
    },
    {
      // Reinstated by the settlement backstop: it was paid after all.
      reservation_id: 'reinstated',
      event_type: 'cash_expired',
      delivery_status: 'failed',
      attempt_count: 1,
      attempted_at: tenMinutesAgo,
    },
    {
      reservation_id: 'paid-card',
      event_type: 'payment_confirmation',
      delivery_status: 'failed',
      attempt_count: 1,
      attempted_at: tenMinutesAgo,
    },
    {
      // Attempted a minute ago: too soon to retry.
      reservation_id: 'recent',
      event_type: 'cash_expired',
      delivery_status: 'failed',
      attempt_count: 1,
      attempted_at: new Date(now.getTime() - 60 * 1000).toISOString(),
    },
  ];
  const reservations = [
    expiredCash('expired'),
    expiredCash('reinstated', { payment_status: 'paid', cancellation_reason: null }),
  ];
  const sent: NotificationMessage[] = [];
  const retriedPayments: string[] = [];

  const results = await retryFailedNotifications(sweepClient(events, reservations), now, {
    dispatch: (message) => {
      sent.push(message);
      return Promise.resolve({ sms: { id: 'ok' }, email: { id: 'ok' } });
    },
    retryPaymentConfirmation: (_client, reservationId) => {
      retriedPayments.push(reservationId);
      return Promise.resolve({ reservationId, sent: true, skipped_duplicate: false });
    },
  });

  assertEquals(results.map((result) => result.reservationId).sort(), [
    'expired',
    'paid-card',
    'reinstated',
  ]);
  assertEquals(sent.length, 1);
  assert(sent[0].sms?.message.includes('anulata'));
  assertEquals(events.find((row) => row.reservation_id === 'expired')?.delivery_status, 'sent');
  assertEquals(
    events.find((row) => row.reservation_id === 'reinstated')?.delivery_status,
    'abandoned',
  );
  assertEquals(events.find((row) => row.reservation_id === 'recent')?.delivery_status, 'failed');
  assertEquals(retriedPayments, ['paid-card']);
});
