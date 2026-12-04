import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AlertTriangle, Bot, Download, Home, Menu, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { useAuth } from '../../store/AuthContext';
import { canSeeAdmin } from '../../services/adminService';
import { BottomSheet, focusRing } from '../ui';
import LanguageSwitch from './LanguageSwitch';
import { useInstallAction } from './InstallPrompt';
import { MORE_ITEMS } from './mobileNav';
const TAB_PATHS = ['/dashboard', '/girl-ai', '/sos', '/safety-center'];
/** Fixed bottom tab bar for < 1024px: Home, Girl AI, SOS (centre), Safety, More (sheet with every other section). */
export default function NavBottomBar() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const install = useInstallAction();
  useEffect(() => setOpen(false), [pathname]);
  const onTab = TAB_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const tab = (isActive: boolean) =>
    `relative flex min-h-[56px] min-w-0 flex-1 select-none flex-col items-center justify-center gap-0.5 px-1 pt-1 text-[11px] leading-tight transition-colors active:bg-brand-700 ${focusRing} ${
      isActive ? 'font-semibold text-gold-500' : 'text-brand-50'
    }`;
  const items = MORE_ITEMS.filter((i) => !i.adminOnly || canSeeAdmin(user?.role));
  return (
    <>
      <nav
        aria-label={t('common.mainNav')}
        data-testid="mobile-tab-bar"
        className="fixed inset-x-0 bottom-0 z-40 bg-brand-gradient pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] shadow-[0_-2px_10px_rgba(72,8,24,0.25)]"
      >
        <ul className="flex items-end">
          <li className="flex min-w-0 flex-1">
            <NavLink to="/dashboard" className={({ isActive }) => tab(isActive)}>
              <Home aria-hidden="true" className="h-6 w-6" />
              <span className="max-w-full truncate">{t('nav.home')}</span>
            </NavLink>
          </li>
          <li className="flex min-w-0 flex-1">
            <NavLink to="/girl-ai" className={({ isActive }) => tab(isActive)}>
              <Bot aria-hidden="true" className="h-6 w-6" />
              <span className="max-w-full truncate">{t('nav.girlAi')}</span>
            </NavLink>
          </li>
          <li className="flex min-w-0 flex-1 justify-center">
            <NavLink
              to="/sos"
              aria-label={t('nav.openSos')}
              data-testid="sos-tab"
              className={({ isActive }) =>
                `-mt-5 mb-1 flex h-16 w-16 select-none flex-col items-center justify-center gap-0 rounded-full border-4 border-brand-800 bg-red-700 text-white shadow-lg transition-transform active:scale-95 active:bg-red-800 ${focusRing} ${isActive ? 'ring-2 ring-white' : ''}`
              }
            >
              <AlertTriangle aria-hidden="true" className="h-6 w-6" />
              <span aria-hidden="true" className="text-xs font-bold">{t('sos.button')}</span>
            </NavLink>
          </li>
          <li className="flex min-w-0 flex-1">
            <NavLink to="/safety-center" className={({ isActive }) => tab(isActive)}>
              <ShieldCheck aria-hidden="true" className="h-6 w-6" />
              <span className="max-w-full truncate">{t('nav.safetyTab')}</span>
            </NavLink>
          </li>
          <li className="flex min-w-0 flex-1">
            <button
              type="button"
              className={tab(!onTab || open)}
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Menu aria-hidden="true" className="h-6 w-6" />
              <span>{t('nav.more')}</span>
            </button>
          </li>
        </ul>
      </nav>
      <BottomSheet open={open} title={t('nav.moreTitle')} onClose={() => setOpen(false)}>
        <ul className="grid grid-cols-2 gap-2">
          {items.map(({ key, to, labelKey, icon: Icon }) => (
            <li key={key}>
              <Link
                to={to}
                className={`flex min-h-[56px] items-center gap-3 rounded-2xl bg-blush-100 px-3 py-2 text-sm font-semibold text-brand-800 active:bg-brand-50 ${focusRing}`}
              >
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-brand-700" />
                <span className="min-w-0">{t(labelKey)}</span>
              </Link>
            </li>
          ))}
          {install.available && (
            <li>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  install.run();
                }}
                className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl bg-brand-700 px-3 py-2 text-start text-sm font-semibold text-white active:bg-brand-800 ${focusRing}`}
              >
                <Download aria-hidden="true" className="h-5 w-5 shrink-0" />
                <span>{t('install.menuItem')}</span>
              </button>
            </li>
          )}
        </ul>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-blush-100 pt-3 [&_select]:min-h-[44px] [&_select]:px-4">
          <LanguageSwitch />
        </div>
      </BottomSheet>
      {install.sheet}
    </>
  );
}
