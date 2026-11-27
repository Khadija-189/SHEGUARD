import { normalizeSiteUrl } from './routes';

/** Production origin. Override with VITE_SITE_URL at build time. */
export const SITE_URL = normalizeSiteUrl(import.meta.env.VITE_SITE_URL as string | undefined);
