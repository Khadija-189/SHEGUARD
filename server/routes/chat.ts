import { Router } from 'express';
import type { LlmClient } from '../llmClient.ts';
import { validateChatPayload } from '../validation.ts';

/**
 * POST /api/chat
 * 400 invalid payload, 503 not configured, 502 generic provider failure/timeout.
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
    if (!llm.isConfigured()) {
      res.status(503).json({ error: 'ai_not_configured' });
      return;
    }
    try {
      const reply = await llm.complete(result.messages);
      res.json({ reply });
    } catch {
      res.status(502).json({ error: 'ai_unavailable' });
    }
  });
  return router;
}
