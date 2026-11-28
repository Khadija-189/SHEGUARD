import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.ts';
import {
  createCycleHandler,
  deleteAllCycleHandler,
  deleteCycleHandler,
  estimateCycleHandler,
  getCycleHandler,
  listCycleHandler,
  updateCycleHandler,
} from './records.ts';

export { getCycleSummaryForPrompt, isCycleSharingGranted } from './summary.ts';

/** Cycle tracker routes, mounted at /api/cycle. */
export function cycleRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listCycleHandler);
  router.post('/', createCycleHandler);
  router.delete('/', deleteAllCycleHandler);
  router.get('/estimate', estimateCycleHandler);
  router.get('/:id', getCycleHandler);
  router.patch('/:id', updateCycleHandler);
  router.delete('/:id', deleteCycleHandler);
  return router;
}
