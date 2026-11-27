/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Production origin used for canonical URLs, OG tags, sitemap and robots.txt. */
  readonly VITE_SITE_URL?: string;
}
