// @vitest-environment node
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { attachments, users } from '../db/schema.ts';
import { getApiDb } from '../api/_lib/db.ts';
import { signAttachmentToken, verifyAttachmentToken } from '../api/_lib/incidents/attachmentToken.ts';
import { detectImageType, stripImageMetadata } from '../api/_lib/incidents/imageMeta.ts';
import { LocalDiskStorage, NullStorage, VercelBlobStorage, createStorage } from '../api/_lib/providers/storage.ts';
import { createApp } from './index.ts';

const ORIGIN = 'http://localhost:5173';
const PASSWORD = 'correct horse battery';
const originalEnv = { ...process.env };
let app: ReturnType<typeof createApp>;
let ipCounter = 0;
const nextIp = () => `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;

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
  const send = async (method: 'post' | 'patch' | 'delete', path: string, body?: unknown) =>
    absorb(
      await request(app)
        [method](path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .send((body ?? {}) as object),
    );
  const upload = async (path: string, body: Buffer, type = 'application/octet-stream') =>
    absorb(
      await request(app)
        .post(path)
        .set('X-Forwarded-For', ip)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie())
        .set('x-csrf-token', jar.get('sg_csrf') ?? '')
        .set('Content-Type', type)
        .send(body),
    );
  return {
    upload,
    post: (p: string, b?: unknown) => send('post', p, b),
    patch: (p: string, b?: unknown) => send('patch', p, b),
    del: (p: string) => send('delete', p),
    get: async (p: string) => absorb(await request(app).get(p).set('X-Forwarded-For', ip).set('Cookie', cookie())),
  };
}


const KEY = 'test-signing-key-test-signing-key';
let uploadDir: string;

/** Minimal JPEG with an APP1 Exif segment (containing a fake GPS marker) before the scan. */
function jpegWithExif(): Buffer {
  const exif = Buffer.concat([Buffer.from('Exif\0\0'), Buffer.from('GPSLatitude')]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0]),
    app1,
    Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 9, 0xff, 0xd9]),
  ]);
}
function crc(): Buffer {
  return Buffer.alloc(4);
}
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, crc()]);
}
function png(withText = false): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', Buffer.alloc(13)),
    ...(withText ? [pngChunk('tEXt', Buffer.from('Comment\0secret'))] : []),
    pngChunk('IDAT', Buffer.from([1, 2, 3])),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function webp(withExif = false): Buffer {
  const chunk = (id: string, d: Buffer) => {
    const h = Buffer.alloc(8);
    h.write(id, 0, 'latin1');
    h.writeUInt32LE(d.length, 4);
    return Buffer.concat([h, d, d.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
  };
  const vp8x = Buffer.alloc(10);
  if (withExif) vp8x[0] = 0x08;
  const body = Buffer.concat([
    Buffer.from('WEBP'),
    chunk('VP8X', vp8x),
    chunk('VP8 ', Buffer.from([1, 2, 3, 4])),
    ...(withExif ? [chunk('EXIF', Buffer.from('GPS!'))] : []),
  ]);
  const h = Buffer.alloc(8);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(body.length, 4);
  return Buffer.concat([h, body]);
}

beforeAll(async () => {
  uploadDir = mkdtempSync(path.join(tmpdir(), 'sg-uploads-'));
  process.env.DATABASE_URL = 'pglite://memory';
  process.env.ALLOWED_ORIGINS = ORIGIN;
  process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
  process.env.ATTACHMENT_SIGNING_KEY = KEY;
  process.env.STORAGE_DRIVER = 'local';
  process.env.STORAGE_LOCAL_DIR = uploadDir;
  await getApiDb();
  app = createApp({ allowedOrigins: [ORIGIN] });
}, 90000);
afterAll(() => {
  process.env = originalEnv;
  rmSync(uploadDir, { recursive: true, force: true });
});

const files = () => readdirSync(uploadDir);

async function signup(email: string) {
  const c = await client();
  expect((await c.post('/api/auth/signup', { email, password: PASSWORD })).status).toBe(201);
  return c;
}
async function newIncident(c: Awaited<ReturnType<typeof client>>) {
  const r = await c.post('/api/incidents', { category: 'harassment', occurredAt: '2025-01-01T10:00:00Z', description: 'x' });
  expect(r.status).toBe(201);
  return r.body.incident.id as string;
}

describe('incident attachments API', () => {
  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/incidents/00000000-0000-4000-8000-000000000000/attachments');
    expect(res.status).toBe(401);
  });

  it('uploads, lists, strips metadata, serves via signed URL, and deletes', async () => {
    const c = await signup('att1@example.com');
    const id = await newIncident(c);
    const up = await c.upload(`/api/incidents/${id}/attachments`, jpegWithExif(), 'image/jpeg');
    expect(up.status).toBe(201);
    expect(up.body.metadataWarning).toMatch(/exif/);
    expect(up.body.attachment.metadataStripped).toBe(true);
    expect(up.body.attachment.blobKey).toBeUndefined();
    const attId = up.body.attachment.id as string;

    const list = await c.get(`/api/incidents/${id}/attachments`);
    expect(list.body.attachments).toHaveLength(1);

    const direct = await c.get(`/api/incidents/${id}/attachments/${attId}`);
    expect(direct.status).toBe(200);
    expect(direct.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.from(direct.body).includes(Buffer.from('GPSLatitude'))).toBe(false);

    const link = await c.get(`/api/incidents/${id}/attachments/${attId}/url`);
    expect(link.body.expiresInSeconds).toBe(300);
    const file = await request(app).get(link.body.url as string); // no cookies: token only
    expect(file.status).toBe(200);

    expect((await c.del(`/api/incidents/${id}/attachments/${attId}`)).status).toBe(204);
    expect((await c.get(`/api/incidents/${id}/attachments`)).body.attachments).toHaveLength(0);
  });

  it('rejects non-images by magic bytes even with an image Content-Type', async () => {
    const c = await signup('att2@example.com');
    const id = await newIncident(c);
    const res = await c.upload(`/api/incidents/${id}/attachments`, Buffer.from('<svg onload=alert(1)>'), 'image/png');
    expect(res.status).toBe(415);
  });

  it('rejects oversize files', async () => {
    const c = await signup('att3@example.com');
    const id = await newIncident(c);
    const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024)]);
    expect((await c.upload(`/api/incidents/${id}/attachments`, big, 'image/jpeg')).status).toBe(413);
  });

  it('rejects the 11th attachment', async () => {
    const c = await signup('att4@example.com');
    const id = await newIncident(c);
    for (let i = 0; i < 10; i++) expect((await c.upload(`/api/incidents/${id}/attachments`, png(), 'image/png')).status).toBe(201);
    const res = await c.upload(`/api/incidents/${id}/attachments`, png(), 'image/png');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('attachment_limit_reached');
  });

  it("returns 404 for another user's incident and attachment", async () => {
    const a = await signup('att5a@example.com');
    const b = await signup('att5b@example.com');
    const id = await newIncident(a);
    const attId = (await a.upload(`/api/incidents/${id}/attachments`, png(), 'image/png')).body.attachment.id;
    expect((await b.upload(`/api/incidents/${id}/attachments`, png(), 'image/png')).status).toBe(404);
    expect((await b.get(`/api/incidents/${id}/attachments`)).status).toBe(404);
    expect((await b.get(`/api/incidents/${id}/attachments/${attId}`)).status).toBe(404);
    expect((await b.get(`/api/incidents/${id}/attachments/${attId}/url`)).status).toBe(404);
    expect((await b.del(`/api/incidents/${id}/attachments/${attId}`)).status).toBe(404);
  });

  it('rejects tampered and expired signed tokens', async () => {
    const c = await signup('att6@example.com');
    const id = await newIncident(c);
    const attId = (await c.upload(`/api/incidents/${id}/attachments`, webp(true), 'image/webp')).body.attachment.id as string;
    const base = `/api/incidents/${id}/attachments/${attId}/file`;
    const url = (await c.get(`/api/incidents/${id}/attachments/${attId}/url`)).body.url as string;
    const token = decodeURIComponent(url.split('token=')[1]!);
    const [exp, sig] = token.split('.');
    expect((await request(app).get(`${base}?token=${exp}.${sig!.slice(0, -2)}AA`)).status).toBe(403);
    expect((await request(app).get(`${base}?token=${Number(exp) + 600}.${sig}`)).status).toBe(403);
    expect((await request(app).get(base)).status).toBe(403);
    const db = await getApiDb();
    const [u] = await db.select().from(users).where(eq(users.email, 'att6@example.com'));
    const expired = signAttachmentToken(KEY, attId, u!.id, Date.now() - 6 * 60 * 1000).token;
    expect((await request(app).get(`${base}?token=${encodeURIComponent(expired)}`)).status).toBe(403);
  });

  it('deletes stored files with the incident and with the account', async () => {
    const c = await signup('att7@example.com');
    const id = await newIncident(c);
    await c.upload(`/api/incidents/${id}/attachments`, png(), 'image/png');
    const db = await getApiDb();
    const before = files().length;
    expect((await c.del(`/api/incidents/${id}`)).status).toBe(204);
    expect(files().length).toBe(before - 1);

    const id2 = await newIncident(c);
    await c.upload(`/api/incidents/${id2}/attachments`, png(), 'image/png');
    const mid = files().length;
    expect((await c.post('/api/users/delete', { password: PASSWORD })).status).toBe(200);
    expect(files().length).toBe(mid - 1);
    expect(await db.select().from(attachments)).toBeDefined();
  });

  it('returns 503 storage_not_configured with no storage driver', async () => {
    const c = await signup('att8@example.com');
    const id = await newIncident(c);
    delete process.env.STORAGE_DRIVER;
    delete process.env.BLOB_READ_WRITE_TOKEN;
    try {
      const res = await c.upload(`/api/incidents/${id}/attachments`, png(), 'image/png');
      expect(res.status).toBe(503);
      expect(res.body.error).toBe('storage_not_configured');
    } finally {
      process.env.STORAGE_DRIVER = 'local';
    }
  });
});

describe('storage providers and helpers', () => {
  it('NullStorage never stores', async () => {
    const s = new NullStorage();
    expect(await s.put()).toEqual({ status: 'not_configured' });
    expect(createStorage({} as NodeJS.ProcessEnv)).toBeInstanceOf(NullStorage);
  });
  it('local driver is never selected in production', () => {
    expect(createStorage({ STORAGE_DRIVER: 'local', NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toBeInstanceOf(NullStorage);
    expect(createStorage({ BLOB_READ_WRITE_TOKEN: 't' } as NodeJS.ProcessEnv)).toBeInstanceOf(VercelBlobStorage);
  });
  it('LocalDiskStorage uses random keys and refuses path traversal', async () => {
    const s = new LocalDiskStorage(uploadDir);
    const put = await s.put(Buffer.from('a'), 'image/png', 'png');
    expect(put.status === 'stored' && /^[a-f0-9]{48}\.png$/.test(put.key)).toBe(true);
    expect((await s.get('../../etc/passwd')).status).toBe('not_found');
    expect(await s.delete('../x')).toBe(true);
  });
  it('VercelBlobStorage talks to the REST API with the bearer token', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ url: 'https://x.blob.vercel-storage.com/a-abc.png' }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = new VercelBlobStorage({ token: 'tok', fetchImpl });
    const put = await s.put(Buffer.from('a'), 'image/png', 'png');
    expect(put).toEqual({ status: 'stored', key: 'https://x.blob.vercel-storage.com/a-abc.png' });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(await s.delete(put.status === 'stored' ? put.key : '')).toBe(true);
  });
  it('signed tokens are bound to attachment, user and time', () => {
    const now = 1_700_000_000_000;
    const { token } = signAttachmentToken(KEY, 'a', 'u', now);
    expect(verifyAttachmentToken(KEY, token, 'a', 'u', now + 299_000)).toBe(true);
    expect(verifyAttachmentToken(KEY, token, 'a', 'u', now + 301_000)).toBe(false);
    expect(verifyAttachmentToken(KEY, token, 'b', 'u', now)).toBe(false);
    expect(verifyAttachmentToken(KEY, token, 'a', 'v', now)).toBe(false);
    expect(verifyAttachmentToken('other', token, 'a', 'u', now)).toBe(false);
  });
  it('strips PNG text and WebP EXIF chunks', () => {
    const p = stripImageMetadata(png(true), detectImageType(png(true))!);
    expect(p!.removed).toEqual(['text']);
    expect(p!.data.includes(Buffer.from('secret'))).toBe(false);
    const w = stripImageMetadata(webp(true), 'image/webp');
    expect(w!.removed).toEqual(['exif']);
    expect(w!.data.includes(Buffer.from('GPS!'))).toBe(false);
    expect(w!.data[20]! & 0x08).toBe(0);
    expect(stripImageMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1]), 'image/jpeg')).toBeNull();
  });
});
