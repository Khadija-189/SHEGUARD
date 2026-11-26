import { Router } from 'express';
import type { LlmClient } from '../llmClient.ts';

/** Reports only whether credentials are configured; never the credentials themselves. */
export function healthRouter(llm: LlmClient): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json({ configured: llm.isConfigured() });
  });
  return router;
}
