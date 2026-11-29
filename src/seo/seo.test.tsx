import robotsTxt from '../../public/robots.txt?raw';
import vercelJson from '../../vercel.json';
import { FAQ } from '../pages/public/content';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import {
  buildRobotsTxt,
  buildSitemapXml,
  DEFAULT_SITE_URL,
  faqJsonLd,
  PUBLIC_ROUTE_SEO,
} from './routes';

const head = (sel: string) => document.head.querySelector(sel);
const renderAt = async (path: string) => {
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  return result;
};

describe('seo route table', () => {
  it('has unique titles and descriptions for every public route', () => {
    expect(new Set(PUBLIC_ROUTE_SEO.map((r) => r.title)).size).toBe(PUBLIC_ROUTE_SEO.length);
    expect(new Set(PUBLIC_ROUTE_SEO.map((r) => r.description)).size).toBe(PUBLIC_ROUTE_SEO.length);
  });
  it('sitemap lists only public routes; robots references the sitemap', () => {
    const xml = buildSitemapXml(DEFAULT_SITE_URL);
    expect(xml).toContain(`<loc>${DEFAULT_SITE_URL}/</loc>`);
    expect(xml).toContain(`<loc>${DEFAULT_SITE_URL}/faq</loc>`);
    expect(xml).not.toContain('/dashboard');
    expect(buildRobotsTxt(`${DEFAULT_SITE_URL}/`)).toContain(`Sitemap: ${DEFAULT_SITE_URL}/sitemap.xml`);
    expect(robotsTxt).toContain(`${DEFAULT_SITE_URL}/sitemap.xml`);
  });
  it('FAQPage JSON-LD mirrors the visible FAQ', () => {
    const ld = faqJsonLd(FAQ) as { mainEntity: unknown[] };
    expect(ld.mainEntity).toHaveLength(FAQ.length);
  });
  it('vercel rewrite does not capture sitemap.xml or robots.txt', () => {
    const re = new RegExp(
      `^${vercelJson.rewrites.find((r: { destination: string }) => r.destination === '/index.html')!.source}$`,
    );
    expect(re.test('/sitemap.xml')).toBe(false);
    expect(re.test('/robots.txt')).toBe(false);
    expect(re.test('/faq')).toBe(true);
  });
});

describe('head metadata', () => {
  it('home page gets title, description, canonical, OG, Twitter and JSON-LD', async () => {
    await renderAt('/');
    expect(document.title).toBe(PUBLIC_ROUTE_SEO[0]!.title);
    expect(head('meta[name="description"]')).toHaveAttribute('content', PUBLIC_ROUTE_SEO[0]!.description);
    expect(head('link[rel="canonical"]')).toHaveAttribute('href', `${DEFAULT_SITE_URL}/`);
    expect(head('meta[property="og:image"]')).toHaveAttribute('content', `${DEFAULT_SITE_URL}/og/default-og.png`);
    expect(head('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    const types = [...document.head.querySelectorAll('script[type="application/ld+json"]')].map(
      (s) => JSON.parse(s.textContent ?? '{}')['@type'],
    );
    expect(types).toEqual(['Organization', 'WebSite']);
  });
  it('FAQ page gets FAQPage JSON-LD and cleans up on unmount', async () => {
    const { unmount } = await renderAt('/faq');
    expect(head('link[rel="canonical"]')).toHaveAttribute('href', `${DEFAULT_SITE_URL}/faq`);
    expect(JSON.parse(head('script[type="application/ld+json"]')?.textContent ?? '{}')['@type']).toBe('FAQPage');
    unmount();
    expect(head('[data-seo]')).toBeNull();
  });
  it.each(['/dashboard', '/settings', '/resources-admin', '/no-such-page'])('%s is noindex without canonical', async (path) => {
    await renderAt(path);
    expect(head('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    expect(head('link[rel="canonical"]')).toBeNull();
    expect(head('script[type="application/ld+json"]')).toBeNull();
  });
});
