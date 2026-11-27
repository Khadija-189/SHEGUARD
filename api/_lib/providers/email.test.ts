import { describe, expect, it } from 'vitest';
import { createEmailProvider, NullEmailProvider, ResendEmailProvider } from './email.ts';
const msg = { to: 'a@b.co', subject: 's', text: 't', html: '<p>t</p>' };
describe('email providers', () => {
  it('null provider never claims to send', async () => {
    expect(await new NullEmailProvider().send(msg)).toEqual({ status: 'not_configured' });
  });
  it('factory picks by env', () => {
    expect(createEmailProvider({})).toBeInstanceOf(NullEmailProvider);
    expect(createEmailProvider({ RESEND_API_KEY: 'k' })).toBeInstanceOf(NullEmailProvider);
    expect(createEmailProvider({ RESEND_API_KEY: 'k', EMAIL_FROM: 'a@b.co' })).toBeInstanceOf(ResendEmailProvider);
  });
  it('resend provider posts to the REST API and maps results', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const ok = new ResendEmailProvider({
      apiKey: 'k',
      from: 'SHEGUARD <no-reply@x.co>',
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = { url, init };
        return new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(await ok.send(msg)).toEqual({ status: 'sent', providerMessageId: 'msg_1' });
    expect(seen!.url).toBe('https://api.resend.com/emails');
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    const bad = new ResendEmailProvider({ apiKey: 'k', from: 'f', fetchImpl: (async () => new Response('no', { status: 500 })) as unknown as typeof fetch });
    expect((await bad.send(msg)).status).toBe('failed');
    const boom = new ResendEmailProvider({ apiKey: 'k', from: 'f', fetchImpl: (async () => { throw new Error('x'); }) as unknown as typeof fetch });
    expect((await boom.send(msg)).status).toBe('failed');
  });
});
