// @vitest-environment node
import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createApp } from './index.ts';
import request from 'supertest';

const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')) as {
  rewrites: { source: string; destination: string }[];
  crons: { path: string; schedule: string }[];
  functions: Record<string, { maxDuration?: number }>;
};

describe('vercel.json', () => {
  it('SPA rewrite never captures /api/ paths and the API function exists', () => {
    const spa = cfg.rewrites.find((r) => r.destination === '/index.html');
    expect(spa).toBeDefined();
    const re = new RegExp(`^${spa!.source}$`);
    expect(re.test('/api/health')).toBe(false);
    expect(re.test('/api/cron/check-ins')).toBe(false);
    expect(re.test('/safety/plan')).toBe(true);
    expect(cfg.rewrites.some((r) => r.source === '/api/(.*)' && r.destination === '/api')).toBe(true);
    expect(existsSync(new URL('../api/index.ts', import.meta.url))).toBe(true);
    expect(Object.keys(cfg.functions)).toEqual(['api/index.ts']);
    expect(cfg.functions['api/index.ts']?.maxDuration).toBeLessThanOrEqual(60);
  });

  it('every cron path is a mounted route (answers 503/401, not 404)', async () => {
    const app = createApp({ allowedOrigins: [] });
    for (const c of cfg.crons) {
      const res = await request(app).get(c.path);
      expect(res.status).not.toBe(404);
    }
  });
});
