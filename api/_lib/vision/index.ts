import { Router } from 'express';
import { requireDatabase } from '../ownedRoute.ts';
import type { VisionProvider } from '../providers/vision.ts';
import { analyzeHandler } from './analyze.ts';
/** Image analysis routes, mounted at /api/vision. `getProvider` is injectable for tests. */
export function visionRouter(getProvider?: () => VisionProvider): Router {
  const router = Router();
  router.use(requireDatabase);
  router.post('/analyze', analyzeHandler(getProvider));
  return router;
}
