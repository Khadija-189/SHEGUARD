import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import {
  approveMemoryHandler,
  deleteAllMemoryHandler,
  deleteMemoryHandler,
  editMemoryHandler,
  listMemoryHandler,
  proposeMemoryHandler,
  rejectMemoryHandler,
} from './memory.js';

export { getApprovedMemoryForPrompt, onConsentRevoked } from './memory.js';

/** AI memory routes, mounted at /api/memory. */
export function memoryRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listMemoryHandler);
  router.delete('/', deleteAllMemoryHandler);
  router.post('/proposals', proposeMemoryHandler);
  router.post('/:id/approve', approveMemoryHandler);
  router.post('/:id/reject', rejectMemoryHandler);
  router.patch('/:id', editMemoryHandler);
  router.delete('/:id', deleteMemoryHandler);
  return router;
}
