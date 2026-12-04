import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import BrandLogo from '../layout/BrandLogo';
import LanguageSwitch from '../layout/LanguageSwitch';
import { Button, focusRing } from '../ui';
import { PublicSeo } from '../../seo';
import { useAuth } from '../../store/AuthContext';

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

/** Desktop header keeps the core sections; About and Contact stay in the mobile scroller and the footer. */
const HEADER_NAV = PUBLIC_NAV.filter((n) => n.to !== '/about' && n.to !== '/contact');

const cta = `inline-flex min-h-[40px] items-center rounded-full px-4 text-sm font-semibold ${focusRing}`;
const navClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ${focusRing} ${isActive ? 'bg-blush-100 text-brand-900' : 'text-brand-800 hover:bg-blush-100'}`;

export default function PublicLayout() {
  const { language, dir, t } = useLanguage();
  const { pathname } = useLocation();
  const { status, user, logout } = useAuth();

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = HTML_LANG[language];
  }, [dir, language]);
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-ivory-50 text-brand-900">
      <PublicSeo />
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        {t('common.skipToContent')}
      </a>
      <header className="sticky top-0 z-40 glass border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4">
          <Link to="/" className={`flex shrink-0 items-center gap-2 rounded-full pe-1 font-display text-lg font-bold text-brand-800 sm:gap-2.5 sm:pe-2 sm:text-xl ${focusRing}`}>
            <BrandLogo size={40} />
            <span className="hidden sm:inline">SHEGUARD</span>
          </Link>
          <nav aria-label="Main" className="hidden xl:block">
            <ul className="flex items-center gap-0.5">
              {HEADER_NAV.map((n) => (
                <li key={n.to}>
                  <NavLink to={n.to} className={navClass}>
                    {n.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitch compact />
            {status === 'signedIn' ? (
              <>
                <Link to="/dashboard" className={`${cta} bg-brand-700 text-white hover:bg-brand-800`}>
                  Open app
                </Link>
                <Link
                  to="/settings"
                  aria-label="Account"
                  className={`hidden h-10 w-10 items-center justify-center rounded-full bg-rose-gradient sm:flex text-sm font-bold text-brand-900 ${focusRing}`}
                >
                  {(user?.email ?? 'A').charAt(0).toUpperCase()}
                </Link>
                <Button variant="ghost" className="hidden min-h-[40px] px-3 sm:inline-flex" onClick={() => void logout()}>
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" className={`${cta} hidden text-brand-700 hover:bg-blush-100 sm:inline-flex`}>
                  Log in
                </Link>
                <Link to="/signup" className={`${cta} bg-brand-700 text-white shadow-card hover:bg-brand-800`}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
        <nav aria-label="Sections" className="border-t border-brand-900/5 xl:hidden">
          <ul className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 py-1.5">
            {PUBLIC_NAV.map((n) => (
              <li key={n.to} className="shrink-0">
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
      <footer className="bg-hero text-brand-50">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[1.2fr_2fr]">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 font-display text-xl font-bold text-white">
              <BrandLogo size={40} />
              SHEGUARD
            </div>
            <p className="max-w-xs text-brand-50">Your Safety, Your Power.</p>
          </div>
          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
              {PUBLIC_NAV.map((n) => (
                <li key={n.to}>
                  <Link className="rounded text-brand-50 underline-offset-4 hover:text-white hover:underline" to={n.to}>
                    {n.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-brand-50">
          <p>{t('footer.disclaimer')} © SHEGUARD</p>
        </div>
      </footer>
    </div>
  );
}
