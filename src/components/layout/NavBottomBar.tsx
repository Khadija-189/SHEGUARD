import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { NAV_ITEMS } from './navItems';
import LanguageSwitch from './LanguageSwitch';
import OnlineIndicator from '../common/OnlineIndicator';
import BrandLogo from './BrandLogo';

const PRIMARY_COUNT = 4; // 4 primary items + "More" = 5-item bar (Req 4.3)
const primary = NAV_ITEMS.slice(0, PRIMARY_COUNT);
const secondary = NAV_ITEMS.slice(PRIMARY_COUNT);

/** Top header (logo, status, language) plus bottom bar with a "More" drawer, shown below 1024px. */
export default function NavBottomBar() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  const itemClass = (isActive: boolean) =>
    `flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 ${
      isActive ? 'font-semibold text-gold-500' : 'text-brand-50'
    }`;

  return (
    <>
      <header className="bg-brand-800 text-white">
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <span className="flex items-center gap-2">
            <BrandLogo size={36} />
            <span className="text-lg font-bold">{t('app.name')}</span>
          </span>
          <div className="flex min-w-0 items-center gap-2 [&_label]:min-w-0 [&_label]:text-white [&_select]:min-w-0 [&_select]:max-w-full [&_select]:px-2">
            <OnlineIndicator />
            <LanguageSwitch />
          </div>
        </div>
      </header>
      {open && (
        <div id="more-drawer" className="fixed inset-x-0 bottom-14 z-40 border-t border-brand-700 bg-brand-900 p-2 text-white shadow-card">
          <ul className="grid grid-cols-1 gap-1">
            {secondary.map(({ key, to, labelKey, icon: Icon }) => (
              <li key={key}>
                <NavLink to={to} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${isActive ? 'bg-gold-600' : 'hover:bg-brand-700'}`}>
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                  {t(labelKey)}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
      <nav aria-label={t('common.mainNav')} className="fixed inset-x-0 bottom-0 z-40 bg-brand-800">
        <ul className="flex">
          {primary.map(({ key, to, labelKey, icon: Icon }) => (
            <li key={key} className="flex min-w-0 flex-1">
              <NavLink to={to} className={({ isActive }) => itemClass(isActive)}>
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                <span className="max-w-full truncate">{t(labelKey)}</span>
              </NavLink>
            </li>
          ))}
          <li className="flex min-w-0 flex-1">
            <button
              type="button"
              className={itemClass(false)}
              aria-expanded={open}
              aria-controls="more-drawer"
              onClick={() => setOpen((o) => !o)}
            >
              {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
              <span>{t('nav.more')}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
