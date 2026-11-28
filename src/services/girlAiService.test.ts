import { afterEach, describe, expect, it, vi } from 'vitest';
import { fallbackNotice, reasonFromResponse, sendMessage } from './girlAiService';
import { LOCAL_DEMO_LABEL } from './localDemoReplies';

const json = (status: number, b: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers });
function stubFetch(health: Response, chat?: Response) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/health' ? health : chat ?? json(500, {}))));
}
afterEach(() => vi.unstubAllGlobals());

describe('plan limit notice', () => {
  it('maps plan_limit_reached to an honest notice', () => {
    expect(reasonFromResponse(429, 'plan_limit_reached')).toBe('plan_limit');
    expect(fallbackNotice('plan_limit')).toMatch(/Girl AI message limit/i);
  });
});

describe('girlAiService fallback honesty', () => {
  it('uses the real reply when the proxy works', async () => {
    stubFetch(json(200, { configured: true }), json(200, { reply: 'real' }));
    const r = await sendMessage('hello there');
    expect(r).toMatchObject({ source: 'proxy', content: 'real' });
    expect(r.fallbackReason).toBeUndefined();
  });
  it('labels not-configured as local demo', async () => {
    stubFetch(json(200, { configured: false }));
    const r = await sendMessage('hello there');
    expect(r.source).toBe('local-demo');
    expect(r.content).toContain(LOCAL_DEMO_LABEL);
    expect(fallbackNotice(r.fallbackReason)).toBe('AI not configured');
  });
  it('labels provider failures as unavailable', async () => {
    stubFetch(json(200, { configured: true }), json(502, { error: 'ai_unavailable' }));
    const r = await sendMessage('hello there');
    expect(r.source).toBe('local-demo');
    expect(fallbackNotice(r.fallbackReason)).toBe('AI temporarily unavailable, using local demo');
  });
  it('maps 429 to a retry notice from Retry-After', async () => {
    stubFetch(json(200, { configured: true }), json(429, { error: 'rate_limited' }, { 'Retry-After': '12' }));
    const r = await sendMessage('hello there');
    expect(r.source).toBe('local-demo');
    expect(r.content).toContain(LOCAL_DEMO_LABEL);
    expect(fallbackNotice(r.fallbackReason, r.retryAfterSeconds)).toBe('Rate limit reached, try again in 12 seconds');
  });
  it('maps server codes', () => {
    expect(reasonFromResponse(503, 'ai_not_configured')).toBe('not_configured');
    expect(reasonFromResponse(429, 'ai_rate_limited')).toBe('rate_limited');
    expect(reasonFromResponse(504, 'ai_timeout')).toBe('unavailable');
    expect(fallbackNotice(undefined)).toBe('');
  });
});
