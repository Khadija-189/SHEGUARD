import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import NavBar from './NavBar';
import Footer from './Footer';
import FloatingSosButton from './FloatingSosButton';

const HTML_LANG = { en: 'en', ur: 'ur', 'ur-roman': 'ur-Latn' } as const;

export default function AppShell({ children }: { children: ReactNode }) {
  const { language, dir, t } = useLanguage();
  const { pathname, hash } = useLocation();

  // Scroll to in-page anchors (e.g. /safety-center#fake-call) .
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView?.();
  }, [pathname, hash]);
  // Urdu script is RTL; Roman Urdu stays LTR (Req 3.3).
  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = HTML_LANG[language];
  }, [dir, language]);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
        {t('common.skipToContent')}
      </a>
      <NavBar />
      <div id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-28">
        {children}
      </div>
      <Footer />
      <FloatingSosButton />
    </div>
  );
}
