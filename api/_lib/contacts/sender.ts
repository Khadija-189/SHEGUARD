import { getEmailProvider } from '../providers/email.ts';

export type VerificationChannel = 'sms' | 'email';

/** Delivers a Contact_Verification code. `send` resolves true only when the provider accepted the message. */
export interface VerificationSender {
  readonly channel: VerificationChannel;
  send(to: string, code: string): Promise<boolean>;
}

const messageText = (code: string) =>
  `Your SHEGUARD trusted-contact verification code is ${code}. It expires in 10 minutes. If you did not expect this, ignore it.`;

/** Twilio Messages API over plain fetch. Only constructed when all three TWILIO_* variables are set. */
export class TwilioSmsSender implements VerificationSender {
  readonly channel = 'sms' as const;
  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}
  async send(to: string, code: string): Promise<boolean> {
    try {
      const res = await this.fetchImpl(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(this.accountSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ To: to, From: this.from, Body: messageText(code) }).toString(),
          signal: AbortSignal.timeout(10000),
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  }
}

class EmailCodeSender implements VerificationSender {
  readonly channel = 'email' as const;
  async send(to: string, code: string): Promise<boolean> {
    const text = messageText(code);
    const r = await getEmailProvider().send({
      to,
      subject: 'SHEGUARD trusted-contact verification code',
      text,
      html: `<p>${text}</p>`,
    });
    return r.status === 'sent';
  }
}

const overrides: Partial<Record<VerificationChannel, VerificationSender | null>> = {};

/** Test hook: install a sender (or null to force "not configured"); undefined restores env selection. */
export function setVerificationSender(channel: VerificationChannel, sender: VerificationSender | null | undefined): void {
  if (sender === undefined) delete overrides[channel];
  else overrides[channel] = sender;
}

/** Returns a sender for the channel, or null when no provider is configured (never pretends to send). */
export function getVerificationSender(channel: VerificationChannel): VerificationSender | null {
  if (channel in overrides) return overrides[channel] ?? null;
  if (channel === 'email') return getEmailProvider().configured ? new EmailCodeSender() : null;
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_FROM_NUMBER?.trim();
  return sid && token && from ? new TwilioSmsSender(sid, token, from) : null;
}
