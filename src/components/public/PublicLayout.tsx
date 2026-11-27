import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import BrandLogo from '../layout/BrandLogo';
import LanguageSwitch from '../layout/LanguageSwitch';
import { Button, focusRing } from '../ui';
import { PublicSeo } from '../../seo';

const HTML_LANG = { en: 'en', ur: 'ur', 'ur-roman': 'ur-Latn' } as const;

export const PUBLIC_NAV = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/safety', label: 'Safety' },
  { to: '/privacy-and-security', label: 'Privacy & security' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
] as const;

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded px-2 py-1 text-sm font-medium ${focusRing} ${isActive ? 'bg-blush-100 text-brand-900' : 'text-brand-800 hover:bg-blush-100'}`;

export default function PublicLayout() {
  const { language, dir, t } = useLanguage();
  const { pathname } = useLocation();

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = HTML_LANG[language];
  }, [dir, language]);
  useEffect(() => {
    document.getElementById('main')?.scrollIntoView?.();
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-ivory-50 text-brand-900">
      <PublicSeo />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        {t('common.skipToContent')}
      </a>
      <header className="border-b border-gold-500/40 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className={`flex items-center gap-2 rounded text-lg font-bold text-brand-800 ${focusRing}`}>
            <BrandLogo size={40} />
            <span>SHEGUARD</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitch />
            {/* No auth routes exist yet (Phase B), so these are honestly disabled. */}
            <Button variant="secondary" disabled aria-describedby="auth-pending" className="min-h-[40px]">
              Log in
            </Button>
            <Button disabled aria-describedby="auth-pending" className="min-h-[40px]">
              Sign up
            </Button>
            <Link
              to="/dashboard"
              className={`inline-flex min-h-[40px] items-center rounded-full border border-gold-600 px-4 font-semibold text-brand-800 hover:bg-blush-100 ${focusRing}`}
            >
              Open app
            </Link>
          </div>
          <p id="auth-pending" className="w-full text-xs text-brand-700 lg:text-end">
            Account sign-up coming in Phase B. The app works without an account today.
          </p>
        </div>
        <nav aria-label="Main" className="border-t border-blush-100">
          <ul className="mx-auto flex max-w-6xl flex-wrap gap-1 px-4 py-2">
            {PUBLIC_NAV.map((n) => (
              <li key={n.to}>
                <NavLink to={n.to} className={navClass}>
                  {n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <div id="main" className="flex-1">
        <Outlet />
      </div>
      <footer className="bg-brand-900 text-brand-50">
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-8 text-sm">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {PUBLIC_NAV.map((n) => (
                <li key={n.to}>
                  <Link className="underline hover:text-white" to={n.to}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <p>{t('footer.disclaimer')}</p>
          <p>© SHEGUARD. Your Safety, Your Power.</p>
        </div>
      </footer>
    </div>
  );
}
