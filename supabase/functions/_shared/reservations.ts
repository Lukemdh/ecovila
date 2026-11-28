import { HttpError } from './http.ts';
import type { SupabaseClient, SupabaseQueryResult } from './supabaseAdmin.ts';

export const CASH_EXPIRY_MINUTES = 30;
// cancellation_reason written by reservation-partial-cancel. reservation-cancel-notify
// keys on it to leave already-notified villas out of a later full cancellation.
export const PARTIAL_CANCELLATION_REASON = 'Anulare parțială din CRM';

// A live temporary staff hold (ADR-100) is office + pending + a deadline. It is
// an internal block on a villa, not a booking the guest made: the guest was told
// "we are holding it for you", nothing was paid, and it disappears by itself
// within hours. Showing it in the self-service lookup would let a guest manage
// and even cancel an internal hold (firing guest cancellation notifications for
// a booking that never existed), so both lookup functions filter it out.
//
// PostgREST `or` is De Morgan over that definition: NOT (office AND pending AND
// dated) == (not office) OR (not pending) OR (no deadline). payment_type and
// payment_status are NOT NULL, so no three-valued-logic surprises. A confirmed
// hold (office + paid, deadline cleared) matches and stays visible.
export const EXCLUDE_LIVE_HOLDS_FILTER =
  'payment_type.neq.office,payment_status.neq.pending,cash_expires_at.is.null';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// Full international number: a non-zero country code plus the national part,
// 10–15 digits after the "+". The non-zero lead and 10-digit floor reject a bare
// Moldovan national number that lost its "+373" (e.g. "+60843453") instead of
// accepting it as a "foreign" number — every country we serve needs ≥11.
const INTERNATIONAL_PHONE_PATTERN = /^\+[1-9]\d{9,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTML_CONTROL_PATTERN = /[<>]/;
const SUPPORTED_LANGUAGES = new Set(['ro', 'ru', 'en']);

export type ReservationInput = {
  id?: string;
  booking_group_id?: string;
  room_id?: string;
  guest_first_name?: string;
  guest_last_name?: string;
  guest_phone?: string;
  guest_email?: string;
  guest_language?: string;
  check_in?: string;
  check_out?: string;
  adults?: number;
  kids_ages?: number[];
  total_price?: number;
  payment_type?: 'cash' | 'card';
  payment_status?: string;
  room_explicitly_selected?: boolean;
  conference_room?: boolean;
  notes?: string | null;
  cash_expires_at?: string | null;
  cash_extended?: boolean;
  created_by?: string;
  tracking_event_id?: string | null;
  tracking_fbp?: string | null;
  tracking_fbc?: string | null;
  tracking_user_agent?: string | null;
  tracking_source_url?: string | null;
};

export type ReservationRow = {
  id?: string;
  booking_group_id?: string;
  room_id: string;
  guest_first_name: string;
  guest_last_name: string;
  guest_phone: string;
  guest_email: string;
  guest_language: string;
  check_in: string;
  check_out: string;
  adults: number;
  kids_ages: number[];
  total_price: number;
  payment_type: 'cash' | 'card';
  payment_status: 'pending';
  room_explicitly_selected: boolean;
  conference_room: false;
  notes: null;
  cash_expires_at: string | null;
  cash_extended: false;
  created_by: 'guest';
  tracking_event_id?: string | null;
  tracking_fbp?: string | null;
  tracking_fbc?: string | null;
  tracking_user_agent?: string | null;
  tracking_source_url?: string | null;
};

export type ReservationRecord = ReservationRow & {
  id: string;
  room_number?: number;
  room_type?: string;
  rooms?: { number?: number; type?: string } | { number?: number; type?: string }[] | null;
};

type RoomRelation = {
  number?: number | string | null;
  type?: string | null;
};

type ReservationRoomFields = {
  rooms?: RoomRelation | RoomRelation[] | null;
  room_number?: number | string | null;
  room_type?: string | null;
};

type InsertSelectBuilder<T> = {
  select(columns: string): Promise<SupabaseQueryResult<T[]>>;
};

type InsertTable<T> = {
  insert(payload: unknown): InsertSelectBuilder<T>;
};

export type CancellationTokenRow = {
  reservation_id: string;
  token: string;
};

export function buildReservationRows(inputs: ReservationInput[], options: { now?: Date } = {}) {
  if (!Array.isArray(inputs) || inputs.length < 1) {
    throw new HttpError(400, 'At least one reservation row is required.');
  }

  const now = options.now || new Date();
  // Always server-generated: all rows of a multi-villa booking arrive in one
  // request, so there is no legitimate reason for the public caller to pick the
  // group id — and honoring one would let a caller who learned another
  // booking's group id inject a row into that group (hijacking group-keyed
  // notifications and aggregation).
  const bookingGroupId = crypto.randomUUID();

  return inputs.map((input) => {
    try {
      return normalizeReservationInput(input, now, bookingGroupId);
    } catch (error) {
      throw asBadRequest(error);
    }
  });
}

// normalizeReservationInput reads nothing but its argument — no I/O, no state —
// so every throw inside it is by construction a rejected request body, and the
// public booking flow should answer 400, not 500.
//
// The mapping lives at this boundary rather than on each check because the field
// helpers below (requiredString, isoDate, guestNameField) are shared with
// buildCancellationTokenRows, where the values are SERVER-generated: a failure
// there is a real server bug and must keep reporting 500.
function asBadRequest(error: unknown) {
  if (error instanceof HttpError) {
    return error;
  }

  return new HttpError(400, error instanceof Error ? error.message : 'Invalid reservation input.');
}

export function buildCancellationTokenRows(
  reservations: Array<{ id?: string }>,
  createToken: () => string = createSecureToken,
) {
  return reservations.map((reservation) => {
    const reservationId = requiredString(reservation.id, 'Reservation id is required.');
    const token = createToken();

    if (token.length < 32) {
      throw new Error('Cancellation token must be at least 32 characters.');
    }

    return {
      reservation_id: reservationId,
      token,
    };
  });
}

export async function createReservationsWithTokens(
  client: SupabaseClient,
  inputs: ReservationInput[],
  options: {
    now?: Date;
    assignRooms?: (rows: ReservationRow[]) => Promise<ReservationRow[]>;
    priceGuard?: (rows: ReservationRow[]) => Promise<ReservationRow[]>;
    beforeInsert?: (rows: ReservationRow[]) => Promise<void>;
    onRoomConflict?: (rows: ReservationRow[]) => Promise<HttpError>;
  } = {},
) {
  let rows = buildReservationRows(inputs, options);

  // Auto-assign rooms before the price guard so the guard validates the final
  // room ids. Price depends only on the villa type (unchanged by assignment),
  // so the order is safe. See ADR-054.
  if (options.assignRooms) {
    rows = await options.assignRooms(rows);
  }

  if (options.priceGuard) {
    rows = await options.priceGuard(rows);
  }

  if (options.beforeInsert) {
    await options.beforeInsert(rows);
  }

  const { data: reservations, error: reservationError } = await insertTable<ReservationRecord>(
    client,
    'reservations',
  )
    .insert(rows)
    .select(
      'id, booking_group_id, room_id, guest_first_name, guest_last_name, guest_phone, guest_email, guest_language, check_in, check_out, adults, kids_ages, total_price, payment_type, payment_status, room_explicitly_selected, conference_room, notes, cash_expires_at, cash_extended, created_by, rooms(number, type)',
    );

  if (reservationError) {
    const sqlstate = String(reservationError.code || '');

    if (sqlstate === '23P01') {
      const conflict = options.onRoomConflict ? await options.onRoomConflict(rows) : new HttpError(
        409,
        'Cazarea selectată tocmai a fost ocupată pentru aceste date. Reîncearcă.',
      );
      throw withSqlstate(conflict, sqlstate);
    }

    if (sqlstate === '22P02') {
      throw withSqlstate(
        new HttpError(400, 'ID-ul rezervării trimis nu este valid.'),
        sqlstate,
      );
    }

    throw withSqlstate(
      new Error(reservationError.message || 'Could not create reservation.'),
      sqlstate,
    );
  }

  const normalizedReservations = (reservations || []).map(withRoomFields);
  const tokenRows = buildCancellationTokenRows(normalizedReservations);
  const { data: cancellationTokens, error: tokenError } = await insertTable<CancellationTokenRow>(
    client,
    'cancellation_tokens',
  )
    .insert(tokenRows)
    .select('reservation_id, token');

  if (tokenError) {
    throw new Error(tokenError.message || 'Could not create cancellation tokens.');
  }

  return {
    reservations: normalizedReservations,
    cancellationTokens: cancellationTokens || [],
    primaryReservationId: normalizedReservations[0]?.id || '',
    bookingGroupId: normalizedReservations[0]?.booking_group_id || rows[0].booking_group_id || '',
  };
}

export function normalizeInternationalPhone(value: unknown) {
  const compact = trim(value).replace(/[\s().-]/g, '');

  if (/^0\d{8}$/.test(compact)) {
    return `+373${compact.slice(1)}`;
  }

  if (/^\d{8}$/.test(compact)) {
    return `+373${compact}`;
  }

  if (/^373\d{8}$/.test(compact)) {
    return `+${compact}`;
  }

  return compact;
}

// Country-specific phone length guard. Moldova (+373) numbers carry 8 national
// digits, Romania (+40) and Ukraine (+380) carry 9. Any other country must be a
// full international number (see INTERNATIONAL_PHONE_PATTERN). Keep this in sync
// with the identical client helper in checkout.js / anulare.js / booking.js.
export function hasValidPhoneLength(phone: string): boolean {
  if (phone.startsWith('+373')) return /^\+373\d{8}$/.test(phone);
  if (phone.startsWith('+380')) return /^\+380\d{9}$/.test(phone);
  if (phone.startsWith('+40')) return /^\+40\d{9}$/.test(phone);
  return INTERNATIONAL_PHONE_PATTERN.test(phone);
}

// Villas dropped earlier by a CRM partial cancellation were already notified by
// reservation-partial-cancel, which records its message as 'reservation_cancelled'
// on the lowest of ITS rows. Left in, the lowest of them would own this group
// notification too, collide with that row on (reservation_id, event_type) and
// skip — the guest would never hear that the rest of the booking was cancelled.
// They are also not part of this cancellation, so the message must not list them.
export function excludeEarlierPartialCancellations<
  T extends { cancellation_reason?: string | null },
>(rows: T[]): T[] {
  const current = rows.filter((row) => row.cancellation_reason !== PARTIAL_CANCELLATION_REASON);
  return current.length ? current : rows;
}

export function withRoomFields<T extends ReservationRoomFields>(reservation: T) {
  const room = Array.isArray(reservation.rooms) ? reservation.rooms[0] : reservation.rooms;

  return {
    ...reservation,
    room_number: Number(room?.number || reservation.room_number || 0) || undefined,
    room_type: room?.type || reservation.room_type,
  };
}

function insertTable<T>(client: SupabaseClient, table: string) {
  return client.from(table) as InsertTable<T>;
}

function withSqlstate<T extends Error>(error: T, sqlstate: string): T {
  if (sqlstate) {
    (error as T & { sqlstate?: string }).sqlstate = sqlstate;
  }
  return error;
}

function normalizeReservationInput(input: ReservationInput, now: Date, bookingGroupId: string) {
  if (input.payment_status && input.payment_status !== 'pending') {
    throw new Error('Only pending guest reservations can be created publicly.');
  }

  if (input.created_by && input.created_by !== 'guest') {
    throw new Error('Only guest reservations can be created publicly.');
  }

  if (input.notes != null && trim(input.notes)) {
    throw new Error('Public reservations cannot include private notes.');
  }

  if (input.conference_room) {
    throw new Error('Conference room reservations must be created by staff.');
  }

  const adults = numberInput(input.adults);
  if (!Number.isInteger(adults) || adults < 1) {
    throw new Error('At least one adult is required for public reservations.');
  }

  const paymentType = input.payment_type;
  if (paymentType !== 'cash' && paymentType !== 'card') {
    throw new Error('Payment type must be cash or card.');
  }

  const checkIn = isoDate(input.check_in, 'Check-in date is required.');
  const checkOut = isoDate(input.check_out, 'Check-out date is required.');
  if (checkOut <= checkIn) {
    throw new Error('Check-out must be after check-in.');
  }
  // A stale checkout tab (or a direct API call) must not create — let alone
  // charge — a stay whose check-in already passed. Same-day check-in stays
  // allowed; "today" is the Europe/Chisinau business day (ADR-090).
  if (checkIn < chisinauTodayISO(now)) {
    throw new Error('Check-in date is already in the past.');
  }

  const kidsAges = normalizeKidsAges(input.kids_ages);
  const phone = normalizeInternationalPhone(input.guest_phone);
  const email = trim(input.guest_email).toLowerCase();
  const guestLanguage = normalizeLanguage(input.guest_language);
  const totalPrice = numberInput(input.total_price);

  if (!hasValidPhoneLength(phone)) {
    throw new Error('Guest phone must use a valid international format.');
  }

  if (!EMAIL_PATTERN.test(email)) {
    throw new Error('Guest email must be valid.');
  }

  if (!Number.isInteger(totalPrice) || totalPrice < 0) {
    throw new Error('Total price must be a non-negative integer.');
  }

  const row: ReservationRow = {
    room_id: requiredString(input.room_id, 'Room id is required.'),
    guest_first_name: guestNameField(input.guest_first_name, 'Guest first name is required.'),
    guest_last_name: guestNameField(input.guest_last_name, 'Guest last name is required.'),
    guest_phone: phone,
    guest_email: email,
    guest_language: guestLanguage,
    check_in: checkIn,
    check_out: checkOut,
    adults,
    kids_ages: kidsAges,
    total_price: totalPrice,
    payment_type: paymentType,
    payment_status: 'pending',
    room_explicitly_selected: Boolean(input.room_explicitly_selected),
    conference_room: false,
    notes: null,
    cash_expires_at: paymentType === 'cash' ? cashExpiry(now) : null,
    cash_extended: false,
    created_by: 'guest',
  };

  for (
    const key of [
      'tracking_event_id',
      'tracking_fbp',
      'tracking_fbc',
      'tracking_user_agent',
      'tracking_source_url',
    ] as const
  ) {
    const value = optionalTrackingValue(input[key]);
    if (value) {
      row[key] = value;
    }
  }

  if (input.id) {
    row.id = trim(input.id);
  }

  row.booking_group_id = bookingGroupId;

  return orderReservationRow(row);
}

function orderReservationRow(row: ReservationRow) {
  const ordered: ReservationRow = {
    ...(row.id ? { id: row.id } : {}),
    ...(row.booking_group_id ? { booking_group_id: row.booking_group_id } : {}),
    room_id: row.room_id,
    guest_first_name: row.guest_first_name,
    guest_last_name: row.guest_last_name,
    guest_phone: row.guest_phone,
    guest_email: row.guest_email,
    guest_language: row.guest_language,
    check_in: row.check_in,
    check_out: row.check_out,
    adults: row.adults,
    kids_ages: row.kids_ages,
    total_price: row.total_price,
    payment_type: row.payment_type,
    payment_status: 'pending',
    room_explicitly_selected: row.room_explicitly_selected,
    conference_room: false,
    notes: null,
    cash_expires_at: row.cash_expires_at,
    cash_extended: false,
    created_by: 'guest',
    ...(row.tracking_event_id ? { tracking_event_id: row.tracking_event_id } : {}),
    ...(row.tracking_fbp ? { tracking_fbp: row.tracking_fbp } : {}),
    ...(row.tracking_fbc ? { tracking_fbc: row.tracking_fbc } : {}),
    ...(row.tracking_user_agent ? { tracking_user_agent: row.tracking_user_agent } : {}),
    ...(row.tracking_source_url ? { tracking_source_url: row.tracking_source_url } : {}),
  };

  return ordered;
}

function cashExpiry(now: Date) {
  return new Date(now.getTime() + CASH_EXPIRY_MINUTES * 60 * 1000).toISOString();
}

function createSecureToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeKidsAges(value: unknown) {
  const ages = Array.isArray(value) ? value : [];

  return ages.map((age) => {
    const normalized = numberInput(age);

    if (!Number.isInteger(normalized) || normalized < 0 || normalized > 18) {
      throw new Error('Child ages must be whole numbers from 0 to 18.');
    }

    return normalized;
  });
}

function optionalTrackingValue(value: unknown) {
  const normalized = trim(value);

  if (!normalized || HTML_CONTROL_PATTERN.test(normalized)) {
    return '';
  }

  return normalized.slice(0, 500);
}

// The business day in Europe/Chisinau (mirrors reservationChanges.chisinauToday;
// duplicated locally to keep this low-level module free of higher-level imports).
function chisinauTodayISO(now: Date) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Chisinau',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const value = (type: string) => parts.find((part) => part.type === type)?.value;
    const year = value('year');
    const month = value('month');
    const day = value('day');
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch (_error) {
    // No tz data: fall back to UTC.
  }
  return now.toISOString().slice(0, 10);
}

function isoDate(value: unknown, message: string) {
  const text = trim(value);

  if (!ISO_DATE_PATTERN.test(text)) {
    throw new Error(message);
  }

  const date = new Date(`${text}T00:00:00.000Z`);
  if (date.toISOString().slice(0, 10) !== text) {
    throw new Error(message);
  }

  return text;
}

function requiredString(value: unknown, message: string) {
  const text = trim(value);

  if (!text) {
    throw new Error(message);
  }

  return text;
}

function guestNameField(value: unknown, message: string) {
  const text = requiredString(value, message);

  if (HTML_CONTROL_PATTERN.test(text)) {
    throw new Error('Guest names cannot include HTML control characters.');
  }

  return text;
}

function numberInput(value: unknown) {
  return typeof value === 'number' ? value : Number(value);
}

function trim(value: unknown) {
  return String(value ?? '').trim();
}

function normalizeLanguage(value: unknown) {
  const language = trim(value).toLowerCase();
  return SUPPORTED_LANGUAGES.has(language) ? language : 'ro';
}
