import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.ts';
import { checkInsCronHandler } from './checkIns.ts';
import { cronStatusHandler } from './status.ts';

/** Scheduled-job routes, mounted at /api/cron. /check-ins auth is the CRON_SECRET bearer token; /status needs a user session. */
export function cronRouter(): Router {
  const router = Router();
  router.get('/check-ins', checkInsCronHandler);
  router.get('/status', requireDatabase, cronStatusHandler);
  return router;
}
