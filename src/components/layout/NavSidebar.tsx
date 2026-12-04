import { NavLink } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import { NAV_ITEMS } from './navItems';
import LanguageSwitch from './LanguageSwitch';
import OnlineIndicator from '../common/OnlineIndicator';
import BrandLogo from './BrandLogo';

/** Persistent left rail shown at viewport widths >= 1024px (Req 4.2). */
export default function NavSidebar() {
  const { t } = useLanguage();
  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col gap-4 overflow-y-auto bg-brand-gradient p-4 text-white">
      <div className="flex items-center gap-3">
        <BrandLogo size={48} />
        <span className="font-display text-xl font-bold">{t('app.name')}</span>
      </div>
      <nav aria-label={t('common.mainNav')} className="flex-1">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map(({ key, to, labelKey, icon: Icon }) => (
            <li key={key}>
              <NavLink
                to={to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 ${
                    isActive ? 'bg-gold-600 text-white' : 'text-brand-50 hover:bg-brand-700'
                  }`
                }
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {t(labelKey)}
              </NavLink>
            </li>
          ))}
        </ul>
        <NavLink
          to="/cycle"
          className={({ isActive }) =>
            `mt-3 flex items-center gap-3 rounded-lg px-3 py-2 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 ${
              isActive ? 'bg-gold-600 text-white' : 'text-brand-50 hover:bg-brand-700'
            }`
          }
        >
          {t('more.cycle')}
        </NavLink>
      </nav>
      <div className="flex flex-col gap-3 [&_label]:text-white">
        <OnlineIndicator />
        <LanguageSwitch />
      </div>
    </aside>
  );
}
