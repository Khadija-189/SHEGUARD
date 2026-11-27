/** Outcome of an email send attempt. `not_configured` and `failed` mean no email left the server. */
export interface EmailSendResult {
  status: 'sent' | 'not_configured' | 'failed';
  providerMessageId?: string;
}
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export interface EmailProvider {
  /** True when this provider can actually deliver mail. */
  readonly configured: boolean;
  send(message: EmailMessage): Promise<EmailSendResult>;
}
/** Used when no provider is configured. Never pretends to send. */
export class NullEmailProvider implements EmailProvider {
  readonly configured = false;
  async send(_message: EmailMessage): Promise<EmailSendResult> {
    return { status: 'not_configured' };
  }
}
export interface ResendOptions {
  apiKey: string;
  from: string;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}
/** Sends through the Resend REST API (https://resend.com/docs/api-reference/emails/send-email) with plain fetch. */
export class ResendEmailProvider implements EmailProvider {
  readonly configured = true;
  private readonly opts: ResendOptions;
  constructor(opts: ResendOptions) {
    this.opts = opts;
  }
  async send(message: EmailMessage): Promise<EmailSendResult> {
    const { apiKey, from, fetchImpl = fetch, baseUrl = 'https://api.resend.com', timeoutMs = 10000 } = this.opts;
    try {
      const res = await fetchImpl(`${baseUrl}/emails`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text, html: message.html }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return { status: 'failed' };
      const body = (await res.json().catch(() => ({}))) as { id?: unknown };
      return typeof body.id === 'string' ? { status: 'sent', providerMessageId: body.id } : { status: 'sent' };
    } catch {
      return { status: 'failed' };
    }
  }
}
/** Picks Resend when both RESEND_API_KEY and EMAIL_FROM are set, otherwise the null provider. */
export function createEmailProvider(env: NodeJS.ProcessEnv = process.env): EmailProvider {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (apiKey && from) return new ResendEmailProvider({ apiKey, from });
  return new NullEmailProvider();
}
let override: EmailProvider | undefined;
/** Provider for the current environment. Tests may replace it with setEmailProvider(). */
export function getEmailProvider(): EmailProvider {
  return override ?? createEmailProvider();
}
/** Test hook: pass undefined to restore env-based selection. */
export function setEmailProvider(provider: EmailProvider | undefined): void {
  override = provider;
}
