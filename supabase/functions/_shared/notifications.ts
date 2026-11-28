import { sendEmail, sendSms } from './providers.ts';
import type { SupabaseClient, SupabaseQueryResult } from './supabaseAdmin.ts';

export type NotificationReservation = {
  id: string;
  room_number?: number;
  room_type?: string;
  check_in: string;
  check_out: string;
  total_price: number;
  payment_type: string;
  guest_email: string;
  guest_phone: string;
  guest_language?: string;
  guest_first_name: string;
  guest_last_name: string;
};

export type NotificationSms = {
  to: string;
  message: string;
};

export type NotificationEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

// `sms: null` marks an email-only notification. Guest SMS is sent once per
// booking group — one villa "owns" the notification and the rest of the group
// carries nothing — so multi-villa bookings no longer trigger one SMS + one
// email per villa. See mapNotificationOwners.
export type NotificationMessage = {
  sms: NotificationSms | null;
  email: NotificationEmail;
};

// Composers for single-reservation events whose SMS always goes out return this
// narrower shape so callers and tests can read `.sms` without a null check.
export type SmsNotificationMessage = NotificationMessage & { sms: NotificationSms };

export type NotificationGroupRow = { id: string; booking_group_id?: string | null };

/**
 * Guest notifications are sent once per booking group, not once per villa. Each
 * cron run / settlement processes a complete group together, so this returns a
 * map keyed by the group's "owner" reservation id (the lowest id in the group)
 * whose value is every reservation in that group. The owner sends one SMS plus
 * one email that aggregates the whole booking; the other reservations are
 * skipped entirely. The owner is deterministic, so the notification stays
 * exactly-once even if the batch is reprocessed.
 */
export function mapNotificationOwners<T extends NotificationGroupRow>(
  reservations: T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();

  for (const reservation of reservations) {
    const groupKey = reservation.booking_group_id || reservation.id;
    const members = groups.get(groupKey);

    if (members) {
      members.push(reservation);
    } else {
      groups.set(groupKey, [reservation]);
    }
  }

  const ownerToGroup = new Map<string, T[]>();

  for (const members of groups.values()) {
    const owner = members.reduce((lowest, row) => (row.id < lowest.id ? row : lowest), members[0]);
    ownerToGroup.set(owner.id, members);
  }

  return ownerToGroup;
}

/**
 * Booking-group key → the reservation id that owns the group's notification
 * dedup, resolved across EVERY row of the group, cancelled ones included.
 *
 * mapNotificationOwners picks the lowest id among the rows it is handed. When a
 * scheduler hands it a FILTERED subset ("paid and not cancelled"), cancelling
 * the lowest row hands ownership to the next one — and a notification already
 * sent under the old owner is sent a second time under the new one, because the
 * dedup key is (reservation_id, event_type). Partial cancellations (ADR-104)
 * create exactly that group shape: live rows alongside cancelled siblings.
 *
 * Rows are only ever soft-cancelled, never deleted, so the lowest id of the full
 * group is stable forever. Callers keep using mapNotificationOwners to decide
 * WHAT to send, and this to decide the id the send is recorded against — the
 * same split send-checkin-welcome's resolveGroupOwner already uses.
 */
export async function resolveStableGroupOwnerIds(
  client: SupabaseClient,
  rows: NotificationGroupRow[],
): Promise<Map<string, string>> {
  const owners = new Map<string, string>();
  const groupIds = [
    ...new Set(rows.map((row) => row.booking_group_id).filter((id): id is string => Boolean(id))),
  ];

  // Ungrouped rows own themselves.
  for (const row of rows) {
    if (!row.booking_group_id) {
      owners.set(row.id, row.id);
    }
  }

  if (!groupIds.length) {
    return owners;
  }

  const { data, error } = await (client.from('reservations') as unknown as {
    select(columns: string): {
      in(column: string, values: unknown[]): PromiseLike<
        SupabaseQueryResult<Array<{ id: string; booking_group_id: string | null }>>
      >;
    };
  })
    .select('id, booking_group_id')
    .in('booking_group_id', groupIds);

  if (error) throw new Error(error.message);

  for (const row of data || []) {
    const key = row.booking_group_id || row.id;
    const current = owners.get(key);
    if (!current || row.id < current) {
      owners.set(key, row.id);
    }
  }

  return owners;
}

/**
 * One accommodation line for a whole booking group, e.g. "Căsuța #3, Căsuța #5".
 * Falls back to the single brand label when no room numbers are known.
 */
export function aggregateRoomLabel(
  reservations: RoomTypeSource[],
  language: unknown = 'ro',
): string {
  const labels = reservations
    .map((reservation) => accommodationTypeLabel(reservation, language))
    .filter((label) => label !== 'EcoVila');

  if (!labels.length) {
    return 'EcoVila';
  }

  // Group identical type labels into a count ("2× Căsuță mică") so a multi-villa
  // booking still conveys how many units it covers now that the room number is no
  // longer shown. A Map keeps the first-seen type first.
  const counts = new Map<string, number>();
  for (const label of labels) {
    counts.set(label, (counts.get(label) || 0) + 1);
  }

  return [...counts.entries()]
    .map(([label, count]) => (count > 1 ? `${count}× ${label}` : label))
    .join(', ');
}

/** Full booking-group total — the per-villa prices summed back together. */
export function aggregateTotalPrice(reservations: NotificationReservation[]): number {
  return reservations.reduce((sum, reservation) => sum + Number(reservation.total_price || 0), 0);
}

export type NotificationDeliveryStatus = 'reserved' | 'sent' | 'failed' | 'abandoned';

type NotificationEventRow = {
  delivery_status: NotificationDeliveryStatus;
  attempt_count: number;
  attempted_at: string | null;
  provider_response?: Record<string, unknown> | null;
};

type NotificationEventPatch = Record<string, unknown>;

type NotificationEventFilter<T = unknown> = PromiseLike<SupabaseQueryResult<T>> & {
  eq(column: string, value: unknown): NotificationEventFilter<T>;
  is(column: string, value: unknown): NotificationEventFilter<T>;
  select(columns: string): NotificationEventFilter<T>;
  maybeSingle(): Promise<SupabaseQueryResult<T>>;
};

type NotificationEventsTable = {
  insert(payload: NotificationEventPatch): Promise<SupabaseQueryResult>;
  update(payload: NotificationEventPatch): NotificationEventFilter;
  select(columns: string): NotificationEventFilter<NotificationEventRow>;
};

type ScheduledNotificationOptions = {
  now?: Date;
  dispatch?: typeof dispatchNotification;
};

export const MAX_SCHEDULED_NOTIFICATION_ATTEMPTS = 3;
const RESERVED_RETRY_TIMEOUT_MS = 3 * 60 * 1000;
const SUPPORTED_LANGUAGES = new Set(['ro', 'ru', 'en']);

export function composeBookingConfirmation(
  reservation: NotificationReservation,
  options: {
    cancellationToken: string;
    siteUrl: string;
    manageToken?: string;
    groupReservations?: NotificationReservation[];
  },
): SmsNotificationMessage {
  const language = reservationLanguage(reservation) as EmailLang;
  // The owner reservation's email represents the whole booking group: every
  // villa is listed and the per-villa prices are summed back to the full total.
  const group = options.groupReservations?.length ? options.groupReservations : [reservation];
  const roomCopy = aggregateRoomLabel(group, language);
  // Route to the OTP self-management lookup (rezervari.html), whose cancel runs
  // through the reservation-cancel Edge Function and refunds properly. The legacy
  // anulare.html link cancelled a paid booking WITHOUT refunding (ADR-088 gap);
  // anulare.html now redirects here too, so already-sent emails are rescued.
  const cancellationLink = `${options.siteUrl}/rezervari.html#reservation-lookup-title`;
  const confirmationLink = confirmationUrl(options.siteUrl, reservation.id, options.manageToken);
  const firstName = titleCaseName(reservation.guest_first_name);
  const fullName = titleCaseName(
    `${reservation.guest_first_name} ${reservation.guest_last_name}`,
  );

  const email = buildConfirmationEmail({
    lang: language,
    firstName,
    fullName,
    roomCopy,
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    totalPrice: aggregateTotalPrice(group),
    confirmationUrl: confirmationLink,
    cancellationUrl: cancellationLink,
    siteUrl: options.siteUrl,
  });

  return {
    sms: {
      to: reservation.guest_phone,
      message: bookingConfirmationSms({
        language,
        checkIn: reservation.check_in,
        checkOut: reservation.check_out,
      }),
    },
    email: {
      to: reservation.guest_email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
  };
}

export function composeCashExpiryReminder(
  reservation: NotificationReservation,
  options: { siteUrl: string; manageToken?: string; groupReservations?: NotificationReservation[] },
): NotificationMessage {
  const confirmationLink = confirmationUrl(options.siteUrl, reservation.id, options.manageToken);
  const group = options.groupReservations?.length ? options.groupReservations : [reservation];

  return {
    // Email-only: the "expiră în 5 minute" SMS was dropped — guests already see
    // the deadline at booking time and group bookings made it spammy.
    sms: null,
    email: {
      to: reservation.guest_email,
      subject: 'Rezervarea EcoVila expiră în curând',
      text: `Rezervarea dvs. expiră în 5 minute. Deschideți confirmarea: ${confirmationLink}`,
      html: reservationEmailHtml({
        title: 'Rezervarea expiră în curând',
        greeting: `Bună, ${escapeHtml(reservation.guest_first_name)}.`,
        rows: [['Rezervare', aggregateRoomLabel(group)]],
        body: 'Rezervarea cash expiră în 5 minute dacă nu este achitată la oficiu.',
        ctaUrl: confirmationLink,
        ctaLabel: 'Deschide confirmarea',
      }),
    },
  };
}

function confirmationUrl(siteUrl: string, reservationId: string, manageToken?: string) {
  const params = new URLSearchParams();
  params.set('id', reservationId);

  if (manageToken) {
    params.set('manage', manageToken);
  }

  return `${siteUrl}/confirmare.html?${params.toString()}`;
}

export function composeExpiredCashCancellation(
  reservation: NotificationReservation,
  options: { groupReservations?: NotificationReservation[] } = {},
): NotificationMessage {
  const language = reservationLanguage(reservation);
  const group = options.groupReservations?.length ? options.groupReservations : [reservation];

  return {
    sms: {
      to: reservation.guest_phone,
      message: expiredCashCancellationSms(language),
    },
    email: {
      to: reservation.guest_email,
      subject: 'Rezervarea EcoVila a fost anulată',
      text: 'Rezervarea dvs. a fost anulată deoarece termenul de achitare a expirat.',
      html: reservationEmailHtml({
        title: 'Rezervarea a fost anulată',
        greeting: `Bună, ${escapeHtml(reservation.guest_first_name)}.`,
        rows: [['Rezervare', aggregateRoomLabel(group, language)]],
        body:
          'Termenul pentru achitarea cash a expirat. Puteți crea o rezervare nouă pe ecovila.md.',
      }),
    },
  };
}

export function composeCancellationConfirmation(
  reservation: NotificationReservation,
  options: { siteUrl?: string; hasManualDifferenceRefund?: boolean } = {},
): SmsNotificationMessage {
  const language = reservationLanguage(reservation) as EmailLang;
  const roomCopy = accommodationTypeLabel(reservation, language);
  const siteUrl = (options.siteUrl || 'https://ecovila.md').replace(/\/+$/, '');
  const firstName = titleCaseName(reservation.guest_first_name);
  const fullName = titleCaseName(
    `${reservation.guest_first_name} ${reservation.guest_last_name}`,
  );

  const email = buildCancellationEmail({
    lang: language,
    firstName,
    fullName,
    roomCopy,
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    siteUrl,
    hasManualDifferenceRefund: options.hasManualDifferenceRefund,
  });

  return {
    sms: {
      to: reservation.guest_phone,
      message: cancellationConfirmationSms({
        checkIn: reservation.check_in,
        checkOut: reservation.check_out,
        language,
        hasManualDifferenceRefund: options.hasManualDifferenceRefund,
      }),
    },
    email: {
      to: reservation.guest_email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
  };
}

export function composeArrivalReminder(
  reservation: NotificationReservation,
  options: { siteUrl?: string; groupReservations?: NotificationReservation[] } = {},
): SmsNotificationMessage {
  const language = reservationLanguage(reservation);
  const group = options.groupReservations?.length ? options.groupReservations : [reservation];
  const siteUrl = (options.siteUrl || 'https://ecovila.md').replace(/\/+$/, '');

  const email = buildArrivalReminderEmail({
    lang: language as EmailLang,
    firstName: titleCaseName(reservation.guest_first_name),
    roomCopy: aggregateRoomLabel(group, language),
    checkIn: reservation.check_in,
    siteUrl,
  });

  return {
    sms: {
      to: reservation.guest_phone,
      message: arrivalReminderSms(language),
    },
    email: {
      to: reservation.guest_email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
  };
}

/**
 * Post-stay review request, sent the evening after checkout to guests for whom
 * staff left no checkout note in situația zilnică. Email-only (sms: null): the
 * nudge is a soft touch, so we never spend an SMS credit or feel pushy the day
 * after a stay. One email per booking group, listing the accommodation + dates.
 */
export function composeReviewRequest(
  reservation: NotificationReservation,
  options: { siteUrl?: string; groupReservations?: NotificationReservation[] } = {},
): NotificationMessage {
  const language = reservationLanguage(reservation);
  const group = options.groupReservations?.length ? options.groupReservations : [reservation];
  const siteUrl = (options.siteUrl || 'https://ecovila.md').replace(/\/+$/, '');

  const email = buildReviewRequestEmail({
    lang: language as EmailLang,
    firstName: titleCaseName(reservation.guest_first_name),
    roomCopy: aggregateRoomLabel(group, language),
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    siteUrl,
  });

  return {
    sms: null,
    email: {
      to: reservation.guest_email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
  };
}

/**
 * Welcome SMS sent when staff mark a guest checked-in. SMS-only: the empty
 * email recipient makes sendEmail no-op (see providers.ts), so the dispatch +
 * dedup machinery is reused without sending an unwanted email.
 */
export function composeCheckinWelcome(
  reservation: NotificationReservation,
): SmsNotificationMessage {
  const language = reservationLanguage(reservation);

  return {
    sms: {
      to: reservation.guest_phone,
      message: checkinWelcomeSms(language),
    },
    email: {
      to: '',
      subject: '',
      html: '',
      text: '',
    },
  };
}

/**
 * Thrown by dispatchNotification when the SMS fails. `emailDelivered` records
 * that the email of the SAME attempt did go out, so a retry can resend only the
 * SMS instead of mailing the guest the same message again.
 */
export class NotificationDeliveryError extends Error {
  emailDelivered: boolean;
  providerResponse: Record<string, unknown>;

  constructor(message: string, emailDelivered: boolean, providerResponse: Record<string, unknown>) {
    super(message);
    this.name = 'NotificationDeliveryError';
    this.emailDelivered = emailDelivered;
    this.providerResponse = providerResponse;
  }
}

function emailWasDelivered(result: PromiseSettledResult<unknown>) {
  if (result.status !== 'fulfilled') return false;
  const value = result.value as { skipped?: unknown } | null;
  return !(value && typeof value === 'object' && value.skipped);
}

export async function dispatchNotification(message: NotificationMessage) {
  const [sms, email] = await Promise.allSettled([
    message.sms ? sendSms(message.sms) : Promise.resolve({ skipped: true }),
    sendEmail(message.email),
  ]);

  if (sms.status === 'rejected') {
    const emailDetail = email.status === 'rejected'
      ? `; email: ${providerErrorMessage(email.reason)}`
      : '';
    const emailDelivered = emailWasDelivered(email);
    throw new NotificationDeliveryError(
      `SMS provider failed: ${providerErrorMessage(sms.reason)}${emailDetail}`,
      emailDelivered,
      {
        sms: { error: providerErrorMessage(sms.reason) },
        email: email.status === 'fulfilled'
          ? email.value
          : { error: providerErrorMessage(email.reason) },
        email_delivered: emailDelivered,
      },
    );
  }

  // Email-only notification (sms === null): surface a failed email so the
  // scheduled-notification retry path still runs instead of recording success.
  if (!message.sms && email.status === 'rejected') {
    throw new Error(`Email provider failed: ${providerErrorMessage(email.reason)}`);
  }

  return {
    sms: sms.value,
    email: email.status === 'fulfilled'
      ? email.value
      : { error: providerErrorMessage(email.reason) },
  };
}

export async function reserveNotificationEvent(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
  now = new Date(),
) {
  const { error } = await notificationEvents(client)
    .insert({
      reservation_id: reservationId,
      event_type: eventType,
      delivery_status: 'reserved',
      attempt_count: 1,
      attempted_at: now.toISOString(),
      metadata,
    });

  if (!error) {
    return true;
  }

  if (error.code === '23505') {
    return false;
  }

  throw new Error(error.message || 'Could not reserve notification event.');
}

export async function markNotificationEventSent(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  providerResponse: Record<string, unknown> = {},
) {
  const completionTime = new Date().toISOString();
  const { error } = await notificationEvents(client)
    .update({
      delivery_status: 'sent',
      provider_response: providerResponse,
      completed_at: completionTime,
      sent_at: completionTime,
      last_error: null,
    })
    .eq('reservation_id', reservationId)
    .eq('event_type', eventType);

  if (error) {
    throw new Error(error.message || 'Could not mark notification as sent.');
  }
}

export async function markNotificationEventFailed(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  error: unknown,
  attemptCount = 1,
  now = new Date(),
  providerResponse?: Record<string, unknown>,
) {
  const { error: updateError } = await notificationEvents(client)
    .update({
      delivery_status: attemptCount >= MAX_SCHEDULED_NOTIFICATION_ATTEMPTS ? 'abandoned' : 'failed',
      last_error: error instanceof Error ? error.message : 'Notification failed.',
      completed_at: now.toISOString(),
      ...(providerResponse ? { provider_response: providerResponse } : {}),
    })
    .eq('reservation_id', reservationId)
    .eq('event_type', eventType);

  if (updateError) {
    throw new Error(updateError.message || 'Could not mark notification as failed.');
  }
}

export async function dispatchAndRecordNotification(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  message: NotificationMessage,
  metadata: Record<string, unknown> = {},
) {
  const result = await dispatchNotification(message);
  const recorded = await recordNotificationEvent(
    client,
    reservationId,
    eventType,
    metadata,
    result,
  );

  return { result, recorded };
}

export async function recordNotificationEvent(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
  providerResponse: unknown = {},
) {
  const completionTime = new Date().toISOString();
  const { error } = await notificationEvents(client)
    .insert({
      reservation_id: reservationId,
      event_type: eventType,
      delivery_status: 'sent',
      attempted_at: completionTime,
      completed_at: completionTime,
      sent_at: completionTime,
      metadata,
      provider_response: providerResponse,
    });

  if (!error) {
    return true;
  }

  if (error.code === '23505') {
    return false;
  }

  throw new Error(error.message || 'Could not record notification event.');
}

function providerErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error || 'Provider request failed.');
}

export async function dispatchScheduledNotificationOnce(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  // A factory is built only once the claim is won, so a caller whose message
  // needs side effects (minting a manage token) does none on a duplicate.
  message: NotificationMessage | (() => NotificationMessage | Promise<NotificationMessage>),
  metadata: Record<string, unknown> = {},
  options: ScheduledNotificationOptions = {},
) {
  const now = options.now || new Date();
  const claim = await claimScheduledNotificationAttempt(
    client,
    reservationId,
    eventType,
    metadata,
    now,
  );

  if (claim.outcome === 'sent') {
    return { sent: false, skipped_duplicate: true };
  }

  if (claim.outcome === 'abandoned') {
    return { sent: false, skipped_duplicate: false, abandoned: true };
  }

  if (claim.outcome === 'retry_pending') {
    return { sent: false, skipped_duplicate: false, retry_pending: true };
  }

  let result: Awaited<ReturnType<typeof dispatchNotification>>;

  try {
    const built = typeof message === 'function' ? await message() : message;
    // An earlier attempt already delivered the email and only the SMS failed:
    // resend the SMS alone. An empty recipient makes sendEmail a no-op.
    const outgoing = claim.emailDelivered && built.sms
      ? { ...built, email: { ...built.email, to: '' } }
      : built;
    result = await (options.dispatch || dispatchNotification)(outgoing);
    if (outgoing !== built) {
      result = { ...result, email: { skipped: true, reason: 'delivered on an earlier attempt' } };
    }
  } catch (error) {
    const providerResponse = error instanceof NotificationDeliveryError
      ? {
        ...error.providerResponse,
        email_delivered: claim.emailDelivered || error.emailDelivered,
      }
      : claim.emailDelivered
      ? { email_delivered: true }
      : undefined;
    await markNotificationEventFailed(
      client,
      reservationId,
      eventType,
      error,
      claim.attemptCount,
      new Date(),
      providerResponse,
    );
    throw error;
  }

  await markNotificationEventSent(client, reservationId, eventType, result);
  return { sent: true, skipped_duplicate: false, result };
}

export type ImmediateNotificationOutcome = {
  sent: boolean;
  skipped_duplicate: boolean;
  retry_pending?: boolean;
  abandoned?: boolean;
  // True when the SMS failed but the email of the same attempt went out.
  emailDelivered?: boolean;
  result?: Awaited<ReturnType<typeof dispatchNotification>>;
  error?: string;
};

/**
 * The staff/guest-triggered counterpart of dispatchScheduledNotificationOnce:
 * same claim, dedup and failure recording, but a provider failure is returned
 * instead of thrown, because the action that triggered the message (a
 * cancellation) has already committed. A failed SMS is recorded as 'failed' —
 * never 'sent' — so the row tells the truth and a later call may retry it.
 */
export async function dispatchImmediateNotificationOnce(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  message: NotificationMessage | (() => NotificationMessage | Promise<NotificationMessage>),
  metadata: Record<string, unknown> = {},
  options: ScheduledNotificationOptions = {},
): Promise<ImmediateNotificationOutcome> {
  try {
    const outcome = await dispatchScheduledNotificationOnce(
      client,
      reservationId,
      eventType,
      message,
      metadata,
      options,
    );
    return { ...outcome, skipped_duplicate: Boolean(outcome.skipped_duplicate) };
  } catch (error) {
    return {
      sent: false,
      skipped_duplicate: false,
      emailDelivered: error instanceof NotificationDeliveryError ? error.emailDelivered : false,
      error: providerErrorMessage(error),
    };
  }
}

async function claimScheduledNotificationAttempt(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  metadata: Record<string, unknown>,
  now: Date,
) {
  const existing = await readNotificationEvent(client, reservationId, eventType);

  if (!existing) {
    const reserved = await reserveNotificationEvent(
      client,
      reservationId,
      eventType,
      metadata,
      now,
    );

    if (reserved) {
      return { outcome: 'claimed' as const, attemptCount: 1, emailDelivered: false };
    }

    const concurrentlyClaimed = await readNotificationEvent(client, reservationId, eventType);

    if (!concurrentlyClaimed) {
      throw new Error('Notification event claim was not persisted.');
    }

    return claimExistingScheduledNotificationAttempt(
      client,
      reservationId,
      eventType,
      concurrentlyClaimed,
      now,
    );
  }

  return claimExistingScheduledNotificationAttempt(
    client,
    reservationId,
    eventType,
    existing,
    now,
  );
}

async function claimExistingScheduledNotificationAttempt(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  existing: NotificationEventRow,
  now: Date,
) {
  if (existing.delivery_status === 'sent') {
    return { outcome: 'sent' as const };
  }

  if (existing.delivery_status === 'abandoned') {
    return { outcome: 'abandoned' as const };
  }

  const attemptCount = Number(existing.attempt_count || 1);

  if (
    existing.delivery_status === 'reserved' &&
    !isStaleReservation(existing.attempted_at, now)
  ) {
    return { outcome: 'retry_pending' as const };
  }

  if (attemptCount >= MAX_SCHEDULED_NOTIFICATION_ATTEMPTS) {
    const abandoned = await updateScheduledNotificationIfUnchanged(
      client,
      reservationId,
      eventType,
      existing,
      {
        delivery_status: 'abandoned',
        completed_at: now.toISOString(),
      },
    );

    return abandoned ? { outcome: 'abandoned' as const } : { outcome: 'retry_pending' as const };
  }

  const nextAttemptCount = attemptCount + 1;
  const claimed = await updateScheduledNotificationIfUnchanged(
    client,
    reservationId,
    eventType,
    existing,
    {
      delivery_status: 'reserved',
      attempt_count: nextAttemptCount,
      attempted_at: now.toISOString(),
      completed_at: null,
      last_error: null,
    },
  );

  return claimed
    ? {
      outcome: 'claimed' as const,
      attemptCount: nextAttemptCount,
      emailDelivered: existing.provider_response?.email_delivered === true,
    }
    : { outcome: 'retry_pending' as const };
}

async function readNotificationEvent(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
): Promise<NotificationEventRow | null> {
  const { data, error } = await notificationEvents(client)
    .select('delivery_status, attempt_count, attempted_at, provider_response')
    .eq('reservation_id', reservationId)
    .eq('event_type', eventType)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Could not read notification event.');
  }

  return data || null;
}

async function updateScheduledNotificationIfUnchanged(
  client: SupabaseClient,
  reservationId: string,
  eventType: string,
  existing: NotificationEventRow,
  patch: Record<string, unknown>,
) {
  let query = notificationEvents(client)
    .update(patch)
    .eq('reservation_id', reservationId)
    .eq('event_type', eventType)
    .eq('delivery_status', existing.delivery_status)
    .eq('attempt_count', existing.attempt_count);

  query = existing.attempted_at === null
    ? query.is('attempted_at', null)
    : query.eq('attempted_at', existing.attempted_at);

  const { data, error } = await query
    .select('attempt_count')
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Could not claim notification retry attempt.');
  }

  return Boolean(data);
}

function notificationEvents(client: SupabaseClient) {
  return client.from('notification_events') as NotificationEventsTable;
}

function isStaleReservation(attemptedAt: string | null, now: Date) {
  if (!attemptedAt) {
    return true;
  }

  return now.getTime() - new Date(attemptedAt).getTime() >= RESERVED_RETRY_TIMEOUT_MS;
}

function reservationLanguage(reservation: NotificationReservation) {
  const language = String(reservation.guest_language || '').trim().toLowerCase();
  return SUPPORTED_LANGUAGES.has(language) ? language : 'ro';
}

export function bookingConfirmationSms(input: {
  language: string;
  checkIn: string;
  checkOut: string;
}) {
  const date = formatSmsDate(input.checkIn, input.language);
  const checkOutDate = formatSmsDate(input.checkOut, input.language);

  if (input.language === 'ru') {
    return `Ваша бронь подтверждена: ${date} (13.00) - ${checkOutDate} (10.00) Доступ на территорию: после 13.00. Ждём вас!`;
  }

  if (input.language === 'en') {
    return `Your reservation is confirmed: ${date} (13.00) - ${checkOutDate} (10.00) Access to the property: after 13.00. See you soon!`;
  }

  return `Rezervarea dvs este confirmata: ${date} (13.00) - ${checkOutDate} (10.00) Acces pe teritoriu: dupa 13.00. Va asteptam!`;
}

function formatSmsDate(value: string, language: string, short = false) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return value;
  }

  const [, year, monthText, dayText] = match;
  const month = Number(monthText);
  const day = Number(dayText);
  const monthName = smsMonthName(month, language, short);

  if (!monthName || day < 1 || day > 31) {
    return value;
  }

  return `${day} ${monthName} ${year}`;
}

function smsMonthName(month: number, language: string, short = false) {
  const shortMonths: Record<string, string[]> = {
    ru: [
      'янв',
      'фев',
      'мар',
      'апр',
      'мая',
      'июн',
      'июл',
      'авг',
      'сен',
      'окт',
      'ноя',
      'дек',
    ],
  };
  const months: Record<string, string[]> = {
    ro: [
      'Ianuarie',
      'Februarie',
      'Martie',
      'Aprilie',
      'Mai',
      'Iunie',
      'Iulie',
      'August',
      'Septembrie',
      'Octombrie',
      'Noiembrie',
      'Decembrie',
    ],
    ru: [
      'января',
      'февраля',
      'марта',
      'апреля',
      'мая',
      'июня',
      'июля',
      'августа',
      'сентября',
      'октября',
      'ноября',
      'декабря',
    ],
    en: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
  };

  if (short) {
    return shortMonths[language]?.[month - 1] || months[language]?.[month - 1] ||
      months.ro[month - 1] || '';
  }

  return months[language]?.[month - 1] || months.ro[month - 1] || '';
}

function expiredCashCancellationSms(language: string) {
  if (language === 'ru') {
    return [
      'Ваше бронирование отменено, так как срок оплаты истек.',
      'Вы можете забронировать снова на ecovila.md',
    ].join('\n');
  }

  if (language === 'en') {
    return [
      'Your reservation was cancelled because the payment deadline expired.',
      'You can book again at ecovila.md',
    ].join('\n');
  }

  return [
    'Rezervarea dvs. a fost anulata deoarece termenul de achitare a expirat.',
    'Puteti rezerva din nou pe ecovila.md',
  ].join('\n');
}

export function cancellationConfirmationSms(input: {
  checkIn: string;
  checkOut: string;
  // Set only for money that is confirmed or durably queued for retry. The state
  // is explicit because a cooldown/failed attempt must never borrow completed
  // wording merely because its persisted quote belongs in the guest notice.
  refundAmount?: number | null;
  withheldCommission?: number | null;
  refundStatus?: 'completed' | 'scheduled' | 'processing';
  refundEta?: string | null;
  language: string;
  hasManualDifferenceRefund?: boolean;
}) {
  const language = SUPPORTED_LANGUAGES.has(input.language) ? input.language : 'ro';
  const checkIn = formatSmsDate(input.checkIn, language);
  const checkOut = formatSmsDate(input.checkOut, language);
  const refund = Number(input.refundAmount || 0);
  const withheld = Math.max(0, Number(input.withheldCommission || 0));
  const amount = formatSmsMoney(refund);
  const fee = formatSmsMoney(withheld);
  const status = input.refundStatus || 'completed';
  const eta = input.refundEta ? formatSmsRefundEta(input.refundEta) : '';

  if (language === 'ru') {
    const tail = refund > 0
      ? status === 'scheduled'
        ? ` Возврат запланирован: ${amount} MDL (комиссия ${fee} MDL), отправка ${eta || 'позже'}.`
        : status === 'processing'
        ? ` Возврат в процессе: ${amount} MDL (комиссия ${fee} MDL).`
        : ` Возвращено: ${amount} MDL (комиссия ${fee} MDL).`
      : ' Надеемся снова увидеть вас!';
    const diffNote = input.hasManualDifferenceRefund
      ? ' Отдельно оплаченная разница за проживание возвращается отдельно, мы свяжемся с вами.'
      : '';
    return `Ваша бронь отменена: ${checkIn} - ${checkOut}.${tail}${diffNote}`;
  }

  if (language === 'en') {
    const tail = refund > 0
      ? status === 'scheduled'
        ? ` Scheduled refund: ${amount} MDL (fee ${fee} MDL), sent ${eta || 'later'}.`
        : status === 'processing'
        ? ` Refund in progress: ${amount} MDL (fee ${fee} MDL).`
        : ` Refunded: ${amount} MDL (fee ${fee} MDL).`
      : ' We hope to see you again soon!';
    const diffNote = input.hasManualDifferenceRefund
      ? ' The separately paid accommodation difference is returned separately and we will contact you.'
      : '';
    return `Your reservation is cancelled: ${checkIn} - ${checkOut}.${tail}${diffNote}`;
  }

  const tail = refund > 0
    ? status === 'scheduled'
      ? ` Restituire programata: ${amount} MDL (comision ${fee} MDL), la ${
        eta || 'termenul comunicat'
      }.`
      : status === 'processing'
      ? ` Restituire in curs: ${amount} MDL (comision ${fee} MDL).`
      : ` Restituit: ${amount} MDL (comision ${fee} MDL).`
    : ' Speram sa ne mai vedem in curand!';
  const diffNote = input.hasManualDifferenceRefund
    ? ' Diferenta de cazare achitata separat se restituie separat si va vom contacta.'
    : '';
  return `Rezervarea dvs este anulata: ${checkIn} - ${checkOut}.${tail}${diffNote}`;
}

function formatSmsRefundEta(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/Chisinau',
  }).formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value || '';
  return `${part('day')}.${part('month')} ${part('hour')}:${part('minute')}`;
}

// Partial cancellation SMS (ADR-104). The plain cancellation SMS would read
// "your reservation is cancelled" for a booking that is still on — so this one
// says how many units were dropped, that the stay stands, and the refunded sum.
// RO/EN stay GSM-7 (no diacritics, one segment); RU is UCS-2, where a segment
// holds only 70 characters (67 once split), so it stays within two segments
// (<=134). Lengths are asserted in tests/partialCancellation.test.ts.
export function partialCancellationSms(input: {
  cancelledCount: number;
  totalCount: number;
  checkIn: string;
  checkOut: string;
  refundAmount?: number | null;
  withheldCommission?: number | null;
  language: string;
}) {
  const language = SUPPORTED_LANGUAGES.has(input.language) ? input.language : 'ro';
  const checkIn = formatSmsDate(input.checkIn, language);
  const checkOut = formatSmsDate(input.checkOut, language);
  const cancelled = Math.max(1, Math.trunc(Number(input.cancelledCount) || 1));
  const total = Math.max(cancelled, Math.trunc(Number(input.totalCount) || cancelled));
  const refund = Number(input.refundAmount || 0);
  const withheld = Math.max(0, Number(input.withheldCommission || 0));
  const amount = formatSmsMoney(refund);
  const fee = formatSmsMoney(withheld);

  if (language === 'ru') {
    const tail = refund > 0 ? ` Возврат: ${amount} MDL, комиссия ${fee} MDL.` : '';
    return `Отменено ${cancelled} из ${total} размещений. Бронь остаётся: ${checkIn} - ${checkOut}.${tail}`;
  }

  if (language === 'en') {
    const tail = refund > 0 ? ` Refund: ${amount} MDL, fee ${fee} MDL.` : '';
    return `We cancelled ${cancelled} of ${total} units. Your booking stands: ${checkIn} - ${checkOut}.${tail}`;
  }

  const tail = refund > 0 ? ` Restituire: ${amount} MDL, comision ${fee} MDL.` : '';
  return `Am anulat ${cancelled} din ${total} cazari. Rezervarea ramane valabila: ${checkIn} - ${checkOut}.${tail}`;
}

export function bookingChangeSms(input: {
  language: string;
  newAdults: number;
  newKids: number;
  difference: number;
}) {
  const language = SUPPORTED_LANGUAGES.has(input.language) ? input.language : 'ro';
  const amount = formatSmsMoney(input.difference);
  const free = !(Number(input.difference) > 0);
  const adults = Math.max(0, Math.trunc(input.newAdults));
  const kids = Math.max(0, Math.trunc(input.newKids));

  if (language === 'ru') {
    const guests = `${adults} взрослых${kids ? ` и ${kids} детей` : ''}`;
    const tail = free ? '' : ` Разница ${amount} MDL оплачена.`;
    return `Ваша бронь обновлена. Теперь включает ${guests}.${tail}`;
  }

  if (language === 'en') {
    const guests = `${adults} adults${kids ? ` and ${kids} children` : ''}`;
    const tail = free ? '' : ` The ${amount} MDL difference has been paid.`;
    return `Your reservation was updated. It now includes ${guests}.${tail}`;
  }

  const guests = `${adults} adulti${kids ? ` si ${kids} copii` : ''}`;
  const tail = free ? '' : ` Diferenta de ${amount} MDL a fost achitata.`;
  return `Rezervarea ta a fost actualizata. Acum include ${guests}.${tail}`;
}

// Staff reschedule SMS: sent when Diana moves a paid/pending booking to new
// dates from the CRM. Mirrors bookingConfirmationSms's "date (13.00) - date
// (10.00)" shape so the guest reads a familiar line. Kept within one segment for
// RO/EN (<=160 GSM-7) and two for RU (<=134 UCS-2); the lengths are asserted in
// tests/reservationReschedule.test.ts so an edit that overflows fails CI.
export function reservationRescheduleSms(input: {
  language: string;
  checkIn: string;
  checkOut: string;
}) {
  const language = SUPPORTED_LANGUAGES.has(input.language) ? input.language : 'ro';
  const checkIn = formatSmsDate(input.checkIn, language);
  const checkOut = formatSmsDate(input.checkOut, language);

  if (language === 'ru') {
    return `Ваша бронь перенесена: ${checkIn} (13.00) - ${checkOut} (10.00). Ждём вас в EcoVila!`;
  }

  if (language === 'en') {
    return `Your reservation was moved: ${checkIn} (13.00) - ${checkOut} (10.00). See you at EcoVila!`;
  }

  return `Rezervarea dvs a fost mutata: ${checkIn} (13.00) - ${checkOut} (10.00). Va asteptam la EcoVila!`;
}

// Staff accommodation-move SMS. The target type comes from the locked rooms
// row, and its localized label stays consistent with the rest of guest copy.
// RO is stripped to GSM-7; all three variants fit one SMS segment.
export function reservationAccommodationMoveSms(input: {
  language: string;
  roomType: string;
}) {
  const language = normalizeEmailLang(input.language);
  const roomCopy = accommodationTypeLabel({ room_type: input.roomType }, language);

  if (language === 'ru') {
    return `Ваша бронь перенесена: ${roomCopy}. Ждём вас в EcoVila!`;
  }

  if (language === 'en') {
    return `Your reservation was moved to ${roomCopy}. See you at EcoVila!`;
  }

  const gsmRoomCopy = roomCopy
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ș/g, 's')
    .replace(/ț/g, 't')
    .replace(/Ș/g, 'S')
    .replace(/Ț/g, 'T');
  return `Rezervarea dvs a fost mutata la ${gsmRoomCopy}. Va asteptam la EcoVila!`;
}

function arrivalReminderSms(language: string) {
  if (language === 'ru') {
    return 'Ждем вас завтра в EcoVila! Заезд и доступ на территорию с 13.00. Вопросы: 060120220';
  }

  if (language === 'en') {
    return 'We look forward to welcoming you tomorrow at EcoVila! Check-in and property access from 13.00. Questions: 060120220';
  }

  return 'Va asteptam maine la EcoVila! Check-in si acces pe teritoriu - de la 13.00. Pentru intrebari: 060120220';
}

// Welcome + complaints-link SMS. Kept within one segment for RO/EN (<=160 GSM-7)
// and two segments for RU (<=134 UCS-2) per the product brief; the lengths are
// asserted in tests/complaints.test.ts so an edit that overflows fails CI.
function checkinWelcomeSms(language: string) {
  if (language === 'ru') {
    return 'Добро пожаловать в EcoVila! Приятного отдыха. Если есть проблемы: ecovila.md/complaints';
  }

  if (language === 'en') {
    return 'Welcome to EcoVila! We wish you a pleasant stay. If you have any problems, we will try to solve them - ecovila.md/complaints';
  }

  return 'Bun venit la EcoVila! Va dorim o odihna placuta. Daca aveti careva probleme, incercam sa le solutionam - ecovila.md/complaints';
}

// Staff alert SMS when a guest submits a new problem (ADR-097). Romanian and
// diacritic-free so it stays one GSM-7 segment (ADR-072); the free-text complaint
// is deliberately NOT included — staff open the CRM Probleme tab to read it. For a
// casuta report the cabin number rides along; an optional guest callback phone is
// shown when left, else "Fara telefon oaspete".
const COMPLAINT_SMS_LABELS: Record<string, string> = {
  casuta: 'Casuta',
  facilitati: 'Facilitati',
  personal: 'Personal',
  altceva: 'Altceva',
};

export function complaintStaffAlertSms(input: {
  category: string;
  roomNumber?: string | null;
  phone?: string | null;
}): string {
  const label = COMPLAINT_SMS_LABELS[input.category] || 'Altceva';
  const room = input.category === 'casuta' && input.roomNumber
    ? `, casuta ${String(input.roomNumber).trim()}`
    : '';
  const phonePart = input.phone ? `Tel oaspete: ${input.phone}` : 'Fara telefon oaspete';
  return `Problema noua la EcoVila: ${label}${room}. ${phonePart}. Detalii in CRM > Probleme.`;
}

export type EmailLang = 'ro' | 'ru' | 'en';

const EMAIL_PHONE_DISPLAY = '+373 60 120 220';
const EMAIL_PHONE_HREF = 'tel:+37360120220';
const EMAIL_LOGO_PATH = '/assets/logo.png';

// Driving-directions link to the resort, shared across the booking touchpoints
// where guests see a "Cum ajungi" button (confirmation page, confirmation email,
// arrival-reminder email). The cash/office payment location is intentionally
// separate and not covered here.
const EMAIL_MAPS_URL =
  'https://maps.google.com?q=7WX6+M8%20Indicator%20spre%20EcoVila,%20Ivancea&ftid=0x40cbe700370a96df:0x462e18a7fbf6b042&entry=gps&shh=CAE&lucs=,94297699,94231188,94280568,47071704,94218641,94282134,100813469,94286869&g_st=ic';

const EMAIL_DIRECTIONS_LABEL: Record<EmailLang, string> = {
  ro: 'Cum ajungi',
  ru: 'Как добраться',
  en: 'Get directions',
};

// Google review deep link for the post-stay review-request email (sent the evening
// after checkout to guests for whom no checkout note was left in situația zilnică).
// This is the EcoVila Google Business Profile "Get more reviews" short link, which
// opens the star-rating dialog in one tap. Single swappable constant.
const EMAIL_REVIEW_URL = 'https://g.page/r/CWbeI4q_8_a1EBM/review';

// Localized accommodation-type names shown in every guest email. The room number
// is intentionally not shown (owner decision) — guests see the type instead.
// Keys match the `rooms.type` enum (small | large | hotel).
const ACCOMMODATION_TYPE_LABELS: Record<EmailLang, Record<string, string>> = {
  ro: { small: 'Căsuță mică', large: 'Căsuță mare', hotel: 'Cameră în hotel' },
  ru: { small: 'Малый домик', large: 'Большой домик', hotel: 'Номер в гостинице' },
  en: { small: 'Small Villa', large: 'Large Villa', hotel: 'Hotel Room' },
};

// Accepts either a normalized row (`room_type`) or a raw row carrying the
// `rooms(type)` join, so every email path can share one label source.
type RoomTypeSource = {
  room_type?: string | null;
  rooms?: { type?: string | null } | Array<{ type?: string | null }> | null;
};

export function accommodationTypeLabel(
  reservation: RoomTypeSource,
  language: unknown = 'ro',
): string {
  const lang = normalizeEmailLang(language);
  const room = Array.isArray(reservation.rooms) ? reservation.rooms[0] : reservation.rooms;
  const type = String(room?.type || reservation.room_type || '').trim().toLowerCase();
  return ACCOMMODATION_TYPE_LABELS[lang][type] || ACCOMMODATION_TYPE_LABELS.ro[type] || 'EcoVila';
}

const EMAIL_COLORS = {
  bg: '#F7F4EF',
  card: '#FFFAF2',
  white: '#FFFFFF',
  green: '#5F7A3A',
  greenDark: '#4B6529',
  greenSoft: '#EEF3E6',
  cocoa: '#8B7564',
  ink: '#332F2C',
  muted: '#6E6760',
  border: '#E7DFD2',
  row: '#EFE8DC',
};

const EMAIL_MONTHS: Record<EmailLang, string[]> = {
  ro: [
    'ianuarie',
    'februarie',
    'martie',
    'aprilie',
    'mai',
    'iunie',
    'iulie',
    'august',
    'septembrie',
    'octombrie',
    'noiembrie',
    'decembrie',
  ],
  ru: [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};

export function normalizeEmailLang(value: unknown): EmailLang {
  const lang = String(value || '').trim().toLowerCase();
  return lang === 'ru' || lang === 'en' ? lang : 'ro';
}

export function titleCaseName(value: string): string {
  return String(value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase())
    .join(' ');
}

function formatEmailDate(value: string, lang: EmailLang): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) {
    return String(value || '');
  }

  const [, year, monthText, dayText] = match;
  const monthName = EMAIL_MONTHS[lang]?.[Number(monthText) - 1];
  const day = Number(dayText);

  if (!monthName || day < 1 || day > 31) {
    return value;
  }

  return `${day} ${monthName} ${year}`;
}

function nightsBetween(checkIn: string, checkOut: string): number {
  const start = Date.parse(`${checkIn}T00:00:00Z`);
  const end = Date.parse(`${checkOut}T00:00:00Z`);

  if (Number.isNaN(start) || Number.isNaN(end)) {
    return 0;
  }

  return Math.max(0, Math.round((end - start) / 86_400_000));
}

function nightsLabel(count: number, lang: EmailLang): string {
  if (lang === 'ru') {
    const mod10 = count % 10;
    const mod100 = count % 100;
    let word = 'ночей';

    if (mod10 === 1 && mod100 !== 11) {
      word = 'ночь';
    } else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      word = 'ночи';
    }

    return `${count} ${word}`;
  }

  if (lang === 'en') {
    return `${count} ${count === 1 ? 'night' : 'nights'}`;
  }

  return `${count} ${count === 1 ? 'noapte' : 'nopți'}`;
}

function formatEmailMoney(amount: number): string {
  const value = Math.round(Number(amount) || 0);
  const grouped = String(Math.abs(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return value < 0 ? `-${grouped}` : grouped;
}

// Same grouping for SMS, but with a PLAIN space. formatEmailMoney separates
// thousands with U+00A0 so an amount never wraps in an email — and U+00A0 is
// not in the GSM-7 alphabet, so a single one silently promotes the whole
// message to UCS-2 and its 70-character segments. Any amount of 1.000 MDL or
// more would then cost two or three SMS instead of one.
function formatSmsMoney(amount: number): string {
  return formatEmailMoney(amount).replace(/\u00a0/g, ' ');
}

type EmailRow = { label: string; value: string; total?: boolean };

type EmailInfoCard = {
  title: string;
  lines: string[];
  phoneLead: string;
};

function renderReservationEmail(input: {
  lang: EmailLang;
  siteUrl: string;
  preheader: string;
  tagline: string;
  badgeSymbol: string;
  badgeBg: string;
  heading: string;
  greetingHtml: string;
  intro: string;
  rows: EmailRow[];
  primary?: { label: string; url: string };
  directions?: { label: string; url: string };
  secondary?: { label: string; url: string };
  info?: EmailInfoCard;
  closing: string;
}): string {
  const c = EMAIL_COLORS;
  const logoUrl = `${input.siteUrl}${EMAIL_LOGO_PATH}`;

  const rowsHtml = input.rows
    .map((row, index) => {
      const isLast = index === input.rows.length - 1;

      if (row.total) {
        return `<tr>
                <td style="padding:18px 20px; background:${c.greenSoft}; font-size:16px; font-weight:700; color:${c.ink};">${
          escapeHtml(row.label)
        }</td>
                <td align="right" style="padding:18px 20px; background:${c.greenSoft}; font-size:22px; line-height:1.1; font-weight:800; color:${c.greenDark}; white-space:nowrap;">${
          escapeHtml(row.value)
        }</td>
              </tr>`;
      }

      const border = isLast ? '' : ` border-bottom:1px solid ${c.row};`;
      return `<tr>
              <td style="padding:14px 20px;${border} font-size:15px; color:${c.muted};">${
        escapeHtml(row.label)
      }</td>
              <td align="right" style="padding:14px 20px;${border} font-size:15px; font-weight:600; color:${c.ink};">${
        escapeHtml(row.value)
      }</td>
            </tr>`;
    })
    .join('');

  const primaryHtml = input.primary
    ? `<tr>
            <td align="center" style="padding:26px 0 8px 0;">
              <a href="${
      escapeAttribute(input.primary.url)
    }" style="display:inline-block; background:${c.green}; color:#ffffff; text-decoration:none; font-size:16px; font-weight:700; line-height:1; padding:16px 36px; border-radius:999px;">${
      escapeHtml(input.primary.label)
    }</a>
            </td>
          </tr>`
    : '';

  const directionsHtml = input.directions
    ? `<tr>
            <td align="center" style="padding:10px 0 2px 0;">
              <a href="${
      escapeAttribute(input.directions.url)
    }" target="_blank" rel="noopener" style="display:inline-block; background:#ffffff; color:${c.green}; text-decoration:none; font-size:15px; font-weight:700; line-height:1; padding:13px 30px; border:1.5px solid ${c.green}; border-radius:999px;">📍 ${
      escapeHtml(input.directions.label)
    }</a>
            </td>
          </tr>`
    : '';

  const secondaryHtml = input.secondary
    ? `<tr>
            <td align="center" style="padding:6px 0 2px 0;">
              <a href="${
      escapeAttribute(input.secondary.url)
    }" style="color:${c.muted}; font-size:14px; text-decoration:underline;">${
      escapeHtml(input.secondary.label)
    }</a>
            </td>
          </tr>`
    : '';

  const infoHtml = input.info
    ? `<tr>
          <td style="padding-top:18px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${c.card}; border:1px solid ${c.border}; border-radius:18px;">
              <tr>
                <td style="padding:18px 22px;">
                  <p style="margin:0 0 10px 0; font-size:15px; line-height:1.5; color:${c.ink};"><strong>${
      escapeHtml(input.info.title)
    }</strong></p>
                  ${
      input.info.lines
        .map(
          (line) =>
            `<p style="margin:0 0 6px 0; font-size:14px; line-height:1.5; color:${c.muted};">${
              escapeHtml(line)
            }</p>`,
        )
        .join('')
    }
                  <p style="margin:6px 0 0 0; font-size:14px; line-height:1.5; color:${c.muted};">${
      escapeHtml(input.info.phoneLead)
    } <a href="${EMAIL_PHONE_HREF}" style="color:${c.green}; font-weight:700; text-decoration:none;">${EMAIL_PHONE_DISPLAY}</a>.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
    : '';

  return [
    '<!doctype html>',
    `<html lang="${input.lang}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="color-scheme" content="light only">',
    `<title>${escapeHtml(input.heading)}</title>`,
    '</head>',
    `<body style="margin:0; padding:0; background:${c.bg}; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color:${c.ink};">`,
    `<div style="display:none; max-height:0; overflow:hidden; opacity:0; color:${c.bg};">${
      escapeHtml(input.preheader)
    }</div>`,
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${c.bg}; margin:0; padding:0;">`,
    '<tr>',
    '<td align="center" style="padding:28px 14px;">',
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px; width:100%;">',
    '<tr>',
    '<td align="center" style="padding:8px 18px 16px 18px;">',
    `<img src="${
      escapeAttribute(logoUrl)
    }" width="148" alt="EcoVila" style="display:block; max-width:148px; height:auto; border:0; margin:0 auto;">`,
    `<div style="font-size:12px; letter-spacing:2px; text-transform:uppercase; color:${c.cocoa}; margin-top:12px;">${
      escapeHtml(input.tagline)
    }</div>`,
    '</td>',
    '</tr>',
    '<tr>',
    `<td style="background:${c.card}; border:1px solid ${c.border}; border-radius:24px; padding:30px 24px;">`,
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">',
    '<tr>',
    '<td align="center" style="padding-bottom:14px;">',
    `<div style="width:56px; height:56px; line-height:56px; border-radius:50%; background:${input.badgeBg}; color:#ffffff; font-size:30px; font-weight:700; text-align:center;">${input.badgeSymbol}</div>`,
    '</td>',
    '</tr>',
    '<tr>',
    '<td align="center" style="padding:0 6px;">',
    `<h1 style="margin:0; font-size:27px; line-height:1.22; font-weight:700; color:${c.ink};">${
      escapeHtml(input.heading)
    }</h1>`,
    '</td>',
    '</tr>',
    '<tr>',
    '<td align="center" style="padding:16px 6px 22px 6px;">',
    `<p style="margin:0 0 6px 0; font-size:18px; line-height:1.4; font-weight:600; color:${c.cocoa};">${input.greetingHtml}</p>`,
    `<p style="margin:0; font-size:15px; line-height:1.55; color:${c.muted};">${
      escapeHtml(input.intro)
    }</p>`,
    '</td>',
    '</tr>',
    '<tr>',
    `<td style="background:${c.white}; border:1px solid ${c.border}; border-radius:18px; overflow:hidden;">`,
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">',
    rowsHtml,
    '</table>',
    '</td>',
    '</tr>',
    primaryHtml,
    directionsHtml,
    secondaryHtml,
    '</table>',
    '</td>',
    '</tr>',
    infoHtml,
    '<tr>',
    '<td align="center" style="padding:26px 20px 4px 20px;">',
    `<p style="margin:0; font-size:18px; line-height:1.5; color:${c.cocoa}; font-weight:600;">${
      escapeHtml(input.closing)
    }</p>`,
    `<p style="margin:12px 0 0 0; font-size:12px; line-height:1.5; color:#9a9085;">EcoVila</p>`,
    '</td>',
    '</tr>',
    '</table>',
    '</td>',
    '</tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('');
}

const CONFIRM_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  heading: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: {
    checkIn: string;
    checkOut: string;
    duration: string;
    accommodation: string;
    total: string;
  };
  cta: string;
  cancel: string;
  cancelTextLabel: string;
  info: { title: string; lines: string[]; phoneLead: string };
  closing: string;
  textDetails: string;
  textArrival: string;
}> = {
  ro: {
    subject: 'Rezervarea ta la EcoVila este confirmată',
    preheader: 'Detaliile rezervării tale și informații utile pentru sosire.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    heading: 'Rezervarea ta la EcoVila este confirmată',
    greeting: (name) => `Bună, ${name}!`,
    greetingFallback: 'Bună!',
    intro: 'Îți mulțumim pentru rezervare. Ne bucurăm să te primim la EcoVila.',
    labels: {
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      duration: 'Durată',
      accommodation: 'Cazare',
      total: 'Total',
    },
    cta: 'Vezi rezervarea',
    cancel: 'Gestionează rezervarea',
    cancelTextLabel: 'Gestionează rezervarea',
    info: {
      title: 'Accesul pe teritoriu este permis după ora 13:00.',
      lines: ['Check-in de la 13:00.', 'Check-out până la 10:00.'],
      phoneLead: 'Pentru întrebări ne poți suna la',
    },
    closing: 'Te așteptăm cu drag la EcoVila.',
    textDetails: 'Detaliile rezervării',
    textArrival: 'Informații utile',
  },
  ru: {
    subject: 'Ваша бронь в EcoVila подтверждена',
    preheader: 'Детали вашей брони и полезная информация к заезду.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    heading: 'Ваша бронь в EcoVila подтверждена',
    greeting: (name) => `Здравствуйте, ${name}!`,
    greetingFallback: 'Здравствуйте!',
    intro: 'Спасибо за бронирование. Будем рады встретить вас в EcoVila.',
    labels: {
      checkIn: 'Заезд',
      checkOut: 'Выезд',
      duration: 'Длительность',
      accommodation: 'Размещение',
      total: 'Итого',
    },
    cta: 'Открыть бронь',
    cancel: 'Управление бронированием',
    cancelTextLabel: 'Управление бронированием',
    info: {
      title: 'Доступ на территорию открыт после 13:00.',
      lines: ['Заезд с 13:00.', 'Выезд до 10:00.'],
      phoneLead: 'По вопросам звоните нам по номеру',
    },
    closing: 'Будем рады видеть вас в EcoVila.',
    textDetails: 'Детали брони',
    textArrival: 'Полезная информация',
  },
  en: {
    subject: 'Your EcoVila reservation is confirmed',
    preheader: 'Your reservation details and helpful arrival information.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    heading: 'Your EcoVila reservation is confirmed',
    greeting: (name) => `Hi ${name}!`,
    greetingFallback: 'Hello!',
    intro: 'Thank you for your reservation. We look forward to welcoming you to EcoVila.',
    labels: {
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      duration: 'Duration',
      accommodation: 'Accommodation',
      total: 'Total',
    },
    cta: 'View reservation',
    cancel: 'Manage reservation',
    cancelTextLabel: 'Manage reservation',
    info: {
      title: 'Access to the property opens after 13:00.',
      lines: ['Check-in from 13:00.', 'Check-out until 10:00.'],
      phoneLead: 'For any questions, call us at',
    },
    closing: 'We look forward to welcoming you to EcoVila.',
    textDetails: 'Reservation details',
    textArrival: 'Helpful information',
  },
};

const CANCEL_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  heading: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: { period: string; duration: string; accommodation: string };
  cta: string;
  closing: string;
  textDetails: string;
}> = {
  ro: {
    subject: 'Rezervarea ta la EcoVila a fost anulată',
    preheader: 'Rezervarea a fost anulată. Te poți întoarce la noi oricând.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    heading: 'Rezervarea ta a fost anulată',
    greeting: (name) => `Bună, ${name}.`,
    greetingFallback: 'Bună.',
    intro:
      'Rezervarea de mai jos a fost anulată, iar camera a fost eliberată în calendarul EcoVila.',
    labels: { period: 'Perioada', duration: 'Durată', accommodation: 'Cazare' },
    cta: 'Rezervează din nou',
    closing: 'Sperăm să te revedem curând la EcoVila.',
    textDetails: 'Rezervarea anulată',
  },
  ru: {
    subject: 'Ваша бронь в EcoVila отменена',
    preheader: 'Бронь отменена. Вы всегда можете вернуться к нам.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    heading: 'Ваша бронь отменена',
    greeting: (name) => `Здравствуйте, ${name}.`,
    greetingFallback: 'Здравствуйте.',
    intro: 'Бронь, указанная ниже, отменена, и домик снова свободен в календаре EcoVila.',
    labels: { period: 'Период', duration: 'Длительность', accommodation: 'Размещение' },
    cta: 'Забронировать снова',
    closing: 'Будем рады снова видеть вас в EcoVila.',
    textDetails: 'Отменённая бронь',
  },
  en: {
    subject: 'Your EcoVila reservation has been cancelled',
    preheader: 'Your reservation was cancelled. You are welcome back anytime.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    heading: 'Your reservation has been cancelled',
    greeting: (name) => `Hi ${name},`,
    greetingFallback: 'Hello,',
    intro:
      'The reservation below has been cancelled and the room is free again in the EcoVila calendar.',
    labels: { period: 'Dates', duration: 'Duration', accommodation: 'Accommodation' },
    cta: 'Book again',
    closing: 'We hope to welcome you back to EcoVila soon.',
    textDetails: 'Cancelled reservation',
  },
};

export function buildConfirmationEmail(args: {
  lang: EmailLang;
  firstName: string;
  fullName: string;
  roomCopy: string;
  checkIn: string;
  checkOut: string;
  totalPrice: number;
  confirmationUrl: string;
  cancellationUrl: string;
  siteUrl: string;
}): { subject: string; text: string; html: string } {
  const copy = CONFIRM_COPY[args.lang];
  const checkInLabel = formatEmailDate(args.checkIn, args.lang);
  const checkOutLabel = formatEmailDate(args.checkOut, args.lang);
  const stay = nightsLabel(nightsBetween(args.checkIn, args.checkOut), args.lang);
  const totalLabel = `${formatEmailMoney(args.totalPrice)} MDL`;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;

  const rows: EmailRow[] = [
    { label: copy.labels.checkIn, value: checkInLabel },
    { label: copy.labels.checkOut, value: checkOutLabel },
    { label: copy.labels.duration, value: stay },
    { label: copy.labels.accommodation, value: args.roomCopy },
    { label: copy.labels.total, value: totalLabel, total: true },
  ];

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '✓',
    badgeBg: EMAIL_COLORS.green,
    heading: copy.heading,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: { label: copy.cta, url: args.confirmationUrl },
    directions: { label: EMAIL_DIRECTIONS_LABEL[args.lang], url: EMAIL_MAPS_URL },
    secondary: { label: copy.cancel, url: args.cancellationUrl },
    info: copy.info,
    closing: copy.closing,
  });

  const text = [
    copy.heading,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.checkIn}: ${checkInLabel}`,
    `${copy.labels.checkOut}: ${checkOutLabel}`,
    `${copy.labels.duration}: ${stay}`,
    `${copy.labels.accommodation}: ${args.roomCopy}`,
    `${copy.labels.total}: ${totalLabel}`,
    '',
    `${copy.cta}: ${args.confirmationUrl}`,
    `${copy.cancelTextLabel}: ${args.cancellationUrl}`,
    `${EMAIL_DIRECTIONS_LABEL[args.lang]}: ${EMAIL_MAPS_URL}`,
    '',
    copy.textArrival,
    copy.info.title,
    ...copy.info.lines,
    `${copy.info.phoneLead} ${EMAIL_PHONE_DISPLAY}.`,
    '',
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

export function cancellationDifferenceRefundEmailCopy(lang: EmailLang): string {
  if (lang === 'ru') {
    return 'Отдельно оплаченная разница за проживание возвращается отдельно, мы свяжемся с вами.';
  }
  if (lang === 'en') {
    return 'The separately paid accommodation difference is returned separately and we will contact you.';
  }
  return 'Diferența de cazare achitată separat se restituie separat și te vom contacta.';
}

export function buildCancellationEmail(args: {
  lang: EmailLang;
  firstName: string;
  fullName: string;
  roomCopy: string;
  checkIn: string;
  checkOut: string;
  // Set only for money that is confirmed or durably queued. refundStatus keeps
  // a scheduled/retryable quote from being labeled completed while preserving
  // the settled ADR-104 staff-refund wording.
  refundAmount?: number | null;
  withheldCommission?: number | null;
  refundStatus?: 'completed' | 'scheduled' | 'processing';
  refundEta?: string | null;
  siteUrl: string;
  hasManualDifferenceRefund?: boolean;
}): { subject: string; text: string; html: string } {
  const copy = CANCEL_COPY[args.lang];
  const refund = Number(args.refundAmount || 0);
  const withheld = Math.max(0, Number(args.withheldCommission || 0));
  const refundLabel = refund > 0 ? `${formatEmailMoney(refund)} MDL` : '';
  const withheldLabel = `${formatEmailMoney(withheld)} MDL`;
  const refundStatus = args.refundStatus || 'completed';
  const period = `${formatEmailDate(args.checkIn, args.lang)} – ${
    formatEmailDate(args.checkOut, args.lang)
  }`;
  const stay = nightsLabel(nightsBetween(args.checkIn, args.checkOut), args.lang);
  const rebookUrl = `${args.siteUrl}/rezervari.html`;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;

  const rows: EmailRow[] = [
    { label: copy.labels.period, value: period },
    { label: copy.labels.duration, value: stay },
    { label: copy.labels.accommodation, value: args.roomCopy },
  ];
  // Reuses the partial-cancellation label and refund note so a refunded
  // cancellation reads the same however it was made — minus that copy's "the
  // rest of your booking stays paid" line, which is false when nothing is left.
  const refundCopy = PARTIAL_CANCEL_COPY[args.lang];
  const stateCopy = cancellationRefundStateCopy(args.lang, refundStatus, args.refundEta);
  const refundInfoLines = refundLabel ? [...stateCopy.lines] : [];
  if (args.hasManualDifferenceRefund) {
    refundInfoLines.push(cancellationDifferenceRefundEmailCopy(args.lang));
  }
  const refundInfo: EmailInfoCard = {
    title: stateCopy.title,
    lines: refundInfoLines,
    phoneLead: refundCopy.refundInfo.phoneLead,
  };
  if (refundLabel) {
    rows.push({ label: stateCopy.label, value: refundLabel, total: true });
    rows.push({ label: refundCopy.labels.withheld, value: withheldLabel });
  }

  const showRefundInfo = Boolean(refundLabel || args.hasManualDifferenceRefund);

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '✕',
    badgeBg: EMAIL_COLORS.cocoa,
    heading: copy.heading,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: { label: copy.cta, url: rebookUrl },
    info: showRefundInfo ? refundInfo : undefined,
    closing: copy.closing,
  });

  const text = [
    copy.heading,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.period}: ${period}`,
    `${copy.labels.duration}: ${stay}`,
    `${copy.labels.accommodation}: ${args.roomCopy}`,
    ...(refundLabel ? [`${stateCopy.label}: ${refundLabel}`] : []),
    ...(refundLabel ? [`${refundCopy.labels.withheld}: ${withheldLabel}`] : []),
    '',
    `${copy.cta}: ${rebookUrl}`,
    ...(showRefundInfo
      ? [
        '',
        refundInfo.title,
        ...refundInfo.lines,
        `${refundInfo.phoneLead} ${EMAIL_PHONE_DISPLAY}.`,
      ]
      : []),
    '',
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

function cancellationRefundStateCopy(
  lang: EmailLang,
  status: 'completed' | 'scheduled' | 'processing',
  eta?: string | null,
) {
  const formattedEta = eta ? formatRefundEta(eta, lang) : '';
  if (status === 'scheduled') {
    if (lang === 'ru') {
      return {
        label: 'Возврат запланирован',
        title: 'О запланированном возврате',
        lines: [`Сумма будет отправлена на обработку ${formattedEta || 'в указанный срок'}.`],
      };
    }
    if (lang === 'en') {
      return {
        label: 'Scheduled refund',
        title: 'About the scheduled refund',
        lines: [`The refund will be sent for processing on ${formattedEta || 'the stated date'}.`],
      };
    }
    return {
      label: 'Restituire programată',
      title: 'Despre restituirea programată',
      lines: [
        `Restituirea va fi trimisă spre procesare la ${formattedEta || 'termenul comunicat'}.`,
      ],
    };
  }
  if (status === 'processing') {
    if (lang === 'ru') {
      return {
        label: 'Возврат в процессе',
        title: 'Возврат ещё обрабатывается',
        lines: [
          'Часть или вся сумма ещё не подтверждена; система повторит операцию автоматически.',
        ],
      };
    }
    if (lang === 'en') {
      return {
        label: 'Refund in progress',
        title: 'The refund is still in progress',
        lines: [
          'Some or all of the amount is not yet confirmed; the system will retry automatically.',
        ],
      };
    }
    return {
      label: 'Restituire în curs',
      title: 'Restituirea este încă în curs',
      lines: ['O parte sau toată suma nu este încă confirmată; sistemul va reîncerca automat.'],
    };
  }
  const copy = PARTIAL_CANCEL_COPY[lang];
  return {
    label: copy.labels.refund,
    title: copy.refundInfo.title,
    lines: copy.refundInfo.lines.slice(0, 1),
  };
}

function formatRefundEta(value: string, lang: EmailLang) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const locale = lang === 'ru' ? 'ru-MD' : lang === 'en' ? 'en-GB' : 'ro-MD';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Chisinau',
  }).format(date);
}

// Partial cancellation (ADR-104): staff dropped SOME villas of a multi-villa
// booking and the rest of the stay still stands. The plain cancellation email
// would tell the guest their whole booking is gone, so this variant names what
// was dropped, what remains, and — when money was returned — how much.
const PARTIAL_CANCEL_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  heading: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: {
    cancelled: string;
    remaining: string;
    period: string;
    duration: string;
    refund: string;
    withheld: string;
  };
  refundInfo: { title: string; lines: string[]; phoneLead: string };
  cta: string;
  closing: string;
  textDetails: string;
}> = {
  ro: {
    subject: 'Rezervarea ta la EcoVila a fost actualizată',
    preheader: 'O parte din rezervare a fost anulată — restul rămâne valabil.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    heading: 'O parte din rezervarea ta a fost anulată',
    greeting: (name) => `Bună, ${name}.`,
    greetingFallback: 'Bună.',
    intro:
      'Am anulat cazările de mai jos din rezervarea ta. Restul rezervării rămâne valabil, fără nicio altă modificare.',
    labels: {
      cancelled: 'Anulat',
      remaining: 'Rămâne rezervat',
      period: 'Perioada',
      duration: 'Durată',
      refund: 'Sumă restituită',
      withheld: 'Comision de procesare reținut',
    },
    refundInfo: {
      title: 'Despre restituire',
      lines: [
        'Suma revine pe cardul folosit la plată, de regulă în 1–5 zile lucrătoare.',
        'Restul rezervării rămâne achitat integral.',
      ],
      phoneLead: 'Pentru orice întrebare ne poți suna la',
    },
    cta: 'Vezi rezervarea',
    closing: 'Te așteptăm cu drag la EcoVila.',
    textDetails: 'Detaliile modificării',
  },
  ru: {
    subject: 'Ваша бронь в EcoVila обновлена',
    preheader: 'Часть брони отменена — остальное остаётся в силе.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    heading: 'Часть вашей брони отменена',
    greeting: (name) => `Здравствуйте, ${name}.`,
    greetingFallback: 'Здравствуйте.',
    intro:
      'Мы отменили указанные ниже размещения из вашей брони. Остальная часть брони остаётся в силе без изменений.',
    labels: {
      cancelled: 'Отменено',
      remaining: 'Остаётся забронировано',
      period: 'Период',
      duration: 'Длительность',
      refund: 'Сумма возврата',
      withheld: 'Удержанная комиссия за обработку',
    },
    refundInfo: {
      title: 'О возврате',
      lines: [
        'Сумма вернётся на карту, использованную при оплате, обычно за 1–5 рабочих дней.',
        'Остальная часть брони остаётся полностью оплаченной.',
      ],
      phoneLead: 'По любым вопросам звоните нам по номеру',
    },
    cta: 'Посмотреть бронь',
    closing: 'Будем рады видеть вас в EcoVila.',
    textDetails: 'Детали изменения',
  },
  en: {
    subject: 'Your EcoVila reservation has been updated',
    preheader: 'Part of your reservation was cancelled — the rest still stands.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    heading: 'Part of your reservation has been cancelled',
    greeting: (name) => `Hi ${name},`,
    greetingFallback: 'Hello,',
    intro:
      'We cancelled the accommodation listed below from your reservation. The rest of your booking stands, with no other changes.',
    labels: {
      cancelled: 'Cancelled',
      remaining: 'Still booked',
      period: 'Dates',
      duration: 'Duration',
      refund: 'Refunded',
      withheld: 'Processing fee withheld',
    },
    refundInfo: {
      title: 'About the refund',
      lines: [
        'The amount returns to the card used for payment, usually within 1–5 business days.',
        'The rest of your booking remains paid in full.',
      ],
      phoneLead: 'For any questions, call us at',
    },
    cta: 'View reservation',
    closing: 'We look forward to welcoming you to EcoVila.',
    textDetails: 'Change details',
  },
};

export function buildPartialCancellationEmail(args: {
  lang: EmailLang;
  firstName: string;
  cancelledCopy: string;
  remainingCopy: string;
  checkIn: string;
  checkOut: string;
  refundAmount?: number | null;
  withheldCommission?: number | null;
  manageUrl: string;
  siteUrl: string;
}): { subject: string; text: string; html: string } {
  const copy = PARTIAL_CANCEL_COPY[args.lang];
  const period = `${formatEmailDate(args.checkIn, args.lang)} – ${
    formatEmailDate(args.checkOut, args.lang)
  }`;
  const stay = nightsLabel(nightsBetween(args.checkIn, args.checkOut), args.lang);
  const refund = Number(args.refundAmount || 0);
  const withheld = Math.max(0, Number(args.withheldCommission || 0));
  const refundLabel = refund > 0 ? `${formatEmailMoney(refund)} MDL` : '';
  const withheldLabel = `${formatEmailMoney(withheld)} MDL`;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;

  const rows: EmailRow[] = [
    { label: copy.labels.cancelled, value: args.cancelledCopy },
    { label: copy.labels.remaining, value: args.remainingCopy },
    { label: copy.labels.period, value: period },
    { label: copy.labels.duration, value: stay },
  ];
  if (refundLabel) {
    rows.push({ label: copy.labels.refund, value: refundLabel, total: true });
    rows.push({ label: copy.labels.withheld, value: withheldLabel });
  }

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '✕',
    badgeBg: EMAIL_COLORS.cocoa,
    heading: copy.heading,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: { label: copy.cta, url: args.manageUrl },
    info: refundLabel ? copy.refundInfo : undefined,
    closing: copy.closing,
  });

  const text = [
    copy.heading,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.cancelled}: ${args.cancelledCopy}`,
    `${copy.labels.remaining}: ${args.remainingCopy}`,
    `${copy.labels.period}: ${period}`,
    `${copy.labels.duration}: ${stay}`,
    ...(refundLabel ? [`${copy.labels.refund}: ${refundLabel}`] : []),
    ...(refundLabel ? [`${copy.labels.withheld}: ${withheldLabel}`] : []),
    '',
    `${copy.cta}: ${args.manageUrl}`,
    ...(refundLabel
      ? [
        '',
        copy.refundInfo.title,
        ...copy.refundInfo.lines,
        `${copy.refundInfo.phoneLead} ${EMAIL_PHONE_DISPLAY}.`,
      ]
      : []),
    '',
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

const ARRIVAL_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: { accommodation: string; checkIn: string };
  checkInSuffix: string;
  info: { title: string; lines: string[]; phoneLead: string };
  closing: string;
  textDetails: string;
}> = {
  ro: {
    subject: 'Mâine te așteptăm la EcoVila',
    preheader: 'A mai rămas o zi până ne revedem — detaliile sosirii și cum ajungi.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    greeting: (name) => `Bună, ${name}!`,
    greetingFallback: 'Bună!',
    intro: 'A mai rămas o zi până ne revedem. Îți reamintim câteva detalii pentru sosirea ta.',
    labels: { accommodation: 'Cazare', checkIn: 'Check-in' },
    checkInSuffix: ', de la 13:00',
    info: {
      title: 'Accesul pe teritoriu este permis după ora 13:00.',
      lines: [
        'Check-in de la 13:00.',
        'Accesul cu animale de companie nu este permis pe teritoriu.',
      ],
      phoneLead: 'Pentru întrebări ne poți suna la',
    },
    closing: 'Te așteptăm cu drag la EcoVila.',
    textDetails: 'Detaliile sosirii',
  },
  ru: {
    subject: 'Завтра ждём вас в EcoVila',
    preheader: 'Остался один день — детали заезда и как добраться.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    greeting: (name) => `Здравствуйте, ${name}!`,
    greetingFallback: 'Здравствуйте!',
    intro: 'До встречи остался один день. Напоминаем несколько деталей к заезду.',
    labels: { accommodation: 'Размещение', checkIn: 'Заезд' },
    checkInSuffix: ', с 13:00',
    info: {
      title: 'Доступ на территорию открыт после 13:00.',
      lines: [
        'Заезд с 13:00.',
        'Размещение с домашними животными на территории не допускается.',
      ],
      phoneLead: 'По вопросам звоните нам по номеру',
    },
    closing: 'Будем рады видеть вас в EcoVila.',
    textDetails: 'Детали заезда',
  },
  en: {
    subject: 'See you tomorrow at EcoVila',
    preheader: 'One day to go — arrival details and how to get here.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    greeting: (name) => `Hi ${name}!`,
    greetingFallback: 'Hello!',
    intro: 'Just one day until we see you. Here are a few details for your arrival.',
    labels: { accommodation: 'Accommodation', checkIn: 'Check-in' },
    checkInSuffix: ', from 13:00',
    info: {
      title: 'Access to the property opens after 13:00.',
      lines: [
        'Check-in from 13:00.',
        'Pets are not allowed on the property.',
      ],
      phoneLead: 'For any questions, call us at',
    },
    closing: 'We look forward to welcoming you to EcoVila.',
    textDetails: 'Arrival details',
  },
};

export function buildArrivalReminderEmail(args: {
  lang: EmailLang;
  firstName: string;
  roomCopy: string;
  checkIn: string;
  siteUrl: string;
}): { subject: string; text: string; html: string } {
  // Localized (ro/ru/en) and built on the shared premium layout to match the
  // confirmation email; supersedes the RO-only body from ADR-062. RO uses the
  // informal "tu/te" address. The directions button label is localized (ADR-077).
  const copy = ARRIVAL_COPY[args.lang];
  const checkInLabel = formatEmailDate(args.checkIn, args.lang);
  const directionsLabel = EMAIL_DIRECTIONS_LABEL[args.lang] ?? EMAIL_DIRECTIONS_LABEL.ro;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;
  const checkInValue = `${checkInLabel}${copy.checkInSuffix}`;

  const rows: EmailRow[] = [
    { label: copy.labels.accommodation, value: args.roomCopy },
    { label: copy.labels.checkIn, value: checkInValue },
  ];

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '★',
    badgeBg: EMAIL_COLORS.green,
    heading: copy.subject,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: { label: directionsLabel, url: EMAIL_MAPS_URL },
    info: copy.info,
    closing: copy.closing,
  });

  const text = [
    copy.subject,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.accommodation}: ${args.roomCopy}`,
    `${copy.labels.checkIn}: ${checkInValue}`,
    '',
    `${directionsLabel}: ${EMAIL_MAPS_URL}`,
    '',
    copy.info.title,
    ...copy.info.lines,
    `${copy.info.phoneLead} ${EMAIL_PHONE_DISPLAY}.`,
    '',
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

const REVIEW_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: { accommodation: string; period: string };
  cta: string;
  info: { title: string; lines: string[]; phoneLead: string };
  closing: string;
  textDetails: string;
}> = {
  ro: {
    subject: 'Cum a fost la EcoVila?',
    preheader: 'Ne-ar plăcea să știm cum a fost — o recenzie durează un minut.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    greeting: (name) => `Bună, ${name}!`,
    greetingFallback: 'Bună!',
    intro:
      'Îți mulțumim că ai fost oaspetele nostru. Dacă ți-a plăcut, ne-ar ajuta enorm o recenzie pe Google — durează doar un minut.',
    labels: { accommodation: 'Cazare', period: 'Sejur' },
    cta: 'Lasă o recenzie',
    info: {
      title: 'Ceva nu a fost în regulă?',
      lines: ['Spune-ne direct și rezolvăm — feedbackul tău ne ajută să fim mai buni.'],
      phoneLead: 'Ne poți suna la',
    },
    closing: 'Îți mulțumim și te așteptăm din nou la EcoVila.',
    textDetails: 'Detaliile sejurului',
  },
  ru: {
    subject: 'Как прошёл отдых в EcoVila?',
    preheader: 'Нам важно ваше мнение — отзыв займёт всего минуту.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    greeting: (name) => `Здравствуйте, ${name}!`,
    greetingFallback: 'Здравствуйте!',
    intro:
      'Спасибо, что были нашим гостем. Если вам понравилось, ваш отзыв на Google очень нам поможет — это займёт всего минуту.',
    labels: { accommodation: 'Размещение', period: 'Период' },
    cta: 'Оставить отзыв',
    info: {
      title: 'Что-то пошло не так?',
      lines: ['Напишите нам напрямую — ваш отзыв помогает нам становиться лучше.'],
      phoneLead: 'Звоните нам по номеру',
    },
    closing: 'Спасибо! Будем рады снова видеть вас в EcoVila.',
    textDetails: 'Детали отдыха',
  },
  en: {
    subject: 'How was your stay at EcoVila?',
    preheader: 'We would love your feedback — a review takes just a minute.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    greeting: (name) => `Hi ${name}!`,
    greetingFallback: 'Hello!',
    intro:
      'Thank you for staying with us. If you enjoyed it, a quick Google review would mean a lot — it only takes a minute.',
    labels: { accommodation: 'Accommodation', period: 'Stay' },
    cta: 'Leave a review',
    info: {
      title: 'Something not quite right?',
      lines: ['Tell us directly — your feedback helps us do better.'],
      phoneLead: 'Call us at',
    },
    closing: 'Thank you, and we hope to welcome you back to EcoVila.',
    textDetails: 'Stay details',
  },
};

export function buildReviewRequestEmail(args: {
  lang: EmailLang;
  firstName: string;
  roomCopy: string;
  checkIn: string;
  checkOut: string;
  siteUrl: string;
}): { subject: string; text: string; html: string } {
  // Built on the shared premium layout to match the confirmation/arrival emails;
  // localized ro/ru/en with the informal "tu/te" address (like the arrival email).
  // The single CTA opens the Google review page (EMAIL_REVIEW_URL).
  const copy = REVIEW_COPY[args.lang];
  const period = `${formatEmailDate(args.checkIn, args.lang)} – ${
    formatEmailDate(args.checkOut, args.lang)
  }`;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;

  const rows: EmailRow[] = [
    { label: copy.labels.accommodation, value: args.roomCopy },
    { label: copy.labels.period, value: period },
  ];

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '★',
    badgeBg: EMAIL_COLORS.green,
    heading: copy.subject,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: { label: copy.cta, url: EMAIL_REVIEW_URL },
    info: copy.info,
    closing: copy.closing,
  });

  const text = [
    copy.subject,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.accommodation}: ${args.roomCopy}`,
    `${copy.labels.period}: ${period}`,
    '',
    `${copy.cta}: ${EMAIL_REVIEW_URL}`,
    '',
    copy.info.title,
    ...copy.info.lines,
    `${copy.info.phoneLead} ${EMAIL_PHONE_DISPLAY}.`,
    '',
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

type GuestFlagAlertNoteSource = {
  check_in: string;
  check_out: string;
};

type GuestFlagAlertNote = {
  severity: 'info' | 'attention' | 'vip';
  body: string;
  created_by_role: string;
  created_at: string;
  source_reservation_id?: string | null;
  source_reservation?: GuestFlagAlertNoteSource | GuestFlagAlertNoteSource[] | null;
};

type GuestFlagAlertReservation = NotificationReservation & {
  adults: number;
  kids_ages?: number[] | null;
  payment_status: string;
};

type GuestFlagAlertPreviousStay = {
  checkIn: string;
  checkOut: string;
  adults: number;
  kidsCount: number;
  accommodation: string;
  status: string;
};

export function buildGuestFlagAlertEmail(args: {
  fullName: string;
  phone: string;
  email: string;
  notes: GuestFlagAlertNote[];
  groupReservations: GuestFlagAlertReservation[];
  previousStays: GuestFlagAlertPreviousStay[];
  siteUrl: string;
}): { subject: string; html: string; text: string } {
  // Every alert used to carry an identical subject, so a phone notification said
  // nothing and the mail client threaded unrelated guests together. The heading
  // inside stays generic; only the subject names the guest.
  const heading = 'Alertă EcoVila: oaspete cu marcaj';
  const group = args.groupReservations;
  const booking = group[0];
  // Severity first, then recency. Sorting by date alone let five recent `info`
  // notes push the attention note that actually raised the alert out of the email.
  const notes = [...args.notes]
    .sort((left, right) =>
      noteSeverityRank(left.severity) - noteSeverityRank(right.severity) ||
      Date.parse(right.created_at) - Date.parse(left.created_at)
    )
    .slice(0, 5);
  const previousStays = args.previousStays.slice(0, 3);
  // The severity is the point of the alert, so it belongs in the inbox line —
  // "Atenție" and "VIP" call for very different reactions.
  const topSeverity: GuestFlagAlertNote['severity'] =
    args.notes.some((note) => note.severity === 'attention')
      ? 'attention'
      : args.notes.some((note) => note.severity === 'vip')
      ? 'vip'
      : 'info';
  const subject = args.fullName
    ? `Alertă EcoVila · ${severityLabel(topSeverity)}: ${args.fullName} a rezervat din nou`
    : heading;
  const checkIn = booking?.check_in || '';
  const checkOut = booking?.check_out || '';
  const adults = group.reduce(
    (sum, reservation) => sum + Math.max(0, Number(reservation.adults) || 0),
    0,
  );
  const kidsCount = group.reduce(
    (sum, reservation) =>
      sum + (Array.isArray(reservation.kids_ages) ? reservation.kids_ages.length : 0),
    0,
  );
  const bookingPeriod = emailPeriod(checkIn, checkOut);
  const bookingNights = nightsLabel(nightsBetween(checkIn, checkOut), 'ro');
  const bookingAccommodation = aggregateRoomLabel(group, 'ro');
  const bookingParty = staffPartyLabel(adults, kidsCount);
  const payment = `${paymentTypeLabel(booking?.payment_type)} · ${
    paymentStatusLabel(booking?.payment_status)
  }`;
  const total = `${formatEmailMoney(aggregateTotalPrice(group))} MDL`;
  const logoUrl = `${args.siteUrl.replace(/\/+$/, '')}${EMAIL_LOGO_PATH}`;

  const whoRows = [
    ['Nume', args.fullName || '—'],
    ['Telefon', args.phone || '—'],
    ['Email', args.email || '—'],
  ]
    .map(
      ([label, value]) =>
        `<tr><td style="padding:10px 14px; color:#6E6760; border-bottom:1px solid #EFE8DC;">${
          escapeHtml(label)
        }</td><td style="padding:10px 14px; font-weight:600; text-align:right; border-bottom:1px solid #EFE8DC;">${
          escapeHtml(value)
        }</td></tr>`,
    )
    .join('');

  const noteCards = notes.length
    ? notes.map((note) => {
      const source = noteSourceReservation(note.source_reservation);
      const sourcePeriod = source ? emailPeriod(source.check_in, source.check_out) : '';
      const metadata = [
        severityLabel(note.severity),
        authorRoleLabel(note.created_by_role),
        formatEmailDate(String(note.created_at || '').slice(0, 10), 'ro'),
        ...(sourcePeriod ? [`Sejur: ${sourcePeriod}`] : []),
      ].join(' · ');
      return `<div style="margin:0 0 10px 0; padding:14px 16px; background:#FFFFFF; border:1px solid #E7DFD2; border-radius:14px;">
        <div style="margin:0 0 7px 0; color:#8B7564; font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.04em;">${
        escapeHtml(metadata)
      }</div>
        <div style="color:#332F2C; font-size:14px; line-height:1.55; white-space:pre-wrap;">${
        escapeHtml(truncateNoteBody(note.body))
      }</div>
      </div>`;
    }).join('')
    : '<p style="margin:0; color:#6E6760;">Nu sunt note active.</p>';

  const bookingRows = [
    ['Perioada', bookingPeriod],
    ['Durată', bookingNights],
    ['Cazare', bookingAccommodation],
    ['Oaspeți', bookingParty],
    ['Plată', payment],
    ['Prețul rezervării', total],
  ]
    .map(
      ([label, value]) =>
        `<tr><td style="padding:10px 14px; color:#6E6760; border-bottom:1px solid #EFE8DC;">${
          escapeHtml(label)
        }</td><td style="padding:10px 14px; font-weight:600; text-align:right; border-bottom:1px solid #EFE8DC;">${
          escapeHtml(value)
        }</td></tr>`,
    )
    .join('');

  const previousCards = previousStays.length
    ? previousStays.map((stay) => {
      const lines = [
        emailPeriod(stay.checkIn, stay.checkOut),
        stay.accommodation,
        staffPartyLabel(stay.adults, stay.kidsCount),
        paymentStatusLabel(stay.status),
      ];
      return `<div style="margin:0 0 10px 0; padding:14px 16px; background:#FFFFFF; border:1px solid #E7DFD2; border-radius:14px; color:#332F2C; font-size:14px; line-height:1.55;">${
        lines.map((line) => escapeHtml(line)).join('<br>')
      }</div>`;
    }).join('')
    : '<p style="margin:0; color:#6E6760;">Nu există sejururi anterioare.</p>';

  const html = `<!doctype html>
<html lang="ro">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light only"><title>${
    escapeHtml(heading)
  }</title></head>
<body style="margin:0; padding:0; background:#F7F4EF; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color:#332F2C;">
  <div style="display:none; max-height:0; overflow:hidden; opacity:0;">${
    escapeHtml('Un oaspete cu note active a creat o rezervare nouă.')
  }</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:28px 14px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:640px; width:100%;">
      <tr><td align="center" style="padding:8px 18px 16px;"><img src="${
    escapeAttribute(logoUrl)
  }" width="148" alt="EcoVila" style="display:block; max-width:148px; height:auto; border:0;"></td></tr>
      <tr><td style="background:#FFFAF2; border:1px solid #E7DFD2; border-radius:24px; padding:30px 24px;">
        <h1 style="margin:0 0 8px; font-size:27px; line-height:1.22; text-align:center;">${
    escapeHtml(heading)
  }</h1>
        <p style="margin:0 0 24px; color:#6E6760; font-size:15px; line-height:1.55; text-align:center;">${
    escapeHtml('Verifică dosarul înainte de a contacta oaspetele.')
  }</p>
        <h2 style="margin:22px 0 10px; font-size:18px;">${escapeHtml('Cine')}</h2>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#FFFFFF; border:1px solid #E7DFD2; border-radius:16px; overflow:hidden;">${whoRows}</table>
        <h2 style="margin:26px 0 10px; font-size:18px;">${escapeHtml('Note')}</h2>
        ${noteCards}
        <h2 style="margin:26px 0 10px; font-size:18px;">${escapeHtml('Rezervarea nouă')}</h2>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#FFFFFF; border:1px solid #E7DFD2; border-radius:16px; overflow:hidden;">${bookingRows}</table>
        <h2 style="margin:26px 0 10px; font-size:18px;">${escapeHtml('Sejururi anterioare')}</h2>
        ${previousCards}
      </td></tr>
      <tr><td align="center" style="padding:20px; color:#9A9085; font-size:12px;">EcoVila · alertă internă</td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  const noteText = notes.length
    ? notes.flatMap((note) => {
      const source = noteSourceReservation(note.source_reservation);
      const sourceLine = source
        ? ` · Sejur: ${emailPeriod(source.check_in, source.check_out)}`
        : '';
      return [
        `${severityLabel(note.severity)} · ${authorRoleLabel(note.created_by_role)} · ${
          formatEmailDate(String(note.created_at || '').slice(0, 10), 'ro')
        }${sourceLine}`,
        truncateNoteBody(note.body),
      ];
    })
    : ['Nu sunt note active.'];
  const previousText = previousStays.length
    ? previousStays.map((stay) =>
      `${emailPeriod(stay.checkIn, stay.checkOut)} · ${stay.accommodation} · ${
        staffPartyLabel(stay.adults, stay.kidsCount)
      } · ${paymentStatusLabel(stay.status)}`
    )
    : ['Nu există sejururi anterioare.'];
  const text = [
    subject,
    '',
    'Cine',
    `Nume: ${args.fullName || '—'}`,
    `Telefon: ${args.phone || '—'}`,
    `Email: ${args.email || '—'}`,
    '',
    'Note',
    ...noteText,
    '',
    'Rezervarea nouă',
    `Perioada: ${bookingPeriod}`,
    `Durată: ${bookingNights}`,
    `Cazare: ${bookingAccommodation}`,
    `Oaspeți: ${bookingParty}`,
    `Plată: ${payment}`,
    `Prețul rezervării: ${total}`,
    '',
    'Sejururi anterioare',
    ...previousText,
  ].join('\n');

  return { subject, html, text };
}

function noteSourceReservation(
  value: GuestFlagAlertNote['source_reservation'],
): GuestFlagAlertNoteSource | null {
  if (Array.isArray(value)) {
    return value[0] || null;
  }
  return value || null;
}

function truncateNoteBody(value: string): string {
  const chars = [...String(value || '').trim()];
  return chars.length > 300 ? `${chars.slice(0, 299).join('')}…` : chars.join('');
}

function noteSeverityRank(value: GuestFlagAlertNote['severity']): number {
  if (value === 'attention') return 0;
  if (value === 'vip') return 1;
  return 2;
}

function severityLabel(value: GuestFlagAlertNote['severity']): string {
  if (value === 'attention') return 'Atenție';
  if (value === 'vip') return 'VIP';
  return 'Notă';
}

function authorRoleLabel(value: string): string {
  const role = String(value || '').trim().toLowerCase();
  if (role === 'diana') return 'Diana';
  if (role === 'angela') return 'Angela';
  return 'Echipă';
}

function emailPeriod(checkIn: string, checkOut: string): string {
  return `${formatEmailDate(checkIn, 'ro')} – ${formatEmailDate(checkOut, 'ro')}`;
}

function staffPartyLabel(adults: number, kidsCount: number): string {
  const adultWord = adults === 1 ? 'adult' : 'adulți';
  const kidsWord = kidsCount === 1 ? 'copil' : 'copii';
  return `${adults} ${adultWord}, ${kidsCount} ${kidsWord}`;
}

function paymentTypeLabel(value: unknown): string {
  return String(value || '').trim().toLowerCase() === 'cash' ? 'Cash' : 'Card';
}

function paymentStatusLabel(value: unknown): string {
  const status = String(value || '').trim().toLowerCase();
  if (status === 'paid') return 'Achitată';
  if (status === 'cancelled') return 'Anulată';
  return 'În așteptare';
}

export function buildBookingChangeEmail(args: {
  lang: EmailLang;
  firstName: string;
  roomCopy: string;
  checkIn: string;
  checkOut: string;
  newAdults: number;
  newKids: number;
  addedAdults: number;
  addedKids: number;
  difference: number;
  siteUrl: string;
  confirmationUrl?: string;
}): { subject: string; text: string; html: string } {
  const copy = CHANGE_COPY[args.lang];
  const checkInLabel = formatEmailDate(args.checkIn, args.lang);
  const checkOutLabel = formatEmailDate(args.checkOut, args.lang);
  const stay = nightsLabel(nightsBetween(args.checkIn, args.checkOut), args.lang);
  const guestsLabel = partyLabelForEmail(args.lang, args.newAdults, args.newKids);
  const addedLabel = partyLabelForEmail(args.lang, args.addedAdults, args.addedKids);
  const differenceLabel = Number(args.difference) > 0
    ? `${formatEmailMoney(args.difference)} MDL`
    : copy.freeLabel;
  const greetingText = args.firstName ? copy.greeting(args.firstName) : copy.greetingFallback;
  const greetingHtml = args.firstName
    ? copy.greeting(escapeHtml(args.firstName))
    : copy.greetingFallback;

  const rows: EmailRow[] = [
    { label: copy.labels.checkIn, value: checkInLabel },
    { label: copy.labels.checkOut, value: checkOutLabel },
    { label: copy.labels.duration, value: stay },
    { label: copy.labels.accommodation, value: args.roomCopy },
    { label: copy.labels.added, value: addedLabel },
    { label: copy.labels.guests, value: guestsLabel },
    { label: copy.labels.difference, value: differenceLabel, total: true },
  ];

  const html = renderReservationEmail({
    lang: args.lang,
    siteUrl: args.siteUrl,
    preheader: copy.preheader,
    tagline: copy.tagline,
    badgeSymbol: '✓',
    badgeBg: EMAIL_COLORS.green,
    heading: copy.heading,
    greetingHtml,
    intro: copy.intro,
    rows,
    primary: args.confirmationUrl ? { label: copy.cta, url: args.confirmationUrl } : undefined,
    info: copy.info,
    closing: copy.closing,
  });

  const text = [
    copy.heading,
    '',
    greetingText,
    '',
    copy.intro,
    '',
    copy.textDetails,
    `${copy.labels.checkIn}: ${checkInLabel}`,
    `${copy.labels.checkOut}: ${checkOutLabel}`,
    `${copy.labels.duration}: ${stay}`,
    `${copy.labels.accommodation}: ${args.roomCopy}`,
    `${copy.labels.added}: ${addedLabel}`,
    `${copy.labels.guests}: ${guestsLabel}`,
    `${copy.labels.difference}: ${differenceLabel}`,
    '',
    ...(args.confirmationUrl ? [`${copy.cta}: ${args.confirmationUrl}`, ''] : []),
    copy.closing,
  ].join('\n');

  return { subject: copy.subject, text, html };
}

function partyLabelForEmail(lang: EmailLang, adults: number, kids: number): string {
  const a = Math.max(0, Math.trunc(adults));
  const k = Math.max(0, Math.trunc(kids));

  if (lang === 'ru') {
    const adultsLabel = `${a} ${a === 1 ? 'взрослый' : 'взрослых'}`;
    return k ? `${adultsLabel} · ${k} ${k === 1 ? 'ребёнок' : 'детей'}` : adultsLabel;
  }
  if (lang === 'en') {
    const adultsLabel = `${a} ${a === 1 ? 'adult' : 'adults'}`;
    return k ? `${adultsLabel} · ${k} ${k === 1 ? 'child' : 'children'}` : adultsLabel;
  }
  const adultsLabel = `${a} ${a === 1 ? 'adult' : 'adulți'}`;
  return k ? `${adultsLabel} · ${k} ${k === 1 ? 'copil' : 'copii'}` : adultsLabel;
}

const CHANGE_COPY: Record<EmailLang, {
  subject: string;
  preheader: string;
  tagline: string;
  heading: string;
  greeting: (name: string) => string;
  greetingFallback: string;
  intro: string;
  labels: {
    checkIn: string;
    checkOut: string;
    duration: string;
    accommodation: string;
    added: string;
    guests: string;
    difference: string;
  };
  cta: string;
  freeLabel: string;
  info: { title: string; lines: string[]; phoneLead: string };
  closing: string;
  textDetails: string;
}> = {
  ro: {
    subject: 'Rezervarea ta la EcoVila a fost actualizată',
    preheader: 'Am adăugat persoanele la rezervarea ta și am încasat diferența.',
    tagline: 'Odihnă all-inclusive la Orheiul Vechi',
    heading: 'Rezervarea ta a fost actualizată',
    greeting: (name) => `Bună, ${name}!`,
    greetingFallback: 'Bună!',
    intro:
      'Am adăugat persoanele solicitate la rezervarea ta. Mai jos găsești detaliile actualizate.',
    labels: {
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      duration: 'Durată',
      accommodation: 'Cazare',
      added: 'Persoane adăugate',
      guests: 'Oaspeți acum',
      difference: 'Diferență achitată',
    },
    cta: 'Vezi rezervarea',
    freeLabel: 'Gratuit',
    info: {
      title: 'Accesul pe teritoriu este permis după ora 13:00.',
      lines: ['Check-in de la 13:00.', 'Check-out până la 10:00.'],
      phoneLead: 'Pentru întrebări ne poți suna la',
    },
    closing: 'Te așteptăm cu drag la EcoVila.',
    textDetails: 'Detaliile actualizate',
  },
  ru: {
    subject: 'Ваша бронь в EcoVila обновлена',
    preheader: 'Мы добавили гостей к вашей брони и приняли оплату разницы.',
    tagline: 'All-inclusive отдых в Орхеюл Векь',
    heading: 'Ваша бронь обновлена',
    greeting: (name) => `Здравствуйте, ${name}!`,
    greetingFallback: 'Здравствуйте!',
    intro: 'Мы добавили запрошенных гостей к вашей брони. Ниже — обновлённые детали.',
    labels: {
      checkIn: 'Заезд',
      checkOut: 'Выезд',
      duration: 'Длительность',
      accommodation: 'Размещение',
      added: 'Добавлено гостей',
      guests: 'Гостей теперь',
      difference: 'Оплачена разница',
    },
    cta: 'Открыть бронь',
    freeLabel: 'Бесплатно',
    info: {
      title: 'Доступ на территорию открыт после 13:00.',
      lines: ['Заезд с 13:00.', 'Выезд до 10:00.'],
      phoneLead: 'По вопросам звоните нам по номеру',
    },
    closing: 'Будем рады видеть вас в EcoVila.',
    textDetails: 'Обновлённые детали',
  },
  en: {
    subject: 'Your EcoVila reservation was updated',
    preheader: 'We added the guests to your reservation and collected the difference.',
    tagline: 'All-inclusive escape at Orheiul Vechi',
    heading: 'Your reservation was updated',
    greeting: (name) => `Hi ${name}!`,
    greetingFallback: 'Hello!',
    intro: 'We added the requested guests to your reservation. Here are the updated details.',
    labels: {
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      duration: 'Duration',
      accommodation: 'Accommodation',
      added: 'Guests added',
      guests: 'Guests now',
      difference: 'Difference paid',
    },
    cta: 'View reservation',
    freeLabel: 'Free',
    info: {
      title: 'Access to the property opens after 13:00.',
      lines: ['Check-in from 13:00.', 'Check-out until 10:00.'],
      phoneLead: 'For any questions, call us at',
    },
    closing: 'We look forward to welcoming you to EcoVila.',
    textDetails: 'Updated details',
  },
};

function reservationEmailHtml(input: {
  title: string;
  greeting: string;
  rows: Array<[string, string]>;
  body: string;
  ctaUrl?: string;
  ctaLabel?: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
}) {
  const rows = input.rows
    .map(([label, value]) => {
      return `<tr><th align="left">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
    })
    .join('');
  const cta = input.ctaUrl
    ? `<p><a href="${escapeAttribute(input.ctaUrl)}">${
      escapeHtml(input.ctaLabel || 'Deschide')
    }</a></p>`
    : '';
  const secondary = input.secondaryUrl
    ? `<p><a href="${escapeAttribute(input.secondaryUrl)}">${
      escapeHtml(input.secondaryLabel || 'Link')
    }</a></p>`
    : '';

  return [
    '<!doctype html>',
    '<html><body>',
    `<h1>${escapeHtml(input.title)}</h1>`,
    `<p>${input.greeting}</p>`,
    `<table>${rows}</table>`,
    `<p>${escapeHtml(input.body)}</p>`,
    cta,
    secondary,
    '</body></html>',
  ].join('');
}

function escapeHtml(value: string) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function escapeAttribute(value: string) {
  return escapeHtml(value).replaceAll('`', '&#096;');
}
