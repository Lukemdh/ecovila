import { retryPaymentConfirmation } from './bookingSettlement.ts';
import {
  composeExpiredCashCancellation,
  dispatchNotification,
  dispatchScheduledNotificationOnce,
  markNotificationEventFailed,
  MAX_SCHEDULED_NOTIFICATION_ATTEMPTS,
} from './notifications.ts';
import type { NotificationReservation } from './notifications.ts';
import { withRoomFields } from './reservations.ts';
import type { SupabaseClient, SupabaseQueryResult } from './supabaseAdmin.ts';

/**
 * Retry sweep for guest notifications whose only trigger is a one-off event.
 *
 * Reminders and review requests retry by themselves: their cron re-selects the
 * same guests on the next tick. A payment confirmation (sent when the payment
 * settles) and a cash-expiry notice (sent in the run that cancels the booking)
 * are never selected again, so a provider blip used to be final and the guest
 * simply never got the SMS. This sweep, run from the every-minute
 * expire-cash-reservations cron, re-dispatches their 'failed' rows — and
 * 'reserved' rows a crash left behind — through the same claim as the first
 * send, so the attempt cap (3) and exactly-once dedup still hold.
 */
export const RETRYABLE_NOTIFICATION_EVENTS = ['payment_confirmation', 'cash_expired'] as const;

// Wait this long after an attempt before retrying it (also covers the 3-minute
// staleness rule for 'reserved' rows), and give up on rows older than a day.
export const NOTIFICATION_RETRY_DELAY_MS = 5 * 60 * 1000;
export const NOTIFICATION_RETRY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const NOTIFICATION_RETRY_BATCH = 20;

type RetryCandidateRow = {
  reservation_id: string;
  event_type: string;
  delivery_status: string;
  attempt_count: number | string | null;
  attempted_at: string | null;
};

type CashExpiredRow = NotificationReservation & {
  booking_group_id?: string | null;
  payment_status?: string | null;
  cancellation_reason?: string | null;
  rooms?: { number?: number | string | null; type?: string | null } | null;
};

export type NotificationRetryResult = {
  reservationId: string;
  eventType: string;
  sent: boolean;
  dropped?: string;
  error?: string;
};

type RetryDeps = {
  retryPaymentConfirmation?: typeof retryPaymentConfirmation;
  dispatch?: typeof dispatchNotification;
};

type Filter<T> = PromiseLike<SupabaseQueryResult<T>> & {
  eq(column: string, value: unknown): Filter<T>;
  in(column: string, values: unknown[]): Filter<T>;
  gte(column: string, value: unknown): Filter<T>;
  lte(column: string, value: unknown): Filter<T>;
  lt(column: string, value: unknown): Filter<T>;
  order(column: string, options?: Record<string, unknown>): Filter<T>;
  limit(count: number): Filter<T>;
  maybeSingle(): PromiseLike<SupabaseQueryResult<T extends Array<infer R> ? R | null : T | null>>;
};

function from<T>(client: SupabaseClient, name: string) {
  return client.from(name) as unknown as { select(columns: string): Filter<T> };
}

const CASH_EXPIRED_COLUMNS =
  'id, booking_group_id, guest_first_name, guest_last_name, guest_phone, guest_email, guest_language, check_in, check_out, total_price, payment_type, payment_status, cancellation_reason, rooms(number, type)';

export async function retryFailedNotifications(
  client: SupabaseClient,
  now = new Date(),
  deps: RetryDeps = {},
): Promise<NotificationRetryResult[]> {
  const { data, error } = await from<RetryCandidateRow[]>(client, 'notification_events')
    .select('reservation_id, event_type, delivery_status, attempt_count, attempted_at')
    .in('event_type', [...RETRYABLE_NOTIFICATION_EVENTS])
    .in('delivery_status', ['failed', 'reserved'])
    .lt('attempt_count', MAX_SCHEDULED_NOTIFICATION_ATTEMPTS)
    .gte('attempted_at', new Date(now.getTime() - NOTIFICATION_RETRY_MAX_AGE_MS).toISOString())
    .lte('attempted_at', new Date(now.getTime() - NOTIFICATION_RETRY_DELAY_MS).toISOString())
    .order('attempted_at', { ascending: true })
    .limit(NOTIFICATION_RETRY_BATCH);

  if (error) throw new Error(error.message);

  const results: NotificationRetryResult[] = [];
  for (const row of data || []) {
    try {
      results.push(
        row.event_type === 'payment_confirmation'
          ? await retryPaymentConfirmationRow(client, row, deps)
          : await retryCashExpiredRow(client, row, now, deps),
      );
    } catch (retryError) {
      console.error('Notification retry failed', row.event_type, retryError);
      results.push({
        reservationId: row.reservation_id,
        eventType: row.event_type,
        sent: false,
        error: retryError instanceof Error ? retryError.message : 'Notification retry failed.',
      });
    }
  }

  return results;
}

async function retryPaymentConfirmationRow(
  client: SupabaseClient,
  row: RetryCandidateRow,
  deps: RetryDeps,
): Promise<NotificationRetryResult> {
  const outcome = await (deps.retryPaymentConfirmation || retryPaymentConfirmation)(
    client,
    row.reservation_id,
  );

  if (outcome.error === 'not_found' || outcome.error === 'not_paid') {
    return await drop(client, row, outcome.error);
  }

  return {
    reservationId: row.reservation_id,
    eventType: row.event_type,
    sent: outcome.sent,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

async function retryCashExpiredRow(
  client: SupabaseClient,
  row: RetryCandidateRow,
  now: Date,
  deps: RetryDeps,
): Promise<NotificationRetryResult> {
  const { data: owner, error } = await from<CashExpiredRow[]>(client, 'reservations')
    .select(CASH_EXPIRED_COLUMNS)
    .eq('id', row.reservation_id)
    .maybeSingle();

  if (error) throw new Error(error.message);

  // The settlement backstop can reinstate an expired cash booking that was in
  // fact paid; it must never receive a late "your booking was cancelled".
  if (
    !owner || owner.payment_status !== 'cancelled' || owner.cancellation_reason !== 'cash_expired'
  ) {
    return await drop(client, row, 'no_longer_expired');
  }

  let group: CashExpiredRow[] = [owner];
  if (owner.booking_group_id) {
    const { data: members, error: groupError } = await from<CashExpiredRow[]>(
      client,
      'reservations',
    )
      .select(CASH_EXPIRED_COLUMNS)
      .eq('booking_group_id', owner.booking_group_id)
      .eq('payment_status', 'cancelled')
      .eq('cancellation_reason', 'cash_expired');

    if (groupError) throw new Error(groupError.message);
    if (members && members.length) group = members;
  }

  const notification = (reservation: CashExpiredRow): NotificationReservation => {
    const withRoom = withRoomFields(reservation);
    return { ...withRoom, guest_language: reservation.guest_language || undefined };
  };

  const result = await dispatchScheduledNotificationOnce(
    client,
    owner.id,
    'cash_expired',
    composeExpiredCashCancellation(notification(owner), {
      groupReservations: group.map(notification),
    }),
    {},
    { now, ...(deps.dispatch ? { dispatch: deps.dispatch } : {}) },
  );

  return { reservationId: row.reservation_id, eventType: row.event_type, sent: result.sent };
}

// Retire a row whose message no longer applies, so it stops matching the sweep.
async function drop(client: SupabaseClient, row: RetryCandidateRow, reason: string) {
  await markNotificationEventFailed(
    client,
    row.reservation_id,
    row.event_type,
    new Error(`Retry dropped: ${reason}`),
    MAX_SCHEDULED_NOTIFICATION_ATTEMPTS,
  );
  return {
    reservationId: row.reservation_id,
    eventType: row.event_type,
    sent: false,
    dropped: reason,
  };
}
