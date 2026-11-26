export const MAX_MESSAGES = 50;
export const MAX_CONTENT_LENGTH = 2000;

export interface UserChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ValidationResult =
  | { ok: true; messages: UserChatMessage[] }
  | { ok: false; error: string };

export interface ValidationLimits {
  maxMessages?: number;
  maxContentLength?: number;
}

/**
 * Accepts a payload iff it is `{messages: [...]}` with 1..max messages, each with
 * role 'user' | 'assistant' and string content of length <= max.
 * Error strings never include message content.
 */
export function validateChatPayload(payload: unknown, limits: ValidationLimits = {}): ValidationResult {
  const maxMessages = limits.maxMessages ?? MAX_MESSAGES;
  const maxLen = limits.maxContentLength ?? MAX_CONTENT_LENGTH;
  if (typeof payload !== 'object' || payload === null) return { ok: false, error: 'invalid_payload' };
  const messages = (payload as { messages?: unknown }).messages;
  if (!Array.isArray(messages)) return { ok: false, error: 'messages_must_be_array' };
  if (messages.length === 0) return { ok: false, error: 'messages_empty' };
  if (messages.length > maxMessages) return { ok: false, error: 'too_many_messages' };
  for (const m of messages) {
    if (typeof m !== 'object' || m === null) return { ok: false, error: 'invalid_message' };
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== 'user' && role !== 'assistant') return { ok: false, error: 'invalid_role' };
    if (typeof content !== 'string') return { ok: false, error: 'invalid_content' };
    if (content.length > maxLen) return { ok: false, error: 'content_too_long' };
  }
  return { ok: true, messages: (messages as UserChatMessage[]).map((m) => ({ role: m.role, content: m.content })) };
}
