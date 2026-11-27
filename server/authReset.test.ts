// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { auditLogs, emailVerificationTokens, passwordResetTokens, sessions, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { setEmailProvider, type EmailMessage, type EmailProvider } from '../api/_lib/providers/email.ts';
import { createApp } from './index.ts';
const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const NEW_PASSWORD = 'a brand new passphrase';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.7.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
class FakeProvider implements EmailProvider {
  configured = true;
  sent: EmailMessage[] = [];
  async send(m: EmailMessage) {
    this.sent.push(m);
    return { status: 'sent' as const, providerMessageId: 'fake-1' };
  }
}
const fake = new FakeProvider();
const tokenFrom = (m: EmailMessage | undefined) => /token=([^\s"&]+)/.exec(m?.text ?? '')?.[1] ?? '';
function cookiesOf(res: request.Response): string[] {
  const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  return Array.isArray(sc) ? sc : sc ? [sc] : [];
}
async function client(ip = nextIp()) {
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    for (const c of cookiesOf(res)) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i);
      const val = pair!.slice(i + 1);
      if (/Max-Age=0/i.test(c) || val === '') jar.delete(name);
      else jar.set(name, val);
    }
    return res;
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const post = async (path: string, body: unknown) =>
    absorb(
      await request(app)
        .post(path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send(body as object),
    );
  const get = async (path: string) => absorb(await request(app).get(path).set('X-Forwarded-For', ip).set('Cookie', cookie()));
  return { post, get };
}
async function signedUp(email: string) {
  const c = await client();
  const res = await c.post('/api/auth/signup', { email, password: PASSWORD });
  expect(res.status).toBe(201);
  return c;
}
beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.SITE_URL = 'https://app.example.test';
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 120000);
afterEach(() => {
  setEmailProvider(undefined);
  fake.sent = [];
});
afterAll(() => {
  setEmailProvider(undefined);
  process.env = originalEnv;
});
describe('password reset', () => {
  it('sends a hashed, single-use, 60-minute token and resets the password, revoking sessions', async () => {
    setEmailProvider(fake);
    const logged = await signedUp('reset1@example.com');
    expect((await logged.get('/api/auth/me')).status).toBe(200);
    const c = await client();
    const res = await c.post('/api/auth/request-reset', { email: 'Reset1@Example.com' });
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]!.to).toBe('reset1@example.com');
    expect(fake.sent[0]!.text).toContain('https://app.example.test/reset-password?token=');
    const token = tokenFrom(fake.sent[0]);
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'reset1@example.com'));
    const rows = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.userId, u!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toBe(token);
    expect(JSON.stringify(rows)).not.toContain(token);
    const ttl = rows[0]!.expiresAt.getTime() - Date.now();
    expect(ttl).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(ttl).toBeGreaterThan(59 * 60 * 1000);
    const done = await c.post('/api/auth/reset', { token, password: NEW_PASSWORD });
    expect(done.status).toBe(200);
    expect(await db.select().from(sessions).where(eq(sessions.userId, u!.id))).toHaveLength(0);
    expect((await logged.get('/api/auth/me')).status).toBe(401);
    expect((await (await client()).post('/api/auth/login', { email: 'reset1@example.com', password: PASSWORD })).status).toBe(401);
    expect((await (await client()).post('/api/auth/login', { email: 'reset1@example.com', password: NEW_PASSWORD })).status).toBe(200);
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.actorId, u!.id));
    expect(audit.some((a) => a.action === 'auth.password_reset' && a.result.startsWith('success'))).toBe(true);
  });
  it('rejects a reused token', async () => {
    setEmailProvider(fake);
    await signedUp('reset2@example.com');
    const c = await client();
    await c.post('/api/auth/request-reset', { email: 'reset2@example.com' });
    const token = tokenFrom(fake.sent[0]);
    expect((await c.post('/api/auth/reset', { token, password: NEW_PASSWORD })).status).toBe(200);
    const again = await c.post('/api/auth/reset', { token, password: 'another passphrase 1' });
    expect(again.status).toBe(400);
    expect(again.body).toEqual({ error: 'invalid_token' });
  });
  it('rejects an expired token and a wrong token, and a short password', async () => {
    setEmailProvider(fake);
    await signedUp('reset3@example.com');
    const c = await client();
    await c.post('/api/auth/request-reset', { email: 'reset3@example.com' });
    const token = tokenFrom(fake.sent[0]);
    const db = await getApiDb();
    expect((await c.post('/api/auth/reset', { token: 'x'.repeat(43), password: NEW_PASSWORD })).status).toBe(400);
    expect((await c.post('/api/auth/reset', { token, password: 'short' })).status).toBe(400);
    await db.update(passwordResetTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    const res = await c.post('/api/auth/reset', { token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid_token' });
  });
  it('returns the same response for known and unknown emails', async () => {
    setEmailProvider(fake);
    await signedUp('reset4@example.com');
    const a = await (await client()).post('/api/auth/request-reset', { email: 'reset4@example.com' });
    const b = await (await client()).post('/api/auth/request-reset', { email: 'nobody-here@example.com' });
    expect(a.status).toBe(b.status);
    expect(a.body).toEqual(b.body);
    expect(fake.sent).toHaveLength(1);
  });
  it('without a provider: same generic response, nothing claimed as sent, audited as email_not_configured', async () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    await signedUp('reset5@example.com');
    const a = await (await client()).post('/api/auth/request-reset', { email: 'reset5@example.com' });
    const b = await (await client()).post('/api/auth/request-reset', { email: 'ghost@example.com' });
    expect(a.status).toBe(200);
    expect(a.body).toEqual(b.body);
    expect(JSON.stringify(a.body)).not.toMatch(/email_not_configured|sent to/);
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'reset5@example.com'));
    const audit = await db.select().from(auditLogs).where(eq(auditLogs.actorId, u!.id));
    expect(audit.some((x) => x.action === 'auth.password_reset_request' && (x.metadata as { reason?: string } | null)?.reason === 'email_not_configured')).toBe(true);
  });
  it('rate limits reset requests per client', async () => {
    const c = await client();
    const codes: number[] = [];
    for (let i = 0; i < 5; i++) codes.push((await c.post('/api/auth/request-reset', { email: 'x@example.com' })).status);
    expect(codes.slice(0, 3)).toEqual([200, 200, 200]);
    expect(codes[4]).toBe(429);
  });
});
describe('email verification', () => {
  it('requires a session', async () => {
    const res = await (await client()).post('/api/auth/request-verification', {});
    expect(res.status).toBe(401);
  });
  it('sends a verification email, then verify-email sets email_verified_at once', async () => {
    setEmailProvider(fake);
    const c = await signedUp('verify1@example.com');
    const res = await c.post('/api/auth/request-verification', {});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, emailSent: true });
    const token = tokenFrom(fake.sent[0]);
    expect(fake.sent[0]!.text).toContain('/verify-email?token=');
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'verify1@example.com'));
    const stored = await db.select().from(emailVerificationTokens).where(eq(emailVerificationTokens.userId, u!.id));
    expect(stored[0]!.tokenHash).not.toBe(token);
    expect((await c.post('/api/auth/verify-email', { token: 'y'.repeat(43) })).status).toBe(400);
    expect((await c.post('/api/auth/verify-email', { token })).status).toBe(200);
    const [after] = await db.select().from(users).where(eq(users.id, u!.id));
    expect(after!.emailVerifiedAt).toBeInstanceOf(Date);
    expect((await c.post('/api/auth/verify-email', { token })).status).toBe(400);
    expect((await c.get('/api/auth/me')).body.user.emailVerified).toBe(true);
  });
  it('rejects an expired verification token', async () => {
    setEmailProvider(fake);
    const c = await signedUp('verify2@example.com');
    await c.post('/api/auth/request-verification', {});
    const token = tokenFrom(fake.sent[0]);
    const db = await getApiDb();
    await db.update(emailVerificationTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await c.post('/api/auth/verify-email', { token })).status).toBe(400);
  });
  it('reports email_not_configured honestly without a provider', async () => {
    const c = await signedUp('verify3@example.com');
    const res = await c.post('/api/auth/request-verification', {});
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'email_not_configured' });
  });
});
