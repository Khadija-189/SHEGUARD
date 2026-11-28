import express, { Router, type NextFunction, type Request, type Response } from 'express';
import { isDatabaseConfigured } from '../db.ts';
import { getConsentsHandler, putConsentHandler } from './consents.ts';
import { deleteAccountHandler } from './delete.ts';
import { exportHandler } from './export.ts';
import { getPlanHandler } from './plan.ts';
import { IMPORT_BODY_LIMIT, importBodyErrorHandler, importHandler } from './import.ts';

/** Account data routes, mounted at /api/users. Answers 503 database_not_configured without DATABASE_URL. */
export function usersRouter(): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.get('/export', exportHandler);
  router.post('/import', express.json({ limit: IMPORT_BODY_LIMIT }), importBodyErrorHandler, importHandler);
  router.post('/delete', deleteAccountHandler);
  router.get('/consents', getConsentsHandler);
  router.put('/consents', putConsentHandler);
  router.get('/plan', getPlanHandler);
  return router;
}
