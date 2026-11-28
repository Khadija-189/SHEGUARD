import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.ts';
import { createSosHandler, notifySosHandler, getSosHandler, listSosHandler, updateSosHandler } from './events.ts';

/** Emergency_Event routes, mounted at /api/sos. */
export function sosRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listSosHandler);
  router.post('/', createSosHandler);
  router.get('/:id', getSosHandler);
  router.patch('/:id', updateSosHandler);
  router.post('/:id/notify', notifySosHandler);
  return router;
}
