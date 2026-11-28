import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App, { type PublicPages } from './App';
import { AboutPage, PricingPage } from './pages';
import { ContactPage, FaqPage, FeaturesPage, HowItWorksPage, PrivacySecurityPage, SafetyPage } from './pages/public';

// Eager pages: lazy components would render only a fallback in renderToString.
const publicPages: PublicPages = { AboutPage, PricingPage, ContactPage, FaqPage, FeaturesPage, HowItWorksPage, PrivacySecurityPage, SafetyPage };
import { buildHeadTags, type HeadTag } from './seo/head';
import { absoluteUrl, findPublicRoute, jsonLdForPath, OG_IMAGE_PATH, PUBLIC_ROUTE_SEO } from './seo/routes';
import { SITE_URL } from './seo/site';
import { FAQ } from './pages/public/content';
/** Build-time only: renders one Public_Site route to an HTML string plus its head tags. */
export function render(path: string): { html: string; title: string; tags: HeadTag[] } {
  const route = findPublicRoute(path);
  if (!route) throw new Error(`Not a Public_Site route: ${path}`);
  const html = renderToString(
    <StaticRouter location={path}>
      <App publicPages={publicPages} />
    </StaticRouter>,
  );
  const tags = buildHeadTags({
    title: route.title,
    description: route.description,
    canonical: absoluteUrl(SITE_URL, route.path),
    image: `${SITE_URL}${OG_IMAGE_PATH}`,
    jsonLd: jsonLdForPath(route.path, SITE_URL, FAQ),
  });
  return { html, title: route.title, tags };
}
export const PUBLIC_PATHS = PUBLIC_ROUTE_SEO.map((r) => r.path);
