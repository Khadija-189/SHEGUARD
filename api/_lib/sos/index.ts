import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import { createSosHandler, notifySosHandler, getSosHandler, listSosHandler, updateSosHandler, updateSosLocationHandler } from './events.js';

/** Emergency_Event routes, mounted at /api/sos. */
export function sosRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listSosHandler);
  router.post('/', createSosHandler);
  router.get('/:id', getSosHandler);
  router.patch('/:id', updateSosHandler);
  router.post('/:id/notify', notifySosHandler);
  router.patch('/:id/location', updateSosLocationHandler);
  return router;
}
