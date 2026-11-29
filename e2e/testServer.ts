/**
 * Same-origin test server for the e2e suite: the real Express API (embedded PGlite in a fresh temp dir)
 * plus the built `dist/` bundle. Secrets are random per run; no LLM, SMS or vision provider is configured.
 */
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import express from 'express';

const port = Number(process.env.E2E_PORT) || 4391;
const origin = `http://localhost:${port}`;
const dataDir = mkdtempSync(join(tmpdir(), 'sheguard-e2e-'));

for (const k of ['LLM_API_KEY', 'LLM_MODEL', 'LLM_BASE_URL', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM', 'VISION_API_KEY', 'VISION_PROVIDER']) {
  delete process.env[k];
}
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = `pglite://${dataDir}`;
process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
process.env.SESSION_SECRET = randomBytes(32).toString('hex');
process.env.ALLOWED_ORIGINS = origin;
process.env.SITE_URL = origin;

const { createApp } = await import('../server/index.js');
// Open PGlite and apply migrations up front so the first request is not an ~18 s cold start.
const { getApiDb } = await import('../api/_lib/db.js');
await getApiDb();
const dist = process.env.E2E_DIST ? resolve(process.env.E2E_DIST) : resolve(import.meta.dirname, '..', 'dist');
const app = express();
app.use(createApp({ allowedOrigins: [origin] }));
app.use(express.static(dist, { extensions: ['html'], setHeaders: (res, p) => {
  if (p.endsWith('sw.js')) res.setHeader('Service-Worker-Allowed', '/');
} }));
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'not_found' });
    return;
  }
  res.sendFile(join(dist, 'index.html'));
});

const server = app.listen(port, '127.0.0.1', () => {
  console.log(`e2e server on ${origin}`);
});
function shutdown(): void {
  server.close();
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* best effort */
  }
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
