import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import {
  acceptInviteHandler,
  createInviteHandler,
  inviteInfoHandler,
  listGuardiansHandler,
  publicKeyHandler,
  revokeGuardianHandler,
  unsubscribeHandler,
} from './handlers.js';

/** Guardian (Web Push) routes, mounted at /api/guardians. */
export function guardiansRouter(): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/', listGuardiansHandler);
  router.post('/invites', createInviteHandler);
  router.get('/invite/:token', inviteInfoHandler);
  router.post('/invite/:token/accept', acceptInviteHandler);
  router.post('/unsubscribe', unsubscribeHandler);
  router.delete('/:id', revokeGuardianHandler);
  return router;
}

/** Mounted at /api/push. */
export function pushRouter(): Router {
  const router = Router();
  router.get('/public-key', publicKeyHandler);
  return router;
}
