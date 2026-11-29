import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import { analyticsHandler } from './analytics.js';
import { deleteFlagHandler, listFlagsHandler, putFlagHandler } from './flags.js';
import { adminHealthHandler, type BaseHealth } from './health.js';
import { assignPlanHandler, getAssignmentHandler, listPlansHandler, updatePlanHandler } from './plans.js';
import { adminResourcesHandler } from './resources.js';
import { listTicketsHandler, updateTicketHandler } from './tickets.js';
import { changeRoleHandler, listUsersHandler, reactivateHandler, suspendHandler } from './users.js';

export interface AdminRouterOptions {
  /** Returns the same body as GET /api/health (injected so api/ does not import from server/). */
  health: BaseHealth;
}

/**
 * Admin routes, mounted at /api/admin. Every handler checks the Role server-side (admin; support for tickets),
 * writes need CSRF + rate limit and are audited.
 */
export function adminRouter(options: AdminRouterOptions): Router {
  const router = Router();
  router.use(requireDatabase);
  router.get('/users', listUsersHandler);
  router.post('/users/:id/suspend', suspendHandler);
  router.post('/users/:id/reactivate', reactivateHandler);
  router.patch('/users/:id/role', changeRoleHandler);
  router.get('/resources', adminResourcesHandler);
  router.get('/flags', listFlagsHandler);
  router.put('/flags/:key', putFlagHandler);
  router.delete('/flags/:key', deleteFlagHandler);
  router.get('/plans', listPlansHandler);
  router.patch('/plans/:name', updatePlanHandler);
  router.get('/plans/assignments/:userId', getAssignmentHandler);
  router.put('/plans/assignments/:userId', assignPlanHandler);
  router.get('/analytics', analyticsHandler);
  router.get('/health', adminHealthHandler(options.health));
  router.get('/tickets', listTicketsHandler);
  router.patch('/tickets/:id', updateTicketHandler);
  return router;
}
