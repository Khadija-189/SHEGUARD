import { Router, type NextFunction, type Request, type Response } from 'express';
import { isDatabaseConfigured } from '../db.js';
import {
  createContactHandler,
  deleteContactHandler,
  getContactHandler,
  listContactsHandler,
  setPrimaryHandler,
  updateContactHandler,
  verifyConfirmHandler,
  verifyRequestHandler,
} from './handlers.js';

/** Trusted-contact routes, mounted at /api/contacts. Answers 503 database_not_configured without DATABASE_URL. */
export function contactsRouter(): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.get('/', listContactsHandler);
  router.post('/', createContactHandler);
  router.get('/:id', getContactHandler);
  router.patch('/:id', updateContactHandler);
  router.delete('/:id', deleteContactHandler);
  router.post('/:id/primary', setPrimaryHandler);
  router.post('/:id/verify/request', verifyRequestHandler);
  router.post('/:id/verify/confirm', verifyConfirmHandler);
  return router;
}
