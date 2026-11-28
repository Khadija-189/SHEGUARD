// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLlmClient } from './llmClient.ts';
import { createLlmProvider, LlmError, NullLlmProvider, OpenAiLlmProvider } from '../api/_lib/providers/llm.ts';

const KEY = 'sk-secret-key-123';
const PROVIDER_BODY = 'PROVIDER-INTERNAL-DETAIL';
const msgs = [{ role: 'user' as const, content: 'hello' }];
const ok = () => new Response(JSON.stringify({ choices: [{ message: { content: 'hi there' } }] }), { status: 200 });
const fail = (status: number, headers?: Record<string, string>) => new Response(PROVIDER_BODY + KEY, { status, headers });
const make = (fetchImpl: unknown, extra: object = {}) =>
  new OpenAiLlmProvider({ apiKey: KEY, model: 'm', retryDelayMs: 5, fetchImpl: fetchImpl as typeof fetch, ...extra });
async function errOf(p: Promise<unknown>): Promise<LlmError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(LlmError);
    return e as LlmError;
  }
  throw new Error('expected rejection');
}

afterEach(() => vi.restoreAllMocks());

describe('llm provider', () => {
  it('returns the reply and sends bearer auth with the safety prompt first', async () => {
    const f = vi.fn(async () => ok());
    expect(await make(f).complete(msgs)).toBe('hi there');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(init.body as string).messages[0].role).toBe('system');
  });

  it('maps provider 401 to unavailable without leaking the body or key, and does not retry', async () => {
    const f = vi.fn(async () => fail(401));
    const err = await errOf(make(f).complete(msgs));
    expect(err.code).toBe('unavailable');
    expect(f).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(err) + err.message + String(err.stack)).not.toContain(KEY);
    expect(err.message).not.toContain(PROVIDER_BODY);
  });

  it('retries exactly once on 503 and succeeds', async () => {
    const f = vi.fn().mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(ok());
    expect(await make(f).complete(msgs)).toBe('hi there');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('gives up after a single retry on repeated 5xx', async () => {
    const f = vi.fn(async () => fail(500));
    expect((await errOf(make(f).complete(msgs))).code).toBe('unavailable');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('maps a persistent provider 429 to rate_limited with the capped Retry-After', async () => {
    const f = vi.fn(async () => fail(429, { 'retry-after': '500' }));
    const err = await errOf(make(f).complete(msgs));
    expect(err.code).toBe('rate_limited');
    expect(err.retryAfterSeconds).toBe(60);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('times out with an AbortController and reports timeout', async () => {
    const f = vi.fn(
      (_u: unknown, init: RequestInit) =>
        new Promise<Response>((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted')))),
    );
    const started = Date.now();
    const err = await errOf(make(f, { timeoutMs: 50 }).complete(msgs));
    expect(err.code).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('does not retry when the backoff would not fit inside the timeout', async () => {
    const f = vi.fn(async () => fail(503));
    await errOf(make(f, { timeoutMs: 100, retryDelayMs: 500 }).complete(msgs));
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('treats network errors and empty replies as unavailable', async () => {
    const boom = async () => {
      throw new Error(KEY);
    };
    expect((await errOf(make(boom).complete(msgs))).code).toBe('unavailable');
    const empty = async () => new Response(JSON.stringify({ choices: [] }), { status: 200 });
    expect((await errOf(make(empty).complete(msgs))).code).toBe('unavailable');
  });

  it('null provider reports not configured and never replies', async () => {
    const p = new NullLlmProvider();
    expect(p.configured).toBe(false);
    expect((await errOf(p.complete(msgs))).code).toBe('not_configured');
    expect(createLlmProvider({})).toBeInstanceOf(NullLlmProvider);
    expect(createLlmProvider({ apiKey: 'k' })).toBeInstanceOf(NullLlmProvider);
    expect(createLlmProvider({ apiKey: 'k', model: 'm', provider: 'none' })).toBeInstanceOf(NullLlmProvider);
    expect(createLlmProvider({ apiKey: 'k', model: 'm' })).toBeInstanceOf(OpenAiLlmProvider);
  });

  it('server llmClient delegates to the provider', async () => {
    const c = createLlmClient({ apiKey: 'k', model: 'm', fetchImpl: (async () => ok()) as unknown as typeof fetch });
    expect(c.isConfigured()).toBe(true);
    expect(await c.complete(msgs)).toBe('hi there');
    expect(createLlmClient({}).isConfigured()).toBe(false);
  });

  it('never logs the key or provider body', async () => {
    const spies = (['log', 'error', 'warn', 'info'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await errOf(make(async () => fail(401)).complete(msgs));
    for (const s of spies) expect(JSON.stringify(s.mock.calls)).not.toMatch(new RegExp(`${KEY}|${PROVIDER_BODY}`));
  });
});
