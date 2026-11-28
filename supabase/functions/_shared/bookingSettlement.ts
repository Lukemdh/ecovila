// Shared booking-settlement core used by both online payment rails (card
// Checkout callback and MIA QR confirmation). Once a rail has independently
// established that a booking group is paid, this module performs the identical,
// idempotent follow-up: flip pending reservations to paid, reinstate holds the
// expiry cron released while the guest was mid-payment, then send the
// confirmation notification and fire purchase tracking exactly once.
import { getSiteUrl } from './env.ts';
import { buildManageTokenRow } from './reservationManage.ts';
import {
  aggregateRoomLabel,
  bookingConfirmationSms,
  buildConfirmationEmail,
  dispatchImmediateNotificationOnce,
  normalizeEmailLang,
  titleCaseName,
} from './notifications.ts';
import { dispatchPurchaseTrackingOnce } from './tracking.ts';
import type { SupabaseClient, SupabaseQueryResult } from './supabaseAdmin.ts';

type QueryBuilder<T = unknown> = PromiseLike<SupabaseQueryResult<T>> & {
  select(columns: string): QueryBuilder<T>;
  insert(payload: unknown): QueryBuilder<T>;
  update(payload: unknown): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  in(column: string, value: unknown[]): QueryBuilder<T>;
  is(column: string, value: unknown): QueryBuilder<T>;
  order(column: string, options?: Record<string, unknown>): QueryBuilder<T>;
  single(): Promise<SupabaseQueryResult<T>>;
  maybeSingle(): Promise<SupabaseQueryResult<T | null>>;
};

type ReservationRoomJoin = {
  number?: number | string | null;
  type?: string | null;
};

type RawPaymentReservationRow = {
  id: string;
  booking_group_id: string;
  room_id?: string | null;
  guest_first_name: string;
  guest_last_name: string;
  guest_phone: string;
  guest_email: string;
  guest_language?: string | null;
  check_in: string;
  check_out: string;
  total_price: number | string;
  payment_type: string;
  payment_status: string;
  rooms?: ReservationRoomJoin | ReservationRoomJoin[] | null;
  room_number?: number | string | null;
  room_type?: string | null;
  tracking_event_id?: string | null;
  tracking_fbp?: string | null;
  tracking_fbc?: string | null;
  tracking_user_agent?: string | null;
  tracking_source_url?: string | null;
};

export type PaymentReservationRow = Omit<RawPaymentReservationRow, 'rooms'> & {
  room_number?: number;
  room_type?: string | null;
};

type CancellationTokenRow = {
  reservation_id?: string;
  token?: string | null;
};

type ReservationIdRow = {
  id: string;
};

type PaymentConfirmationDispatchResult = {
  sent: boolean;
  skipped_duplicate?: boolean;
  abandoned?: boolean;
  error?: string;
};

export type PaymentConfirmationNotificationResult = PaymentConfirmationDispatchResult & {
  reservationId: string;
};

export type BookingSettlementResult = {
  matched: number;
  reinstated: number;
  requiresManualReview: boolean;
  notificationResults: PaymentConfirmationNotificationResult[];
  trackingResult: unknown;
};

const RESERVATION_COLUMNS =
  'id, booking_group_id, room_id, guest_first_name, guest_last_name, guest_phone, guest_email, guest_language, check_in, check_out, total_price, payment_type, payment_status, tracking_event_id, tracking_fbp, tracking_fbc, tracking_user_agent, tracking_source_url, rooms(number, type)';

// Cancellation reasons stamped by the expiry cron. Only these may be undone by
// a late paid result — guest- or staff-cancelled bookings stay cancelled.
const REINSTATABLE_CANCELLATION_REASONS = ['maib_session_expired', 'maib_payment_not_started'];

// A second captured payment for a booking group that already has a different
// paid/refunded payment is a suspected double charge: it must never settle
// silently. Both rails consult this before settling (ADR-089).
export async function findOtherPaidPayment(
  client: SupabaseClient,
  bookingGroupId: string,
  excludePayId: string,
): Promise<{ pay_id: string; status: string } | null> {
  const { data, error } = await table<Array<{ pay_id: string; status: string }>>(
    client,
    'maib_payments',
  )
    .select('pay_id, status')
    .eq('booking_group_id', bookingGroupId)
    .in('status', ['paid', 'refunded']);

  if (error) {
    throw new Error(error.message);
  }

  return (data || []).find((payment) => payment.pay_id !== excludePayId) || null;
}

// Flip manual_review exactly once; returns true only on the false→true
// transition so callers can gate their staff alert on it (a status poll or a
// provider retry would otherwise re-alert every few seconds).
export async function markPaymentManualReview(
  client: SupabaseClient,
  payId: string,
): Promise<boolean> {
  const { data, error } = await table<Array<{ pay_id: string }>>(client, 'maib_payments')
    .update({ manual_review: true, updated_at: new Date().toISOString() })
    .eq('pay_id', payId)
    .eq('manual_review', false)
    .select('pay_id');

  if (error) {
    throw new Error(error.message);
  }

  return Boolean(data && data.length);
}

// Stamped only AFTER settlement succeeds (ADR-089): a payment row that is
// terminal-paid but unprocessed means "money captured, booking not yet
// settled", and both the duplicate guards and the cron backstop key off it.
export async function markPaymentProcessed(client: SupabaseClient, payId: string, now: string) {
  const { error } = await table(client, 'maib_payments')
    .update({ processed_at: now, updated_at: now })
    .eq('pay_id', payId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function findOnlineReservationsForBookingGroup(
  client: SupabaseClient,
  bookingGroupId: string,
): Promise<PaymentReservationRow[]> {
  // Both rails create reservations with payment_type 'card' (the rail itself is
  // tracked only on maib_payments), so this lookup serves card and MIA alike.
  const { data, error } = await table<RawPaymentReservationRow[]>(client, 'reservations')
    .select(RESERVATION_COLUMNS)
    .eq('booking_group_id', bookingGroupId)
    .eq('payment_type', 'card')
    .in('payment_status', ['pending', 'paid'])
    .is('cancelled_at', null);

  if (error) {
    throw new Error(error.message);
  }

  return (data || []).map(withRoomFields);
}

/**
 * Flip a paid booking group's reservations to settled, reinstate any holds the
 * expiry cron released while the guest was paying, then notify + track once.
 * The caller is responsible for proving the booking is actually paid first.
 */
export async function settleBookingGroupAsPaid(
  client: SupabaseClient,
  input: {
    bookingGroupId: string;
    reservations: PaymentReservationRow[];
    now: string;
    source: string;
  },
): Promise<BookingSettlementResult> {
  const { bookingGroupId, reservations, now, source } = input;

  const settledIds = new Set(
    reservations
      .filter((reservation) => reservation.payment_status === 'paid')
      .map((reservation) => reservation.id),
  );
  const pendingIds = reservations
    .filter((reservation) => reservation.payment_status === 'pending')
    .map((reservation) => reservation.id);

  if (pendingIds.length) {
    const { data: updatedRows, error } = await table<ReservationIdRow[]>(client, 'reservations')
      .update({
        payment_status: 'paid',
        cash_expires_at: null,
        payment_in_progress: false,
        payment_session_expires_at: null,
        paid_at: now,
      })
      .in('id', pendingIds)
      .eq('payment_status', 'pending')
      .is('cancelled_at', null)
      .select('id');

    if (error) {
      throw new Error(error.message);
    }

    for (const row of updatedRows || []) {
      settledIds.add(row.id);
    }
  }

  // The expiry cron may have released the hold while the guest was still paying.
  // The money is captured, so the booking is reinstated when the room is still
  // free; otherwise it stays cancelled and the failure is logged for a manual
  // refund.
  const reinstated = await reinstateExpiredOnlineReservations(client, bookingGroupId, now);
  const paidReservations = [
    ...reservations.filter((reservation) => settledIds.has(reservation.id)),
    ...reinstated,
  ];

  if (!paidReservations.length) {
    return {
      matched: 0,
      reinstated: reinstated.length,
      requiresManualReview: true,
      notificationResults: [],
      trackingResult: null,
    };
  }

  const [notificationResults, trackingResult] = await Promise.all([
    notifyPaidReservations(client, paidReservations, source),
    dispatchPurchaseTrackingOnce(client, paidReservations, { source }),
  ]);

  return {
    matched: paidReservations.length,
    reinstated: reinstated.length,
    requiresManualReview: false,
    notificationResults,
    trackingResult,
  };
}

async function reinstateExpiredOnlineReservations(
  client: SupabaseClient,
  bookingGroupId: string,
  now: string,
): Promise<PaymentReservationRow[]> {
  const { data, error } = await table<RawPaymentReservationRow[]>(client, 'reservations')
    .select(RESERVATION_COLUMNS)
    .eq('booking_group_id', bookingGroupId)
    .eq('payment_type', 'card')
    .eq('payment_status', 'cancelled')
    .in('cancellation_reason', REINSTATABLE_CANCELLATION_REASONS);

  if (error) {
    throw new Error(error.message);
  }

  const cancelled = data || [];
  if (!cancelled.length) {
    return [];
  }

  const ids = cancelled.map((reservation) => reservation.id);
  const { data: reinstatedRows, error: updateError } = await table<ReservationIdRow[]>(
    client,
    'reservations',
  )
    .update({
      payment_status: 'paid',
      cancelled_at: null,
      cancellation_reason: null,
      cash_expires_at: null,
      payment_in_progress: false,
      payment_session_expires_at: null,
      paid_at: now,
    })
    .in('id', ids)
    .eq('payment_status', 'cancelled')
    .in('cancellation_reason', REINSTATABLE_CANCELLATION_REASONS)
    .select('id');

  if (updateError) {
    // Most likely the room was rebooked after the hold expired, so the overlap
    // exclusion constraint rejected the reinstate. The guest's charge has no
    // booking behind it and must be refunded by hand.
    console.error(
      'Paid result could not reinstate expired reservations — manual refund required',
      { bookingGroupId, reservationIds: ids, message: updateError.message },
    );
    return [];
  }

  const reinstatedIds = new Set((reinstatedRows || []).map((row) => row.id));
  return cancelled
    .filter((reservation) => reinstatedIds.has(reservation.id))
    .map((reservation) => withRoomFields({ ...reservation, payment_status: 'paid' }));
}

export async function notifyPaidReservations(
  client: SupabaseClient,
  reservations: PaymentReservationRow[],
  source: string,
) {
  const results: PaymentConfirmationNotificationResult[] = [];
  const siteUrl = getSiteUrl();

  // Exactly one confirmation per booking group, claimed on a booking-group-stable
  // owner (the lowest reservation id in the *whole* group, re-read below) rather
  // than on this call's settled subset. Both online rails can settle the same
  // booking concurrently — the MIA push callback and the browser status poll, or
  // two polls landing inside the MAIB-lookup window — and each call's
  // paidReservations can be a different subset of the group. Keying the dedup on
  // the subset let two settlements each "own" a different villa, so both inserted
  // a distinct notification_events row and both texted the guest. Keying it on
  // the group owner makes the unique (reservation_id, event_type) index admit
  // exactly one confirmation; the losing settlement collides and skips. ADR-058.
  const groups = new Map<string, PaymentReservationRow[]>();
  for (const reservation of reservations) {
    const key = reservation.booking_group_id || reservation.id;
    const members = groups.get(key);
    if (members) {
      members.push(reservation);
    } else {
      groups.set(key, [reservation]);
    }
  }

  for (const [bookingGroupId, settled] of groups) {
    try {
      const { ownerId, dispatch } = await notifyBookingGroupConfirmationOnce(
        client,
        bookingGroupId,
        settled,
        siteUrl,
        source,
      );
      results.push({ reservationId: ownerId, ...dispatch });
    } catch (error) {
      console.error('Payment confirmation notification failed', error);
      results.push({
        reservationId: settled[0]?.id ?? bookingGroupId,
        sent: false,
        error: error instanceof Error ? error.message : 'Notification failed.',
      });
    }
  }

  return results;
}

async function notifyBookingGroupConfirmationOnce(
  client: SupabaseClient,
  bookingGroupId: string,
  settled: PaymentReservationRow[],
  siteUrl: string,
  source: string,
): Promise<{ ownerId: string; dispatch: PaymentConfirmationDispatchResult }> {
  // Authoritative group membership (every status) so the owner id is identical
  // across concurrent settlements regardless of which villas each one settled.
  const group = await loadBookingGroupReservations(client, bookingGroupId);
  const owner = group[0] ?? settled[0];
  const ownerId = owner.id;

  // The email lists every confirmed villa of the group; fall back to this call's
  // settled rows only if the re-read came back empty.
  const paid = group.filter((reservation) => reservation.payment_status === 'paid');
  const groupForEmail = paid.length ? paid : settled;

  const token = await ensureCancellationToken(client, ownerId);

  const dispatch = await dispatchPaymentConfirmationOnce(
    client,
    owner,
    groupForEmail,
    token,
    siteUrl,
    source,
  );

  return { ownerId, dispatch };
}

async function loadBookingGroupReservations(
  client: SupabaseClient,
  bookingGroupId: string,
): Promise<PaymentReservationRow[]> {
  // Every reservation in the group, lowest id first. Cancelled rows are kept on
  // purpose: rows are never deleted, so MIN(id) over the full group is invariant
  // even while holds churn, which is exactly what makes the owner stable.
  const { data, error } = await table<RawPaymentReservationRow[]>(client, 'reservations')
    .select(RESERVATION_COLUMNS)
    .eq('booking_group_id', bookingGroupId)
    .order('id', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data || []).map(withRoomFields);
}

async function ensureCancellationToken(client: SupabaseClient, reservationId: string) {
  const existing = await findCancellationToken(client, reservationId);
  if (existing) return existing;

  const { data, error } = await table<CancellationTokenRow>(client, 'cancellation_tokens')
    .insert([{ reservation_id: reservationId, token: createSecureToken() }])
    .select('reservation_id, token')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return data?.token || '';
}

// Claimed through the shared notification_events machinery (ADR-058 dedup on
// the stable group owner). A failed SMS is recorded as 'failed' with its attempt
// count, so a later settlement or the retry sweep in expire-cash-reservations
// sends it again — before, the first failure was final: every re-run collided on
// the unique (reservation_id, event_type) row and skipped. A crash between claim
// and send leaves a 'reserved' row that turns retryable after 3 minutes.
async function dispatchPaymentConfirmationOnce(
  client: SupabaseClient,
  owner: PaymentReservationRow,
  groupReservations: PaymentReservationRow[],
  cancellationToken: string,
  siteUrl: string,
  source: string,
): Promise<PaymentConfirmationDispatchResult> {
  const outcome = await dispatchImmediateNotificationOnce(
    client,
    owner.id,
    'payment_confirmation',
    async () => {
      // Minted only once the claim is won, so duplicate settlements mint nothing.
      const manageToken = await createManageTokenForNotification(client, owner.guest_phone);
      const message = composePaymentConfirmation(
        owner,
        groupReservations,
        cancellationToken,
        siteUrl,
        manageToken,
      );
      return {
        sms: { to: owner.guest_phone, message: message.sms },
        email: {
          to: owner.guest_email,
          subject: message.subject,
          html: message.html,
          text: message.text,
        },
      };
    },
    { source, booking_group_id: owner.booking_group_id },
  );

  return {
    sent: outcome.sent,
    // A concurrent settlement holding the claim already owns this message.
    skipped_duplicate: outcome.skipped_duplicate || Boolean(outcome.retry_pending),
    ...(outcome.abandoned ? { abandoned: true } : {}),
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/**
 * Retry sweep entry point: resend a payment confirmation whose earlier attempt
 * failed, recorded against `reservationId`. That id is kept as the dedup owner
 * (it is the group owner the original send claimed, on either the card or the
 * cash path), and the message lists the group's currently paid villas.
 */
export async function retryPaymentConfirmation(
  client: SupabaseClient,
  reservationId: string,
  source = 'notification_retry',
): Promise<PaymentConfirmationNotificationResult> {
  const { data, error } = await table<RawPaymentReservationRow>(client, 'reservations')
    .select(RESERVATION_COLUMNS)
    .eq('id', reservationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return { reservationId, sent: false, skipped_duplicate: false, error: 'not_found' };

  const owner = withRoomFields(data);
  const group = owner.booking_group_id
    ? await loadBookingGroupReservations(client, owner.booking_group_id)
    : [owner];
  const paid = group.filter((row) => row.payment_status === 'paid');

  // Nothing paid any more (cancelled/refunded since): there is nothing to confirm.
  if (!paid.length) {
    return { reservationId, sent: false, skipped_duplicate: false, error: 'not_paid' };
  }

  const token = await ensureCancellationToken(client, owner.id);
  const dispatch = await dispatchPaymentConfirmationOnce(
    client,
    owner,
    paid,
    token,
    getSiteUrl(),
    source,
  );
  return { reservationId, ...dispatch };
}

async function createManageTokenForNotification(client: SupabaseClient, phone: string) {
  const manageToken = await buildManageTokenRow(phone);
  const { error } = await table(client, 'reservation_manage_tokens')
    .insert(manageToken.row);

  if (error) {
    throw new Error(error.message || 'Could not create reservation manage token.');
  }

  return manageToken.token;
}

async function findCancellationToken(client: SupabaseClient, reservationId: string) {
  const { data, error } = await table<CancellationTokenRow>(client, 'cancellation_tokens')
    .select('token')
    .eq('reservation_id', reservationId)
    .eq('used', false)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data?.token || '';
}

function withRoomFields(reservation: RawPaymentReservationRow): PaymentReservationRow {
  const room = Array.isArray(reservation.rooms) ? reservation.rooms[0] : reservation.rooms;

  return {
    ...reservation,
    room_number: Number(room?.number || reservation.room_number || 0) || undefined,
    room_type: room?.type || reservation.room_type,
  };
}

function table<T = unknown>(client: SupabaseClient, name: string) {
  return client.from(name) as QueryBuilder<T>;
}

function createSecureToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function composePaymentConfirmation(
  reservation: PaymentReservationRow,
  groupReservations: PaymentReservationRow[],
  _cancellationToken: string,
  siteUrl: string,
  manageToken: string,
) {
  const lang = normalizeEmailLang(reservation.guest_language);
  // The owner reservation's email represents the whole booking group: every
  // villa is listed and the per-villa prices are summed back to the full total.
  const group = groupReservations.length ? groupReservations : [reservation];
  const roomCopy = aggregateRoomLabel(group, lang);
  const totalPrice = group.reduce((sum, row) => sum + Number(row.total_price || 0), 0);
  const confirmationLink = confirmationUrl(siteUrl, reservation.id, manageToken);
  // Route to the OTP self-management lookup (rezervari.html) so cancellation runs
  // through reservation-cancel and refunds; anulare.html redirects here too. The
  // legacy token link cancelled a paid booking without refunding (ADR-088 gap).
  const cancelLink = `${siteUrl}/rezervari.html#reservation-lookup-title`;
  const firstName = titleCaseName(reservation.guest_first_name || '');
  const fullName = titleCaseName(
    `${reservation.guest_first_name || ''} ${reservation.guest_last_name || ''}`,
  );
  const sms = bookingConfirmationSms({
    language: lang,
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
  });

  const email = buildConfirmationEmail({
    lang,
    firstName,
    fullName,
    roomCopy,
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    totalPrice,
    confirmationUrl: confirmationLink,
    cancellationUrl: cancelLink,
    siteUrl,
  });

  return {
    sms,
    subject: email.subject,
    text: email.text,
    html: email.html,
  };
}

function confirmationUrl(siteUrl: string, reservationId: string, manageToken: string) {
  const params = new URLSearchParams();
  params.set('id', reservationId);

  if (manageToken) {
    params.set('manage', manageToken);
  }

  return `${siteUrl}/confirmare.html?${params.toString()}`;
}

// Accommodation label + multi-villa aggregation now live in notifications.ts
// (`accommodationTypeLabel` / `aggregateRoomLabel`) so every email shares one
// localized, type-based source.
