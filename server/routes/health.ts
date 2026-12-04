import { Router } from 'express';
import type { LlmClient } from '../llmClient.js';

export type ServiceState = 'configured' | 'not_configured';

export interface HealthServices {
  database: ServiceState;
  llm: ServiceState;
  vision: ServiceState;
  notification: ServiceState;
  push: ServiceState;
  /** Twilio SMS only (contact verification, missed check-in alerts). */
  sms: ServiceState;
  email: ServiceState;
  storage: ServiceState;
  routing: ServiceState;
}

/** Non-secret provider label from LLM_PROVIDER (an id like "gemini"), or null when unset or not a plain id. */
export function readAiProvider(): string | null {
  const raw = process.env.LLM_PROVIDER?.trim().toLowerCase() ?? '';
  return /^[a-z0-9_-]{1,32}$/.test(raw) && raw !== 'none' ? raw : null;
}
export const API_VERSION = '2.0.0';

const set = (...names: string[]): ServiceState =>
  names.every((n) => Boolean(process.env[n]?.trim())) ? 'configured' : 'not_configured';

/** Presence checks only: no values, URLs or key fragments ever leave this function. */
export function readServiceStates(llm: LlmClient): HealthServices {
  return {
    database: set('DATABASE_URL'),
    llm: llm.isConfigured() ? 'configured' : 'not_configured',
    vision: set('VISION_API_KEY'),
    // Either channel is enough for automatic alerts: Twilio SMS or Web Push guardian alerts.
    notification:
      set('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER') === 'configured' ||
      set('VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY') === 'configured'
        ? 'configured'
        : 'not_configured',
    push: set('VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'),
    sms: set('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER'),
    email: set('RESEND_API_KEY', 'EMAIL_FROM'),
    storage: set('BLOB_READ_WRITE_TOKEN'),
    routing: set('ROUTING_BASE_URL'),
  };
}

/** Body of GET /api/health (also embedded in the admin health view). */
export function buildHealth(llm: LlmClient) {
  return {
    configured: llm.isConfigured(),
    aiProvider: llm.isConfigured() ? readAiProvider() : null,
    services: readServiceStates(llm),
    scheduler: set('CRON_SECRET'),
    version: API_VERSION,
    time: new Date().toISOString(),
  };
}

/** `configured` is kept for backward compatibility (girlAiService reads it). */
export function healthRouter(llm: LlmClient): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.json(buildHealth(llm));
  });
  return router;
}
