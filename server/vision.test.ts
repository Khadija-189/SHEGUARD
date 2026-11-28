// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { getApiDb } from '../api/_lib/db.ts';
import { MAX_VISION_BYTES } from '../api/_lib/vision/analyze.ts';
import {
  NullVisionProvider,
  OpenAiCompatibleVisionProvider,
  createVisionProvider,
  type VisionProvider,
  type VisionRequest,
  type VisionResult,
} from '../api/_lib/providers/vision.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let ipCounter = 0;
const nextIp = () => `10.77.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

class FakeVision implements VisionProvider {
  configured = true;
  calls: VisionRequest[] = [];
  result: VisionResult = { status: 'ok', analysis: 'A photo of a street.' };
  async analyze(req: VisionRequest): Promise<VisionResult> {
    this.calls.push(req);
    return this.result;
  }
}
const fake = new FakeVision();
let provider: VisionProvider = fake;
let app: ReturnType<typeof createApp>;
let uploadDir: string;

async function client() {
  const ip = nextIp();
  const jar = new Map<string, string>();
  const absorb = (res: request.Response) => {
    const sc = res.headers['set-cookie'] as unknown as string[] | string | undefined;
    for (const c of Array.isArray(sc) ? sc : sc ? [sc] : []) {
      const [pair] = c.split(';');
      const i = pair!.indexOf('=');
      const val = pair!.slice(i + 1);
      if (/Max-Age=0/i.test(c) || val === '') jar.delete(pair!.slice(0, i));
      else jar.set(pair!.slice(0, i), val);
    }
    return res;
  };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  absorb(await request(app).get('/api/auth/csrf').set('X-Forwarded-For', ip));
  const base = (method: 'post' | 'put', p: string, csrf = true) => {
    const r = request(app)[method](p).set('X-Forwarded-For', ip).set('Origin', ORIGIN).set('Cookie', cookie());
    return csrf ? r.set('x-csrf-token', jar.get('sg_csrf') ?? '') : r;
  };
  return {
    json: async (method: 'post' | 'put', p: string, body: object) => absorb(await base(method, p).send(body)),
    analyze: async (img: Buffer, opts: { type?: string; question?: string; csrf?: boolean } = {}) => {
      let r = base('post', '/api/vision/analyze', opts.csrf !== false).set('Content-Type', opts.type ?? 'application/octet-stream');
      if (opts.question !== undefined) r = r.set('X-Vision-Question', encodeURIComponent(opts.question));
      return absorb(await r.send(img));
    },
  };
}
type C = Awaited<ReturnType<typeof client>>;
async function signup(email: string, consent: boolean): Promise<C> {
  const c = await client();
  expect((await c.json('post', '/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  if (consent) {
    const r = await c.json('put', '/api/users/consents', { purpose: 'image_analysis', state: 'granted', policyVersion: '2025-01' });
    expect(r.status).toBe(200);
  }
  return c;
}

const GPS = 'GPSLatitude';
function jpegWithExif(): Buffer {
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from(GPS)]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]),
    app1,
    Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 9, 0xff, 0xd9]),
  ]);
}

const COUNTED = ['attachments', 'messages', 'conversations', 'incidents', 'ai_memory', 'cycle_records'];
async function rowCounts(): Promise<Record<string, number>> {
  const db = await getApiDb();
  const out: Record<string, number> = {};
  for (const t of COUNTED) {
    const r = (await db.execute(sql.raw(`select count(*)::int as n from ${t}`))) as unknown as { rows?: { n: number }[] } | { n: number }[];
    const rows = Array.isArray(r) ? r : (r.rows ?? []);
    out[t] = rows[0]!.n;
  }
  return out;
}

beforeAll(async () => {
  uploadDir = mkdtempSync(path.join(tmpdir(), 'sg-vision-'));
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  process.env.STORAGE_DRIVER = 'local';
  process.env.STORAGE_LOCAL_DIR = uploadDir;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN], vision: { get configured() { return provider.configured; }, analyze: (r) => provider.analyze(r) } });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
  rmSync(uploadDir, { recursive: true, force: true });
});

describe('POST /api/vision/analyze', () => {
  it('401 without a session', async () => {
    const c = await client();
    expect((await c.analyze(jpegWithExif())).status).toBe(401);
  });

  it('403 csrf_failed without the CSRF header', async () => {
    const c = await signup('v-csrf@example.com', true);
    const res = await c.analyze(jpegWithExif(), { csrf: false });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('csrf_failed');
  });

  it('403 consent_required without granted consent, and after revocation', async () => {
    const c = await signup('v-noconsent@example.com', false);
    const before = fake.calls.length;
    const res = await c.analyze(jpegWithExif());
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('consent_required');
    await c.json('put', '/api/users/consents', { purpose: 'image_analysis', state: 'granted', policyVersion: '2025-01' });
    expect((await c.analyze(jpegWithExif())).status).toBe(200);
    await c.json('put', '/api/users/consents', { purpose: 'image_analysis', state: 'revoked', policyVersion: '2025-01' });
    expect((await c.analyze(jpegWithExif())).status).toBe(403);
    expect(fake.calls.length).toBe(before + 1);
  });

  it('415 for wrong magic bytes even with an image content type', async () => {
    const c = await signup('v-415@example.com', true);
    const before = fake.calls.length;
    const res = await c.analyze(Buffer.from('GIF89a not allowed, plain text'), { type: 'image/jpeg' });
    expect(res.status).toBe(415);
    expect(fake.calls.length).toBe(before);
  });

  it('413 for bodies over 4 MB', async () => {
    const c = await signup('v-413@example.com', true);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(MAX_VISION_BYTES)]);
    const res = await c.analyze(big, { type: 'image/jpeg' });
    expect(res.status).toBe(413);
  });

  it('400 for an invalid question', async () => {
    const c = await signup('v-q@example.com', true);
    expect((await c.analyze(jpegWithExif(), { question: 'x'.repeat(501) })).status).toBe(400);
  });

  it('503 vision_not_configured with the null provider, and never fabricates an analysis', async () => {
    const c = await signup('v-503@example.com', true);
    provider = new NullVisionProvider();
    try {
      const res = await c.analyze(jpegWithExif());
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ error: 'vision_not_configured' });
    } finally {
      provider = fake;
    }
  });

  it('502 vision_failed when the provider fails', async () => {
    const c = await signup('v-502@example.com', true);
    fake.result = { status: 'failed' };
    try {
      const res = await c.analyze(jpegWithExif());
      expect(res.status).toBe(502);
      expect(res.body.analysis).toBeUndefined();
    } finally {
      fake.result = { status: 'ok', analysis: 'A photo of a street.' };
    }
  });

  it('returns the analysis, strips metadata before the provider, and stores nothing', async () => {
    const c = await signup('v-ok@example.com', true);
    const before = await rowCounts();
    const calls = fake.calls.length;
    const input = jpegWithExif();
    expect(input.includes(GPS)).toBe(true);
    const res = await c.analyze(input, { question: 'What is this? ünï' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ analysis: 'A photo of a street.' });
    expect(fake.calls.length).toBe(calls + 1);
    const seen = fake.calls.at(-1)!;
    expect(seen.mimeType).toBe('image/jpeg');
    expect(seen.question).toBe('What is this? ünï');
    expect(seen.image.includes(GPS)).toBe(false);
    expect(seen.image.length).toBeLessThan(input.length);
    expect(await rowCounts()).toEqual(before);
    expect(readdirSync(uploadDir)).toEqual([]);
  });
});

describe('providers/vision', () => {
  it('createVisionProvider is null without VISION_API_KEY and ignores LLM_* variables', () => {
    expect(createVisionProvider({ LLM_API_KEY: 'k', LLM_MODEL: 'm' }).configured).toBe(false);
    expect(createVisionProvider({ VISION_API_KEY: 'k' }).configured).toBe(true);
  });

  it('OpenAI-compatible provider sends an image_url data URL and returns the text', async () => {
    let seen: { url: string; body: any; auth: string } | undefined;
    const p = new OpenAiCompatibleVisionProvider({
      apiKey: 'secret',
      model: 'vm',
      baseUrl: 'https://vision.example/v1/',
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen = { url, body: JSON.parse(init.body as string), auth: (init.headers as Record<string, string>).Authorization! };
        return new Response(JSON.stringify({ choices: [{ message: { content: ' A cat. ' } }] }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    const out = await p.analyze({ image: Buffer.from([1, 2, 3]), mimeType: 'image/png', question: 'what?' });
    expect(out).toEqual({ status: 'ok', analysis: 'A cat.' });
    expect(seen!.url).toBe('https://vision.example/v1/chat/completions');
    expect(seen!.auth).toBe('Bearer secret');
    expect(seen!.body.model).toBe('vm');
    expect(seen!.body.messages[0].content).toMatch(/Do not identify/);
    expect(seen!.body.messages[1].content[1].image_url.url).toBe(`data:image/png;base64,${Buffer.from([1, 2, 3]).toString('base64')}`);
  });

  it('returns failed on HTTP errors, empty replies and network errors', async () => {
    const mk = (f: () => Promise<Response>) =>
      new OpenAiCompatibleVisionProvider({ apiKey: 'k', model: 'm', fetchImpl: f as unknown as typeof fetch });
    const img = { image: Buffer.from([1]), mimeType: 'image/png' as const };
    expect(await mk(async () => new Response('{}', { status: 500 })).analyze(img)).toEqual({ status: 'failed' });
    expect(await mk(async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })).analyze(img)).toEqual({ status: 'failed' });
    expect(await mk(async () => { throw new Error('boom'); }).analyze(img)).toEqual({ status: 'failed' });
  });
});
