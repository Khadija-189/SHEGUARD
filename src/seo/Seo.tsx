import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { absoluteUrl, findPublicRoute, jsonLdForPath, OG_IMAGE_PATH, SITE_NAME } from './routes';
import { SITE_URL } from './site';
import { FAQ } from '../pages/public/content';
import { buildHeadTags, type HeadSpec } from './head';

const MARK = 'data-seo';

function applyHead(s: HeadSpec) {
  document.title = s.title;
  for (const { tag, attrs, text } of buildHeadTags(s)) {
    const el = document.head.appendChild(document.createElement(tag));
    el.setAttribute(MARK, '');
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text) el.textContent = text;
  }
}
function useHead(spec: HeadSpec) {
  const key = JSON.stringify(spec);
  useEffect(() => {
    const previousTitle = document.title;
    applyHead(JSON.parse(key) as HeadSpec);
    return () => {
      document.head.querySelectorAll(`[${MARK}]`).forEach((n) => n.remove());
      document.title = previousTitle;
    };
  }, [key]);
}

/** Metadata for an indexable Public_Site route (looked up by current path). */
export function PublicSeo() {
  const { pathname } = useLocation();
  const route = findPublicRoute(pathname);
  useHead(
    route
      ? {
          title: route.title,
          description: route.description,
          canonical: absoluteUrl(SITE_URL, route.path),
          image: `${SITE_URL}${OG_IMAGE_PATH}`,
          jsonLd: jsonLdForPath(route.path, SITE_URL, FAQ),
        }
      : { title: `${SITE_NAME}`, noindex: true },
  );
  return null;
}

/** Authenticated, admin, auth and unknown routes: never indexed. */
export function NoIndexSeo({ title = SITE_NAME }: { title?: string }) {
  useHead({ title, noindex: true });
  return null;
}
