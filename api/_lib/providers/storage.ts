import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Result of a storage operation. `not_configured` and `failed` mean nothing was stored/read. */
export type StoragePutResult = { status: 'stored'; key: string } | { status: 'not_configured' } | { status: 'failed' };
export type StorageGetResult =
  | { status: 'ok'; data: Buffer; contentType?: string }
  | { status: 'not_found' }
  | { status: 'not_configured' }
  | { status: 'failed' };

export interface BlobStorage {
  /** Driver name: 'vercel-blob' | 'local' | 'none'. */
  readonly name: string;
  readonly configured: boolean;
  /** Stores `data` under a driver-chosen random key. `ext` is a safe extension such as "jpg". */
  put(data: Buffer, contentType: string, ext: string): Promise<StoragePutResult>;
  get(key: string): Promise<StorageGetResult>;
  /** Deletes a blob. Resolves true when it is gone (including when it never existed). */
  delete(key: string): Promise<boolean>;
}

/** Used when no storage is configured. Never pretends to store. */
export class NullStorage implements BlobStorage {
  readonly name = 'none';
  readonly configured = false;
  async put(): Promise<StoragePutResult> {
    return { status: 'not_configured' };
  }
  async get(): Promise<StorageGetResult> {
    return { status: 'not_configured' };
  }
  async delete(): Promise<boolean> {
    return false;
  }
}

const SAFE_EXT = /^[a-z0-9]{1,5}$/;
const LOCAL_KEY = /^[a-f0-9]{48}\.[a-z0-9]{1,5}$/;

/** Development/test only: files under .data/uploads. Never selected in production. */
export class LocalDiskStorage implements BlobStorage {
  readonly name = 'local';
  readonly configured = true;
  constructor(private readonly dir: string = path.resolve(process.cwd(), '.data/uploads')) {}
  private fileFor(key: string): string | null {
    if (!LOCAL_KEY.test(key)) return null;
    const full = path.resolve(this.dir, key);
    return path.dirname(full) === this.dir ? full : null;
  }
  async put(data: Buffer, _contentType: string, ext: string): Promise<StoragePutResult> {
    if (!SAFE_EXT.test(ext)) return { status: 'failed' };
    const key = `${randomBytes(24).toString('hex')}.${ext}`;
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(this.fileFor(key)!, data, { mode: 0o600 });
      return { status: 'stored', key };
    } catch {
      return { status: 'failed' };
    }
  }
  async get(key: string): Promise<StorageGetResult> {
    const file = this.fileFor(key);
    if (!file) return { status: 'not_found' };
    try {
      return { status: 'ok', data: await readFile(file) };
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === 'ENOENT' ? { status: 'not_found' } : { status: 'failed' };
    }
  }
  async delete(key: string): Promise<boolean> {
    const file = this.fileFor(key);
    if (!file) return true;
    try {
      await rm(file, { force: true });
      return true;
    } catch {
      return false;
    }
  }
}

export interface VercelBlobOptions {
  token: string;
  fetchImpl?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * Vercel Blob through its REST API with plain fetch (no SDK). Objects are written to a PRIVATE store
 * under a random pathname; the returned blob URL is kept as our key and is only ever fetched
 * server-side with the read-write token. Clients never receive it.
 */
export class VercelBlobStorage implements BlobStorage {
  readonly name = 'vercel-blob';
  readonly configured = true;
  constructor(private readonly opts: VercelBlobOptions) {}
  private get f() {
    return this.opts.fetchImpl ?? fetch;
  }
  private get base() {
    return this.opts.baseUrl ?? 'https://blob.vercel-storage.com';
  }
  private headers(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.opts.token}`, 'x-api-version': '7', ...extra };
  }
  async put(data: Buffer, contentType: string, ext: string): Promise<StoragePutResult> {
    if (!SAFE_EXT.test(ext)) return { status: 'failed' };
    const pathname = `attachments/${randomBytes(24).toString('hex')}.${ext}`;
    try {
      const res = await this.f(`${this.base}/${pathname}`, {
        method: 'PUT',
        headers: this.headers({
          'x-content-type': contentType,
          'x-add-random-suffix': '1',
          'x-vercel-blob-access': 'private',
        }),
        body: new Uint8Array(data),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 20000),
      });
      if (!res.ok) return { status: 'failed' };
      const body = (await res.json().catch(() => ({}))) as { url?: unknown };
      return typeof body.url === 'string' ? { status: 'stored', key: body.url } : { status: 'failed' };
    } catch {
      return { status: 'failed' };
    }
  }
  async get(key: string): Promise<StorageGetResult> {
    if (!key.startsWith('https://')) return { status: 'not_found' };
    try {
      const res = await this.f(key, { headers: this.headers(), signal: AbortSignal.timeout(this.opts.timeoutMs ?? 20000) });
      if (res.status === 404) return { status: 'not_found' };
      if (!res.ok) return { status: 'failed' };
      return {
        status: 'ok',
        data: Buffer.from(await res.arrayBuffer()),
        contentType: res.headers.get('content-type') ?? undefined,
      };
    } catch {
      return { status: 'failed' };
    }
  }
  async delete(key: string): Promise<boolean> {
    if (!key.startsWith('https://')) return true;
    try {
      const res = await this.f(`${this.base}/delete`, {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ urls: [key] }),
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? 20000),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}

/**
 * STORAGE_DRIVER=local (and NODE_ENV!=='production') selects LocalDiskStorage; otherwise Vercel Blob
 * when BLOB_READ_WRITE_TOKEN is set; otherwise NullStorage. Resolved per call so tests can switch env.
 */
export function createStorage(env: NodeJS.ProcessEnv = process.env): BlobStorage {
  if (env.STORAGE_DRIVER === 'local' && env.NODE_ENV !== 'production') return new LocalDiskStorage(env.STORAGE_LOCAL_DIR ? path.resolve(env.STORAGE_LOCAL_DIR) : undefined);
  const token = env.BLOB_READ_WRITE_TOKEN?.trim();
  if (token) return new VercelBlobStorage({ token });
  return new NullStorage();
}
