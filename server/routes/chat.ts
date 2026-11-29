import { Router, type Request } from 'express';
import type { LlmClient } from '../llmClient.js';
import { validateChatPayload } from '../validation.js';
import { LLM_ERROR_HTTP, LlmError } from '../../api/_lib/providers/llm.js';
import { consume, rateLimit, type RateLimitPreset } from '../../api/_lib/rateLimit.js';
import { getApiDb, isDatabaseConfigured } from '../../api/_lib/db.js';
import { getPlanLimits, nextUtcReset, refundAiMessage, tryConsumeAiMessage } from '../../api/_lib/plans/usage.js';
import {
  collectChatContext,
  optionalSessionUser,
  parseChatExtras,
  persistExchange,
  planPersistence,
} from '../../api/_lib/conversations/chatPersistence.js';

/** Per-user Girl_AI limits for signed-in users (anonymous users keep the per-IP `chat` preset). */
export const CHAT_USER_LIMITS: Readonly<Record<'chat_user_minute' | 'chat_user_hour', RateLimitPreset>> = {
  chat_user_minute: { limit: 20, windowSeconds: 60 },
  chat_user_hour: { limit: 30, windowSeconds: 3600 },
};

/** Returns seconds to wait when the caller is over a limit, otherwise 0. Skipped when no database is configured. */
async function chatRetryAfter(req: Request, userId: string | null): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  if (!userId) {
    const r = await rateLimit(req, 'chat');
    return r.allowed ? 0 : r.retryAfterSeconds;
  }
  for (const [route, preset] of Object.entries(CHAT_USER_LIMITS)) {
    const r = await consume(route, userId, preset);
    if (!r.allowed) return r.retryAfterSeconds;
  }
  return 0;
}

/**
 * POST /api/chat
 * Body: `{messages}` plus optional `conversationId` (uuid) or `save: true` to save the exchange to the account.
 * 400 invalid payload, 429 `rate_limited` (per-user 20/min and 30/hour when signed in, per-IP otherwise; with Retry-After),
 * 429 `ai_rate_limited` (provider limit), 503 `ai_not_configured`, 502 `ai_unavailable`, 504 `ai_timeout`.
 * Anonymous requests behave exactly as before and persist nothing. Saving happens only for a signed-in user who
 * opted in via the `conversation_history` consent; the reply is returned even if saving fails (`saved:false`).
 * Never logs or returns message content, provider bodies, or credentials.
 */
export function chatRouter(llm: LlmClient): Router {
  const router = Router();
  router.post('/chat', async (req, res) => {
    const result = validateChatPayload(req.body);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const extras = parseChatExtras(req.body);
    if (!extras) {
      res.status(400).json({ error: 'invalid_payload' });
      return;
    }
    if (!llm.isConfigured()) {
      res.status(503).json({ error: 'ai_not_configured' });
      return;
    }
    const session = await optionalSessionUser(req);
    try {
      const retryAfter = await chatRetryAfter(req, session?.user.id ?? null);
      if (retryAfter > 0) {
        res.set('Retry-After', String(retryAfter)).status(429).json({ error: 'rate_limited', retryAfterSeconds: retryAfter });
        return;
      }
    } catch {
      res.status(500).json({ error: 'internal_error' });
      return;
    }
    let plan;
    try {
      plan = await planPersistence(req, res, extras, session);
    } catch {
      res.status(500).json({ error: 'internal_error' });
      return;
    }
    if (plan === 'responded') return;
    // Plan daily limit: only for signed-in users, counted just before a real LLM call.
    let counted: { userId: string } | null = null;
    if (session && isDatabaseConfigured()) {
      try {
        const db = await getApiDb();
        const limits = await getPlanLimits(db, session.user.id);
        if (!(await tryConsumeAiMessage(db, session.user.id, limits.girlAiDailyLimit))) {
          res.status(429).json({ error: 'plan_limit_reached', limit: limits.girlAiDailyLimit, resetsAt: nextUtcReset() });
          return;
        }
        counted = { userId: session.user.id };
      } catch {
        res.status(500).json({ error: 'internal_error' });
        return;
      }
    }
    try {
      const context = session ? await collectChatContext(session) : [];
      const reply = await llm.complete(result.messages, context.length ? { context } : undefined);
      if (!extras.save) {
        res.json({ reply });
        return;
      }
      if (plan.kind !== 'save') {
        res.json({ reply, saved: false, reason: plan.reason });
        return;
      }
      const last = result.messages[result.messages.length - 1];
      try {
        const conversationId = await persistExchange(plan, last?.role === 'user' ? last.content : null, reply);
        res.json({ reply, saved: true, conversationId });
      } catch {
        res.json({ reply, saved: false, reason: 'save_failed' });
      }
    } catch (err) {
      if (counted) await getApiDb().then((db) => refundAiMessage(db, counted!.userId)).catch(() => undefined);
      const code = err instanceof LlmError ? err.code : 'unavailable';
      const { status, error } = LLM_ERROR_HTTP[code];
      if (code === 'rate_limited') {
        const retryAfter = (err as LlmError).retryAfterSeconds ?? 30;
        res.set('Retry-After', String(retryAfter)).status(status).json({ error, retryAfterSeconds: retryAfter });
        return;
      }
      res.status(status).json({ error });
    }
  });
  return router;
}
