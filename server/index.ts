import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { authRouter } from '../api/_lib/auth/index.js';
import { usersRouter } from '../api/_lib/users/index.js';
import { sosRouter } from '../api/_lib/sos/index.js';
import { alertsRouter } from '../api/_lib/sos/alertPage.js';
import { cronRouter } from '../api/_lib/cron/index.js';
import { journeysRouter } from '../api/_lib/journeys/index.js';
import { incidentsRouter } from '../api/_lib/incidents/index.js';
import { contactsRouter } from '../api/_lib/contacts/index.js';
import { resourcesRouter } from '../api/_lib/resources/index.js';
import { conversationsRouter } from '../api/_lib/conversations/index.js';
import { visionRouter } from '../api/_lib/vision/index.js';
import type { VisionProvider } from '../api/_lib/providers/vision.js';
import { memoryRouter } from '../api/_lib/memory/index.js';
import { cycleRouter } from '../api/_lib/cycle/index.js';
import { guardiansRouter, pushRouter } from '../api/_lib/guardians/index.js';
import { routingRouter } from '../api/_lib/routing/index.js';
import { twilioWebhookHandler } from '../api/_lib/notifications/twilioWebhook.js';
import { DatabaseNotConfiguredError } from '../api/_lib/db.js';
import { securityHeaders } from './securityHeaders.js';
import { createLlmClient, type LlmClient } from './llmClient.js';
import { chatRouter } from './routes/chat.js';
import { buildHealth, healthRouter } from './routes/health.js';
import { contactHandler, supportTicketsRouter } from '../api/_lib/support/index.js';
import { adminRouter } from '../api/_lib/admin/index.js';
import { migrateHandler } from '../api/_lib/admin/migrate.js';
import { analyticsRouter } from '../api/_lib/analytics/index.js';
import { syncRouter } from './routes/sync.js';

export function parseAllowedOrigins(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface AppOptions {
  llm?: LlmClient;
  allowedOrigins?: string[];
  /** Vision provider override (tests); defaults to the env-configured provider. */
  vision?: VisionProvider;
}

export function createApp(options: AppOptions = {}): Express {
  const llm = options.llm ?? createLlmClient();
  const allowed = options.allowedOrigins ?? parseAllowedOrigins(process.env.ALLOWED_ORIGINS);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders());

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
  // The import route parses its own, larger body (see api/_lib/users/import.ts); everything else is capped at 256kb.
  const smallJson = express.json({ limit: '256kb' });
  app.use((req: Request, res: Response, next: NextFunction) =>
    req.method === 'POST' && req.path === '/api/users/import' ? next() : smallJson(req, res, next),
  );

  // Twilio posts application/x-www-form-urlencoded; parsed only here. Signature is verified inside the handler.
  app.post('/api/notifications/webhooks/twilio', express.urlencoded({ extended: false, limit: '64kb' }), twilioWebhookHandler);
  app.use('/api', healthRouter(llm));
  app.use('/api', chatRouter(llm));
  app.use('/api', syncRouter());
  app.use('/api/auth', authRouter());
  app.use('/api/users', usersRouter());
  app.use('/api/sos', sosRouter());
  app.use('/api/alerts', alertsRouter());
  app.use('/api/guardians', guardiansRouter());
  app.use('/api/push', pushRouter());
  app.use('/api/journeys', journeysRouter());
  app.use('/api/cron', cronRouter());
  app.use('/api/incidents', incidentsRouter());
  app.use('/api/contacts', contactsRouter());
  app.use('/api/resources', resourcesRouter());
  app.use('/api/conversations', conversationsRouter());
  app.use('/api/memory', memoryRouter());
  app.use('/api/cycle', cycleRouter());
  app.use('/api/routing', routingRouter());
  app.post('/api/contact', contactHandler);
  app.use('/api/support-tickets', supportTicketsRouter());
  app.use('/api/analytics', analyticsRouter());
  app.post('/api/admin/migrate', migrateHandler);
  app.use('/api/admin', adminRouter({ health: () => buildHealth(llm) }));
  app.use('/api/vision', visionRouter(options.vision ? () => options.vision! : undefined));

  // Malformed JSON and other errors: generic response, nothing logged.
  app.use((err: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof DatabaseNotConfiguredError) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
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
