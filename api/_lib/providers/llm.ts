/**
 * LLM provider for Girl_AI: an OpenAI-compatible chat-completions adapter.
 * Env: LLM_API_KEY, LLM_MODEL (both required), LLM_BASE_URL (default https://api.openai.com/v1), LLM_PROVIDER
 * (default `openai`; any OpenAI-compatible endpoint works, `none` disables the provider).
 * Failures surface as `LlmError` with a stable code and no provider body, headers or key.
 * Message content, provider bodies and credentials are never logged.
 */
import { withSafetyRules, type ChatMessage } from '../../../server/safetyRules.ts';

export const LLM_TIMEOUT_MS = 30_000;
/** Backoff before the single retry; capped so the retry always fits inside the overall timeout. */
export const LLM_RETRY_DELAY_MS = 500;
const MAX_RETRY_AFTER_SECONDS = 60;
const MIN_ATTEMPT_BUDGET_MS = 1_000;

export type LlmErrorCode = 'not_configured' | 'unavailable' | 'timeout' | 'rate_limited';

/** HTTP status and public error code the API returns for each failure. */
export const LLM_ERROR_HTTP: Readonly<Record<LlmErrorCode, { status: number; error: string }>> = {
  not_configured: { status: 503, error: 'ai_not_configured' },
  unavailable: { status: 502, error: 'ai_unavailable' },
  timeout: { status: 504, error: 'ai_timeout' },
  rate_limited: { status: 429, error: 'ai_rate_limited' },
};

export class LlmError extends Error {
  readonly code: LlmErrorCode;
  /** Only set for `rate_limited`. */
  readonly retryAfterSeconds?: number;
  constructor(code: LlmErrorCode, retryAfterSeconds?: number) {
    super(LLM_ERROR_HTTP[code].error);
    this.name = 'LlmError';
    this.code = code;
    if (retryAfterSeconds !== undefined) this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface CompleteOptions {
  /** Extra context strings (from chat context providers), embedded as delimited data blocks after the Safety_Rules. */
  context?: string[];
}

export interface LlmProvider {
  readonly configured: boolean;
  /** Prepends Safety_Rules and returns the reply text. Throws `LlmError` on any failure. */
  complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string>;
}

export interface LlmConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  provider?: string;
  timeoutMs?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}

/** Reads credentials from server env only. */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  return {
    apiKey: env.LLM_API_KEY || undefined,
    model: env.LLM_MODEL || undefined,
    baseUrl: env.LLM_BASE_URL || undefined,
    provider: env.LLM_PROVIDER || 'openai',
  };
}

/** Used when no provider is configured. Never produces a reply. */
export class NullLlmProvider implements LlmProvider {
  readonly configured = false;
  async complete(_messages: ChatMessage[], _opts?: CompleteOptions): Promise<string> {
    throw new LlmError('not_configured');
  }
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.min(MAX_RETRY_AFTER_SECONDS, Math.ceil(n));
}

export class OpenAiLlmProvider implements LlmProvider {
  readonly configured = true;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly doFetch: typeof fetch;
  constructor(private readonly config: LlmConfig & { apiKey: string; model: string }) {
    this.baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? LLM_TIMEOUT_MS;
    this.retryDelayMs = config.retryDelayMs ?? LLM_RETRY_DELAY_MS;
    this.doFetch = config.fetchImpl ?? fetch;
  }

  async complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string> {
    // One deadline covers both attempts and the backoff, so the total never exceeds timeoutMs.
    const controller = new AbortController();
    const deadline = Date.now() + this.timeoutMs;
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const body = JSON.stringify({ model: this.config.model, messages: withSafetyRules(messages, opts?.context) });
    try {
      let retried = false;
      for (;;) {
        let status: number;
        let res: Response;
        try {
          res = await this.doFetch(`${this.baseUrl}/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.config.apiKey}` },
            body,
            signal: controller.signal,
          });
          status = res.status;
        } catch {
          throw new LlmError(controller.signal.aborted ? 'timeout' : 'unavailable');
        }
        if (res.ok) {
          let data: { choices?: { message?: { content?: unknown } }[] };
          try {
            data = (await res.json()) as typeof data;
          } catch {
            throw new LlmError(controller.signal.aborted ? 'timeout' : 'unavailable');
          }
          const reply = data.choices?.[0]?.message?.content;
          if (typeof reply !== 'string' || reply.length === 0) throw new LlmError('unavailable');
          return reply;
        }
        const retryable = status === 429 || status >= 500;
        const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
        void res.body?.cancel().catch(() => undefined);
        const delay = Math.min(this.retryDelayMs, (retryAfter ?? Infinity) * 1000);
        const fits = deadline - Date.now() - delay >= Math.min(MIN_ATTEMPT_BUDGET_MS, this.timeoutMs / 2);
        if (retryable && !retried && fits) {
          retried = true;
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, delay);
            controller.signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
          });
          if (controller.signal.aborted) throw new LlmError('timeout');
          continue;
        }
        if (status === 429) throw new LlmError('rate_limited', retryAfter ?? 30);
        // 401/403/4xx/5xx: generic, so a bad key or provider detail never reaches the client.
        throw new LlmError('unavailable');
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Picks the provider from env: OpenAI-compatible when key and model are set, otherwise the null provider. */
export function createLlmProvider(config: LlmConfig = configFromEnv()): LlmProvider {
  const provider = (config.provider ?? 'openai').toLowerCase();
  if (provider === 'none' || provider === 'null' || !config.apiKey || !config.model) return new NullLlmProvider();
  return new OpenAiLlmProvider({ ...config, apiKey: config.apiKey, model: config.model });
}
