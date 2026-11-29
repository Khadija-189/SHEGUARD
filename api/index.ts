import { createApp } from '../server/index.ts';

/**
 * Single Vercel serverless function (stays within the Hobby plan's 12-function limit). It runs the
 * same Express app as `npm run server`, so routes are implemented once. New API routes are added to
 * the Express app, not as new files under /api.
 */
export default createApp();
