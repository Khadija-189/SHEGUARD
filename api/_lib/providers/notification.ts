import { twilioWebhookUrl } from '../notifications/twilioWebhook.js';
/** Outcome of an SMS send attempt. Only `accepted` means the provider took the message; it is NOT proof of delivery. */
export interface NotificationSendResult {
  status: 'accepted' | 'not_configured' | 'failed';
  providerMessageId?: string;
}
export interface NotificationMessage {
  to: string;
  body: string;
}
export interface NotificationProvider {
  /** True when this provider can actually hand messages to a carrier gateway. */
  readonly configured: boolean;
  send(message: NotificationMessage): Promise<NotificationSendResult>;
}
/** Used when no provider is configured. Never pretends to send. */
export class NullNotificationProvider implements NotificationProvider {
  readonly configured = false;
  async send(_message: NotificationMessage): Promise<NotificationSendResult> {
    return { status: 'not_configured' };
  }
}
export interface TwilioOptions {
  accountSid: string;
  authToken: string;
  from: string;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
  /** Public webhook URL; when set, Twilio posts delivery status callbacks to it. */
  statusCallback?: string;
}
/** Twilio Messages API over plain fetch. Never logs the body, the phone number or the token. */
export class TwilioProvider implements NotificationProvider {
  readonly configured = true;
  private readonly opts: TwilioOptions;
  constructor(opts: TwilioOptions) {
    this.opts = opts;
  }
  async send(message: NotificationMessage): Promise<NotificationSendResult> {
    const { accountSid, authToken, from, fetchImpl = fetch, baseUrl = 'https://api.twilio.com', timeoutMs = 10000 } = this.opts;
    try {
      const res = await fetchImpl(`${baseUrl}/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          To: message.to,
          From: from,
          Body: message.body,
          ...(this.opts.statusCallback ? { StatusCallback: this.opts.statusCallback } : {}),
        }).toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return { status: 'failed' };
      const json = (await res.json().catch(() => ({}))) as { sid?: unknown };
      return typeof json.sid === 'string' ? { status: 'accepted', providerMessageId: json.sid } : { status: 'accepted' };
    } catch {
      return { status: 'failed' };
    }
  }
}
/** Picks Twilio when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER are all set, otherwise the null provider. */
export function createNotificationProvider(env: NodeJS.ProcessEnv = process.env): NotificationProvider {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const from = env.TWILIO_FROM_NUMBER?.trim();
  if (accountSid && authToken && from) return new TwilioProvider({ accountSid, authToken, from, statusCallback: twilioWebhookUrl(env) ?? undefined });
  return new NullNotificationProvider();
}
let override: NotificationProvider | null | undefined;
/** Test hook: install a provider; undefined restores env selection. */
export function setNotificationProvider(provider: NotificationProvider | undefined): void {
  override = provider;
}
export function getNotificationProvider(): NotificationProvider {
  return override ?? createNotificationProvider();
}

// ---------------------------------------------------------------------------------------------
// Web Push (guardian alerts)
// ---------------------------------------------------------------------------------------------

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface PushPayload {
  title: string;
  body: string;
  data: {
    mapUrl: string | null;
    time: string;
    eventId: string;
    /** Relative path of the guardian live page (/alert/<token>). */
    alertUrl?: string | null;
    sender?: string;
    delayed?: boolean;
    kind?: 'sos' | 'safe';
  };
}
/**
 * `accepted`: the push service returned 201/202 (it took the message; browsers give no read receipt).
 * `gone`: 404/410, the subscription no longer exists and should be removed. `failed`: anything else.
 */
export interface PushSendResult {
  status: 'accepted' | 'gone' | 'failed' | 'not_configured';
  httpStatus?: number;
}
export interface PushProvider {
  readonly configured: boolean;
  send(target: PushTarget, payload: PushPayload): Promise<PushSendResult>;
}
export class NullPushProvider implements PushProvider {
  readonly configured = false;
  async send(): Promise<PushSendResult> {
    return { status: 'not_configured' };
  }
}
/** Minimal shape of `web-push`'s sendNotification used here, so tests can inject a fake push service. */
export type WebPushSender = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: { vapidDetails: { subject: string; publicKey: string; privateKey: string }; TTL: number; urgency: 'high'; timeout: number },
) => Promise<{ statusCode: number }>;
export interface WebPushOptions {
  subject: string;
  publicKey: string;
  privateKey: string;
  sender?: WebPushSender;
}
/** Hosts of the push services browsers use. Subscriptions elsewhere are refused (the server must not POST to arbitrary URLs). */
const PUSH_HOST_PATTERNS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
  /(^|\.)push\.apple\.com$/,
];
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length > 2048) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.username && !u.password && PUSH_HOST_PATTERNS.some((p) => p.test(u.hostname));
  } catch {
    return false;
  }
}
export class WebPushProvider implements PushProvider {
  readonly configured = true;
  private readonly opts: WebPushOptions;
  constructor(opts: WebPushOptions) {
    this.opts = opts;
  }
  async send(target: PushTarget, payload: PushPayload): Promise<PushSendResult> {
    try {
      const sender: WebPushSender =
        this.opts.sender ?? ((await import('web-push')).sendNotification as unknown as WebPushSender);
      const res = await sender(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload),
        {
          vapidDetails: { subject: this.opts.subject, publicKey: this.opts.publicKey, privateKey: this.opts.privateKey },
          TTL: 3600,
          urgency: 'high',
          timeout: 10000,
        },
      );
      return res.statusCode === 201 || res.statusCode === 202
        ? { status: 'accepted', httpStatus: res.statusCode }
        : { status: 'failed', httpStatus: res.statusCode };
    } catch (err) {
      const code = (err as { statusCode?: unknown }).statusCode;
      if (code === 404 || code === 410) return { status: 'gone', httpStatus: code };
      return { status: 'failed', ...(typeof code === 'number' ? { httpStatus: code } : {}) };
    }
  }
}
export function createPushProvider(env: NodeJS.ProcessEnv = process.env): PushProvider {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || 'mailto:support@sheguard.invalid';
  if (publicKey && privateKey) return new WebPushProvider({ publicKey, privateKey, subject });
  return new NullPushProvider();
}
let pushOverride: PushProvider | undefined;
/** Test hook: install a push provider; undefined restores env selection. */
export function setPushProvider(provider: PushProvider | undefined): void {
  pushOverride = provider;
}
export function getPushProvider(): PushProvider {
  return pushOverride ?? createPushProvider();
}
