// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { NullRoutingProvider, OsrmProvider, createRoutingProvider } from '../api/_lib/providers/routing.ts';
import { resetRoutingRateLimit, routingRouter, validateRouteBody } from '../api/_lib/routing/index.ts';

const req = { from: { lat: 51.5, lng: -0.12 }, to: { lat: 51.6, lng: -0.1 }, profile: 'foot' as const };
const stub = (res: unknown) => vi.fn(async () => res) as unknown as typeof fetch;
const json = (body: unknown, ok = true) => ({ ok, json: async () => body });

describe('OsrmProvider', () => {
  it('returns distance and duration on success (lng,lat order in URL)', async () => {
    const f = stub(json({ code: 'Ok', routes: [{ distance: 1200, duration: 900 }] }));
    const r = await new OsrmProvider({ baseUrl: 'http://osrm/', fetchImpl: f }).route(req);
    expect(r).toEqual({ status: 'ok', distanceMeters: 1200, durationSeconds: 900 });
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toBe(
      'http://osrm/route/v1/foot/-0.12,51.5;-0.1,51.6?overview=false',
    );
  });
  it('maps NoRoute to no_route', async () => {
    const r = await new OsrmProvider({ baseUrl: 'http://osrm', fetchImpl: stub(json({ code: 'NoRoute' }, false)) }).route(req);
    expect(r.status).toBe('no_route');
  });
  it('maps timeouts and errors to failed', async () => {
    const f = vi.fn(async () => { throw new DOMException('t', 'TimeoutError'); }) as unknown as typeof fetch;
    expect((await new OsrmProvider({ baseUrl: 'http://osrm', fetchImpl: f }).route(req)).status).toBe('failed');
    expect((await new OsrmProvider({ baseUrl: 'http://osrm', fetchImpl: stub(json({}, false)) }).route(req)).status).toBe('failed');
  });
  it('Null provider and factory report not_configured', async () => {
    expect(await new NullRoutingProvider().route(req)).toEqual({ status: 'not_configured' });
    expect(createRoutingProvider({} as NodeJS.ProcessEnv).configured).toBe(false);
    expect(createRoutingProvider({ ROUTING_BASE_URL: 'http://x' } as unknown as NodeJS.ProcessEnv).configured).toBe(true);
  });
});

describe('validateRouteBody / POST /api/routing/route', () => {
  beforeEach(() => resetRoutingRateLimit());
  it('validates coordinates and profile', () => {
    expect(validateRouteBody(req).ok).toBe(true);
    expect(validateRouteBody({ ...req, profile: 'boat' }).ok).toBe(false);
    expect(validateRouteBody({ ...req, from: { lat: 91, lng: 0 } }).ok).toBe(false);
    expect(validateRouteBody({ ...req, to: { lat: '1', lng: 0 } }).ok).toBe(false);
    expect(validateRouteBody(undefined).ok).toBe(false);
  });
  const app = () =>
    express().use(express.json()).use('/api/routing', routingRouter(() => new NullRoutingProvider()));
  it('returns not_configured with the null provider and 400 on bad input', async () => {
    const ok = await request(app()).post('/api/routing/route').send(req);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ status: 'not_configured' });
    expect((await request(app()).post('/api/routing/route').send({})).status).toBe(400);
  });
  it('rate limits after 30 requests per minute', async () => {
    const a = app();
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await request(a).post('/api/routing/route').send(req)).status;
    expect(last).toBe(429);
  });
});
