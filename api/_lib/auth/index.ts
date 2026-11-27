import { Router, type NextFunction, type Request, type Response } from 'express';
import { isDatabaseConfigured } from '../db.ts';
import { csrfHandler } from './csrf.ts';
import { loginHandler } from './login.ts';
import { logoutHandler } from './logout.ts';
import { meHandler } from './me.ts';
import { requestResetHandler, requestVerificationHandler, resetHandler, verifyEmailHandler } from './passwordReset.ts';
import { signupHandler } from './signup.ts';

/**
 * Auth routes, mounted at /api/auth by the shared Express app. The same app runs under
 * `npm run server` locally and as the single Vercel catch-all function (api/[...path].ts), which
 * keeps the deployment inside the Hobby plan's 12-function limit.
 * Without DATABASE_URL every route answers 503 database_not_configured (never a fake success).
 */
export function authRouter(): Router {
  const router = Router();
  router.use((_req: Request, res: Response, next: NextFunction) => {
    if (!isDatabaseConfigured()) {
      res.status(503).json({ error: 'database_not_configured' });
      return;
    }
    next();
  });
  router.get('/csrf', csrfHandler);
  router.post('/signup', signupHandler);
  router.post('/login', loginHandler);
  router.post('/logout', logoutHandler);
  router.get('/me', meHandler);
  router.post('/request-reset', requestResetHandler);
  router.post('/reset', resetHandler);
  router.post('/request-verification', requestVerificationHandler);
  router.post('/verify-email', verifyEmailHandler);
  return router;
}
