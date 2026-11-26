import { withSafetyRules, type ChatMessage } from './safetyRules.ts';

export const LLM_TIMEOUT_MS = 30_000;

export interface LlmConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  provider?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface LlmClient {
  isConfigured(): boolean;
  /** Prepends Safety_Rules and returns the reply text. Throws a generic Error on any failure. */
  complete(messages: ChatMessage[]): Promise<string>;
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

/** OpenAI-compatible chat completions adapter. Never logs message content or provider bodies. */
export function createLlmClient(config: LlmConfig = configFromEnv()): LlmClient {
  const baseUrl = (config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? LLM_TIMEOUT_MS;
  const doFetch = config.fetchImpl ?? fetch;
  return {
    isConfigured: () => Boolean(config.apiKey && config.model),
    async complete(messages) {
      if (!config.apiKey || !config.model) throw new Error('llm_not_configured');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await doFetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({ model: config.model, messages: withSafetyRules(messages) }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('llm_error');
        const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
        const reply = data.choices?.[0]?.message?.content;
        if (typeof reply !== 'string' || reply.length === 0) throw new Error('llm_bad_response');
        return reply;
      } catch {
        throw new Error('ai_unavailable');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
