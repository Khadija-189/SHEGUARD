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
