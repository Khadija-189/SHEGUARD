import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.ts';
import { listCheckInsHandler, createCheckInHandler } from './checkins.ts';
import {
  arriveJourneyHandler,
  createJourneyHandler,
  deleteJourneyHandler,
  getJourneyHandler,
  listJourneysHandler,
  updateJourneyHandler,
} from './journeys.ts';

/** Journey routes, mounted at /api/journeys. */
export function journeysRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listJourneysHandler);
  router.post('/', createJourneyHandler);
  router.get('/:id', getJourneyHandler);
  router.patch('/:id', updateJourneyHandler);
  router.delete('/:id', deleteJourneyHandler);
  router.post('/:id/arrive', arriveJourneyHandler);
  router.get('/:id/checkins', listCheckInsHandler);
  router.post('/:id/checkins', createCheckInHandler);
  return router;
}
