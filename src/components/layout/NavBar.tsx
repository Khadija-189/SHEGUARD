import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { NAV_ITEMS } from './navItems';
import LanguageSwitch from './LanguageSwitch';
import OnlineIndicator from '../common/OnlineIndicator';

export default function NavBar() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  // Collapse the mobile menu after navigating.
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="bg-plum-800 text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
        <span className="shrink-0 text-xl font-bold">{t('app.name')}</span>
        <div className="flex min-w-0 items-center gap-2 sm:gap-3 [&_label]:min-w-0 [&_label]:text-white [&_select]:min-w-0 [&_select]:max-w-full [&_select]:px-2 sm:[&_select]:px-3">
          <OnlineIndicator />
          <LanguageSwitch />
          <button
            type="button"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-plum-700 lg:hidden"
            aria-expanded={open}
            aria-controls="main-nav-list"
            aria-label={open ? t('nav.closeMenu') : t('nav.menu')}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X aria-hidden="true" className="h-6 w-6" /> : <Menu aria-hidden="true" className="h-6 w-6" />}
          </button>
        </div>
      </div>
      <nav aria-label={t('common.mainNav')} className="mx-auto max-w-6xl px-2 pb-2">
        <ul id="main-nav-list" className={`${open ? 'flex' : 'hidden'} flex-col gap-1 lg:flex lg:flex-row lg:flex-wrap`}>
          {NAV_ITEMS.map(({ key, to, labelKey, icon: Icon }) => (
            <li key={key}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm lg:inline-flex lg:rounded-full lg:py-1.5 ${
                    isActive ? 'bg-accent-700 text-white' : 'text-lavender-100 hover:bg-plum-700'
                  }`
                }
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {t(labelKey)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
