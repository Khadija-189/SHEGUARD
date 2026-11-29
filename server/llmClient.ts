import type { ChatMessage } from './safetyRules.js';
import {
  configFromEnv,
  createLlmProvider,
  type CompleteOptions,
  type LlmConfig,
} from '../api/_lib/providers/llm.js';

/** The implementation lives in api/_lib/providers/llm.ts; this module keeps the server-side API stable. */
export { configFromEnv, LLM_TIMEOUT_MS, LlmError, type CompleteOptions, type LlmConfig } from '../api/_lib/providers/llm.js';

export interface LlmClient {
  isConfigured(): boolean;
  /** Prepends Safety_Rules and returns the reply text. Throws `LlmError` (with a `code`) on any failure. */
  complete(messages: ChatMessage[], opts?: CompleteOptions): Promise<string>;
}

export function createLlmClient(config: LlmConfig = configFromEnv()): LlmClient {
  const provider = createLlmProvider(config);
  return {
    isConfigured: () => provider.configured,
    complete: (messages, opts) => provider.complete(messages, opts),
  };
}
