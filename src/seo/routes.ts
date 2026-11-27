/**
 * SEO route table: single source for per-route metadata, the sitemap and robots.txt.
 * Pure TypeScript with no browser/Vite globals so vite.config.ts can import it at build time.
 */
export const DEFAULT_SITE_URL = 'https://sheguard-phi.vercel.app';
export const SITE_NAME = 'SHEGUARD';
export const OG_IMAGE_PATH = '/og/default-og.png';
export const LOGO_PATH = '/icons/icon-512.png';

export interface PublicRouteSeo {
  path: string;
  title: string;
  description: string;
}

/** Every indexable Public_Site route. Titles and descriptions must be unique. */
export const PUBLIC_ROUTE_SEO: PublicRouteSeo[] = [
  {
    path: '/',
    title: 'SHEGUARD: Your Safety, Your Power',
    description:
      'SHEGUARD is a women-focused safety web app: prepare an SOS message, keep trusted contacts, plan journeys and use an offline Safety Center.',
  },
  {
    path: '/features',
    title: 'Features | SHEGUARD',
    description:
      'See what SHEGUARD does today, what needs configuration and what needs a native app. Each feature is labelled honestly.',
  },
  {
    path: '/how-it-works',
    title: 'How it works | SHEGUARD',
    description:
      'How SHEGUARD prepares an SOS message with your location, opens your own messaging app and keeps your data on your device.',
  },
  {
    path: '/safety',
    title: 'Safety guidance | SHEGUARD',
    description:
      'What SHEGUARD can and cannot do in an emergency, and why you should call your local emergency number first.',
  },
  {
    path: '/privacy-and-security',
    title: 'Privacy and security | SHEGUARD',
    description:
      'How SHEGUARD handles your contacts, location and notes, what stays on your device and what is shared only when you choose.',
  },
  {
    path: '/about',
    title: 'About SHEGUARD',
    description: 'The mission behind SHEGUARD and an honest account of what the current version includes.',
  },
  {
    path: '/contact',
    title: 'Contact | SHEGUARD',
    description: 'How to get in touch about SHEGUARD, and where to find urgent help instead.',
  },
  {
    path: '/faq',
    title: 'FAQ | SHEGUARD',
    description:
      'Straight answers about SHEGUARD: delivery of SOS messages, accounts, offline use, data storage and cost.',
  },
  {
    path: '/pricing',
    title: 'Pricing and plans | SHEGUARD',
    description: 'Every current SHEGUARD feature is free to try. Premium and organization plans are not released yet.',
  },
];

export function normalizeSiteUrl(url: string | undefined | null): string {
  const v = (url ?? '').trim().replace(/\/+$/, '');
  return v || DEFAULT_SITE_URL;
}

export function normalizePath(pathname: string): string {
  const p = pathname.replace(/\/+$/, '');
  return p === '' ? '/' : p;
}

export function findPublicRoute(pathname: string): PublicRouteSeo | undefined {
  const p = normalizePath(pathname);
  return PUBLIC_ROUTE_SEO.find((r) => r.path === p);
}

export function absoluteUrl(siteUrl: string, path: string): string {
  return `${normalizeSiteUrl(siteUrl)}${path === '/' ? '/' : path}`;
}

export function buildSitemapXml(siteUrl: string): string {
  const urls = PUBLIC_ROUTE_SEO.map((r) => `  <url><loc>${absoluteUrl(siteUrl, r.path)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function buildRobotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${normalizeSiteUrl(siteUrl)}/sitemap.xml\n`;
}

type JsonLd = Record<string, unknown>;

export function organizationJsonLd(siteUrl: string): JsonLd {
  const base = normalizeSiteUrl(siteUrl);
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: `${base}/`,
    logo: `${base}${LOGO_PATH}`,
    description: 'A women-focused safety web app.',
  };
}

export function websiteJsonLd(siteUrl: string): JsonLd {
  const base = normalizeSiteUrl(siteUrl);
  return { '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: `${base}/` };
}

/** Built from the same FAQ array the FAQ page renders, so it always matches visible content. */
export function faqJsonLd(items: ReadonlyArray<{ q: string; a: string }>): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function jsonLdForPath(
  pathname: string,
  siteUrl: string,
  faqItems: ReadonlyArray<{ q: string; a: string }> = [],
): JsonLd[] {
  const p = normalizePath(pathname);
  if (p === '/') return [organizationJsonLd(siteUrl), websiteJsonLd(siteUrl)];
  if (p === '/faq') return [faqJsonLd(faqItems)];
  return [];
}
