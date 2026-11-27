import { SITE_NAME } from './routes';
/** Pure description of the <head> tags for a route. Shared by the client (Seo.tsx) and the build-time prerender. */
export interface HeadSpec {
  title: string;
  description?: string;
  canonical?: string;
  noindex?: boolean;
  image?: string;
  jsonLd?: object[];
}
export interface HeadTag {
  tag: 'meta' | 'link' | 'script';
  attrs: Record<string, string>;
  text?: string;
}
export function buildHeadTags(s: HeadSpec): HeadTag[] {
  const tags: HeadTag[] = [];
  const add = (tag: HeadTag['tag'], attrs: Record<string, string>, text?: string) =>
    tags.push({ tag, attrs, text });
  if (s.noindex) {
    add('meta', { name: 'robots', content: 'noindex, nofollow' });
    return tags;
  }
  if (s.description) add('meta', { name: 'description', content: s.description });
  if (s.canonical) add('link', { rel: 'canonical', href: s.canonical });
  add('meta', { name: 'robots', content: 'index, follow' });
  const og: Array<[string, string | undefined]> = [
    ['og:type', 'website'],
    ['og:site_name', SITE_NAME],
    ['og:title', s.title],
    ['og:description', s.description],
    ['og:url', s.canonical],
    ['og:image', s.image],
    ['og:image:width', '1200'],
    ['og:image:height', '630'],
  ];
  for (const [property, content] of og) if (content) add('meta', { property, content });
  const tw: Array<[string, string | undefined]> = [
    ['twitter:card', 'summary_large_image'],
    ['twitter:title', s.title],
    ['twitter:description', s.description],
    ['twitter:image', s.image],
  ];
  for (const [name, content] of tw) if (content) add('meta', { name, content });
  for (const block of s.jsonLd ?? []) add('script', { type: 'application/ld+json' }, JSON.stringify(block));
  return tags;
}
