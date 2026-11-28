import { requiredEnv } from './env.ts';
import { HttpError } from './http.ts';
import type { SupabaseClient, SupabaseQueryResult } from './supabaseAdmin.ts';

export const LOOKUP_CODE_TTL_MINUTES = 10;
export const MANAGE_TOKEN_TTL_MINUTES = 30;
export const LOOKUP_MAX_ATTEMPTS = 5;
export const REFUND_GRACE_MS = 2 * 60 * 60 * 1000;
export const REFUND_ADVANCE_DAYS = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const BUSINESS_TIME_ZONE = 'Europe/Chisinau';

export type RefundEligibilityInput = {
  checkIn: string;
  createdAt: string;
  now?: Date;
};

export type ReservationGroupSummary = {
  primaryReservationId: string;
  bookingGroupId: string;
  checkIn: string;
  checkOut: string;
  roomLabels: string[];
  totalPrice: number;
  paymentType: string;
  paymentStatus: string;
  refundable: boolean;
  refundReason: string;
};

export type ReservationGroupRow = {
  id?: string;
  booking_group_id?: string | null;
  check_in?: string | null;
  check_out?: string | null;
  created_at?: string | null;
  total_price?: number | string | null;
  payment_type?: string | null;
  payment_status?: string | null;
  room_number?: number | string | null;
  room_type?: string | null;
  rooms?: ReservationGroupRoom | ReservationGroupRoom[] | null;
};

export type ManageTokenStorageRow = {
  token_hash: string;
  phone: string;
  expires_at: string;
};

type ReservationGroupRoom = {
  number?: number | string | null;
  type?: string | null;
};

export function normalizePhone(value: unknown) {
  return String(value || '').trim().replace(/[\s().-]/g, '');
}

export function assertValidPhone(value: unknown) {
  const phone = normalizePhone(value);
  // Require a full international number: a non-zero country code plus the national
  // part, 10–15 digits after the "+". Rejects a bare Moldovan number that lost its
  // "+373" (e.g. "+60843453"). Mirrors the lookup guard in booking.js / anulare.js.
  //
  // HttpError(400), not a plain Error: errorResponse maps anything untyped to 500,
  // so a guest typing a bad number used to be logged as a server fault.
  if (!/^\+[1-9]\d{9,14}$/.test(phone)) {
    throw new HttpError(400, 'Invalid phone number.');
  }
  return phone;
}

export function normalizeLookupCode(value: unknown) {
  return String(value || '').replace(/\D/g, '').slice(0, 4);
}

export function createLookupCode() {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return String(array[0] % 10000).padStart(4, '0');
}

export function createManageToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function buildManageTokenRow(
  phone: string,
  options: {
    token?: string;
    secret?: string;
    now?: Date;
    ttlMinutes?: number;
  } = {},
) {
  const token = options.token || createManageToken();
  const tokenHash = await hashManageToken(token, options.secret);
  const now = options.now || new Date();
  const ttlMinutes = options.ttlMinutes ?? MANAGE_TOKEN_TTL_MINUTES;

  return {
    token,
    row: {
      token_hash: tokenHash,
      phone,
      expires_at: minutesFromNow(ttlMinutes, now),
    } satisfies ManageTokenStorageRow,
  };
}

export function hashLookupCode(
  lookupId: string,
  code: string,
  secret = requiredEnv('ECOVILA_CRON_SECRET'),
) {
  return sha256Hex(
    ['reservation_lookup_code', lookupId, normalizeLookupCode(code), secret].join(':'),
  );
}

export function hashManageToken(
  token: string,
  secret = requiredEnv('ECOVILA_CRON_SECRET'),
) {
  return sha256Hex(['reservation_manage_token', token, secret].join(':'));
}

export function minutesFromNow(minutes: number, now = new Date()) {
  return new Date(now.getTime() + minutes * 60 * 1000).toISOString();
}

export function isRefundEligible(input: RefundEligibilityInput) {
  const now = input.now || new Date();
  const todayValue = dateValue(currentBusinessDate(now));
  const checkInValue = dateValue(input.checkIn);
  const createdAtValue = new Date(input.createdAt).getTime();

  if (!Number.isFinite(todayValue) || !Number.isFinite(checkInValue)) {
    return false;
  }

  const daysUntilCheckIn = (checkInValue - todayValue) / DAY_MS;
  const insideAdvanceWindow = daysUntilCheckIn >= REFUND_ADVANCE_DAYS;
  const ageMs = now.getTime() - createdAtValue;
  const insideCreationGrace = Number.isFinite(ageMs) && ageMs >= 0 && ageMs < REFUND_GRACE_MS;

  return insideAdvanceWindow || insideCreationGrace;
}

export function refundEligibilityReason(input: RefundEligibilityInput) {
  if (!isRefundEligible(input)) {
    return 'outside_refund_window';
  }

  const now = input.now || new Date();
  const todayValue = dateValue(currentBusinessDate(now));
  const checkInValue = dateValue(input.checkIn);
  const daysUntilCheckIn = (checkInValue - todayValue) / DAY_MS;

  if (daysUntilCheckIn >= REFUND_ADVANCE_DAYS) {
    return 'arrival_window';
  }

  return 'creation_grace';
}

export function groupReservations(
  rows: ReservationGroupRow[],
  now = new Date(),
): ReservationGroupSummary[] {
  const groups = new Map<string, ReservationGroupRow[]>();

  rows.forEach((row) => {
    const key = String(row.booking_group_id || row.id);
    groups.set(key, (groups.get(key) || []).concat(row));
  });

  return [...groups.entries()].map(([bookingGroupId, reservations]) => {
    const sorted = reservations.slice().sort((left, right) =>
      String(left.check_in).localeCompare(String(right.check_in)) ||
      String(left.created_at).localeCompare(String(right.created_at))
    );
    const primary = sorted[0];
    const totalPrice = sorted.reduce((sum, row) => sum + Number(row.total_price || 0), 0);
    const checkIn = sorted.reduce(
      (min, row) => !min || String(row.check_in) < min ? String(row.check_in) : min,
      '',
    );
    const checkOut = sorted.reduce(
      (max, row) => !max || String(row.check_out) > max ? String(row.check_out) : max,
      '',
    );
    const createdAt = sorted.reduce(
      (min, row) => !min || String(row.created_at) < min ? String(row.created_at) : min,
      '',
    );

    return {
      primaryReservationId: String(primary.id),
      bookingGroupId,
      checkIn,
      checkOut,
      roomLabels: sorted.map(roomLabel),
      totalPrice,
      paymentType: String(primary.payment_type || ''),
      paymentStatus: String(primary.payment_status || ''),
      refundable: isRefundEligible({ checkIn, createdAt, now }),
      refundReason: refundEligibilityReason({ checkIn, createdAt, now }),
    };
  });
}

export function normalizeSmsLanguage(value: unknown): 'ro' | 'ru' | 'en' {
  const language = String(value || '').trim().toLowerCase();
  return language === 'ru' || language === 'en' ? language : 'ro';
}

export function composeLookupCodeSms(code: string, language: unknown = 'ro') {
  const lang = normalizeSmsLanguage(language);

  if (lang === 'ru') {
    return `Код для вашего бронирования — ${code}. Код действителен 10 минут.`;
  }

  if (lang === 'en') {
    return `Your reservation code is ${code}. The code is valid for 10 minutes.`;
  }

  return `Codul pentru rezervarea dvs. este ${code}. Codul este valabil 10 minute.`;
}

export function getClientIp(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('cf-connecting-ip') ||
    '';
}

// Today's date on the resort's calendar (Europe/Chisinau). UTC would still call
// it "yesterday" until 02:00/03:00 local time, listing stays that already ended.
export function todayIso(now = new Date()) {
  return currentBusinessDate(now);
}

function roomLabel(row: ReservationGroupRow) {
  const room = Array.isArray(row.rooms) ? row.rooms[0] : row.rooms;
  const number = room?.number || row.room_number;
  const type = room?.type || row.room_type || 'hotel';
  const typeLabel = type === 'small' ? 'Căsuță Mică' : type === 'large' ? 'Căsuță Mare' : 'Hotel';
  return number ? `${typeLabel} #${number}` : typeLabel;
}

function dateValue(dateString: string) {
  const [year, month, day] = String(dateString || '').split('-').map(Number);
  if (![year, month, day].every(Number.isFinite)) {
    return Number.NaN;
  }
  return Date.UTC(year, month - 1, day);
}

function currentBusinessDate(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const byType = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${byType.year}-${byType.month}-${byType.day}`;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

type LookupAttemptRow = { id: string; attempts?: number | string | null };

type LookupAttemptsTable = {
  update(payload: unknown): {
    eq(column: string, value: unknown): {
      eq(column: string, value: unknown): {
        select(columns: string): PromiseLike<SupabaseQueryResult<Array<{ id: string }>>>;
      };
    };
  };
  select(columns: string): {
    eq(column: string, value: unknown): {
      maybeSingle(): PromiseLike<SupabaseQueryResult<LookupAttemptRow | null>>;
    };
  };
};

/**
 * Spends one verification attempt on a lookup code, or returns false once all
 * LOOKUP_MAX_ATTEMPTS are used. Compare-and-swap on the counter: the update only
 * lands while the row still holds the value just read, so every code comparison
 * is backed by exactly one increment. The old read-compare-write let a burst of
 * parallel guesses all see attempts = 0 and test far more than 5 codes.
 */
export async function claimVerificationAttempt(
  client: SupabaseClient,
  initial: LookupAttemptRow,
  maxRaces = 5,
): Promise<boolean> {
  const codes = () => client.from('reservation_lookup_codes') as unknown as LookupAttemptsTable;
  let current: LookupAttemptRow | null = initial;

  for (let race = 0; current && race < maxRaces; race += 1) {
    const attempts = Number(current.attempts || 0);
    if (attempts >= LOOKUP_MAX_ATTEMPTS) return false;

    const { data, error } = await codes()
      .update({ attempts: attempts + 1 })
      .eq('id', current.id)
      .eq('attempts', attempts)
      .select('id');

    if (error) throw new Error(error.message);
    if (data && data.length) return true;

    // Another request spent an attempt in between: re-read and try again.
    const { data: fresh, error: readError } = await codes()
      .select('id, attempts')
      .eq('id', current.id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    current = (fresh as LookupAttemptRow | null) ?? null;
  }

  return false;
}
