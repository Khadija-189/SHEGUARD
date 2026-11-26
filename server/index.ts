import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { createLlmClient, type LlmClient } from './llmClient.ts';
import { chatRouter } from './routes/chat.ts';
import { healthRouter } from './routes/health.ts';
import { syncRouter } from './routes/sync.ts';

export function parseAllowedOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface AppOptions {
  llm?: LlmClient;
  allowedOrigins?: string[];
}

export function createApp(options: AppOptions = {}): Express {
  const llm = options.llm ?? createLlmClient();
  const allowed = options.allowedOrigins ?? parseAllowedOrigins(process.env.ALLOWED_ORIGINS);

  const app = express();
  app.disable('x-powered-by');

  // Reject browser requests from origins not in ALLOWED_ORIGINS. Requests with no Origin header (curl, server-to-server) pass.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && !allowed.includes(origin)) {
      res.status(403).json({ error: 'origin_not_allowed' });
      return;
    }
    next();
  });
  app.use(cors({ origin: allowed }));
  app.use(express.json({ limit: '256kb' }));

  app.use('/api', healthRouter(llm));
  app.use('/api', chatRouter(llm));
  app.use('/api', syncRouter());

  // Malformed JSON and other errors: generic response, nothing logged.
  app.use((err: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status === 400 || err.status === 413 ? err.status : 500;
    res.status(status).json({ error: status === 500 ? 'internal_error' : 'invalid_payload' });
  });

  return app;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const envFile = fileURLToPath(new URL('./.env', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const port = Number(process.env.PORT) || 8787;
  createApp().listen(port, () => {
    console.log(`SHEGUARD Backend_Proxy listening on port ${port}`);
  });
}
