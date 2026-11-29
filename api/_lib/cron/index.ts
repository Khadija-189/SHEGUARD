import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import { checkInsCronHandler } from './checkIns.js';
import { cronStatusHandler } from './status.js';

/** Scheduled-job routes, mounted at /api/cron. /check-ins auth is the CRON_SECRET bearer token; /status needs a user session. */
export function cronRouter(): Router {
  const router = Router();
  router.get('/check-ins', checkInsCronHandler);
  router.get('/status', requireDatabase, cronStatusHandler);
  return router;
}
