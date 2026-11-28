import { optionalEnv, requiredEnv } from './env.ts';

export type SmsPayload = {
  to: string;
  message: string;
};

export type EmailPayload = {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
};

export type ProviderOptions = {
  fetcher?: typeof fetch;
};

export function sendSms(payload: SmsPayload, options: ProviderOptions = {}) {
  const fetcher = options.fetcher || fetch;
  const endpoint = optionalEnv('SMSMD_API_URL') || 'https://api.sms.md/v1/send';
  const apiToken = requiredEnv('SMSMD_API_TOKEN');
  const from = requiredEnv('SMSMD_FROM');
  const url = new URL(endpoint);
  url.searchParams.set('token', apiToken);
  url.searchParams.set('from', from);
  url.searchParams.set('to', payload.to);
  url.searchParams.set('message', payload.message);

  return sendProviderRequest(fetcher, url.toString(), {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  }).then((body) => {
    const failure = smsBodyFailure(body);
    if (failure) {
      throw new Error(`SMS provider rejected the message: ${failure}`);
    }
    return body;
  });
}

/**
 * Some gateways answer HTTP 200 with the failure in the body. Treat only an
 * explicit error marker as a failure — `success`/`ok` false, an error-like
 * `status`, a non-empty `error`/`errors` — so an unknown success shape is never
 * misread as a failure (and resent). Returns the reason, or '' when it is fine.
 */
export function smsBodyFailure(body: unknown): string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return '';
  const record = body as Record<string, unknown>;
  const status = typeof record.status === 'string' ? record.status.trim().toLowerCase() : '';
  const hasError = Boolean(record.error) ||
    (Array.isArray(record.errors) ? record.errors.length > 0 : Boolean(record.errors));

  if (
    record.success === false || record.ok === false ||
    ['error', 'failed', 'fail', 'rejected'].includes(status) || hasError
  ) {
    return JSON.stringify(body).slice(0, 300);
  }

  return '';
}

function hasEmailRecipient(to: EmailPayload['to']): boolean {
  const list = Array.isArray(to) ? to : [to];
  return list.some((address) => String(address || '').trim().length > 0);
}

export function sendEmail(payload: EmailPayload, options: ProviderOptions = {}) {
  // A reservation may have no email (e.g. a walk-in booking staff add at the
  // office). Skip the provider call rather than letting Resend reject an empty
  // recipient — every caller dispatches the SMS independently, so the guest is
  // still reached. Mirrors the `skipped` shape the SMS path already returns.
  if (!hasEmailRecipient(payload.to)) {
    return Promise.resolve({ skipped: true, reason: 'no recipient' });
  }

  const fetcher = options.fetcher || fetch;
  const endpoint = optionalEnv('RESEND_API_URL') || 'https://api.resend.com/emails';
  const apiKey = requiredEnv('RESEND_API_KEY');
  const fromEmail = requiredEnv('RESEND_FROM_EMAIL');
  const from = fromEmail.includes('<') ? fromEmail : `EcoVila <${fromEmail}>`;
  const replyTo = optionalEnv('RESEND_REPLY_TO');

  return sendProviderRequest(fetcher, endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
  });
}

async function sendProviderRequest(fetcher: typeof fetch, endpoint: string, init: RequestInit) {
  const response = await fetcher(endpoint, init);
  const body = await readResponseBody(response);

  if (!response.ok) {
    throw new Error(`Provider request failed with ${response.status}: ${JSON.stringify(body)}`);
  }

  return body;
}

async function readResponseBody(response: Response) {
  const text = await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch (_error) {
    return { body: text };
  }
}
