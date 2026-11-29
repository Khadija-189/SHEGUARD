import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.js';
import type { VisionProvider } from '../providers/vision.js';
import { analyzeHandler } from './analyze.js';
/** Image analysis routes, mounted at /api/vision. `getProvider` is injectable for tests. */
export function visionRouter(getProvider?: () => VisionProvider): Router {
  const router = Router();
  router.use(requireDatabase);
  router.post('/analyze', analyzeHandler(getProvider));
  return router;
}
