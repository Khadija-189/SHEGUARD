import { getEmailProvider } from '../providers/email.js';
import { getNotificationProvider } from '../providers/notification.js';

export type VerificationChannel = 'sms' | 'email';

/** Delivers a Contact_Verification code. `send` resolves true only when the provider accepted the message. */
export interface VerificationSender {
  readonly channel: VerificationChannel;
  send(to: string, code: string): Promise<boolean>;
}

const messageText = (code: string) =>
  `Your SHEGUARD trusted-contact verification code is ${code}. It expires in 10 minutes. If you did not expect this, ignore it.`;

/** Verification codes go out through the shared notification provider (no duplicate Twilio logic). */
class SmsCodeSender implements VerificationSender {
  readonly channel = 'sms' as const;
  async send(to: string, code: string): Promise<boolean> {
    const r = await getNotificationProvider().send({ to, body: messageText(code) });
    return r.status === 'accepted';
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
  return getNotificationProvider().configured ? new SmsCodeSender() : null;
}
