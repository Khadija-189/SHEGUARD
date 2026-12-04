import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, User, Wifi, WifiOff } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { useOnlineStatus } from '../../utils/useOnlineStatus';
import { useAuth } from '../../store/AuthContext';
import { focusRing } from '../ui';
import BrandLogo from './BrandLogo';
import { ROOT_PATHS, titleKeyFor } from './mobileNav';
/** Compact sticky top app bar for < 1024px: back button on sub-pages, page title, online and account indicators. */
export default function MobileAppBar() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const online = useOnlineStatus();
  const { status } = useAuth();
  const isRoot = (ROOT_PATHS as readonly string[]).includes(pathname);
  const title = pathname === '/dashboard' ? t('app.name') : t(titleKeyFor(pathname));
  const OnlineIcon = online ? Wifi : WifiOff;
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/dashboard');
  };
  const touch = `flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-brand-700 ${focusRing}`;
  return (
    <header
      data-testid="mobile-app-bar"
      className="sticky top-0 z-30 bg-brand-gradient pt-[env(safe-area-inset-top)] text-white shadow-card"
    >
      <div className="flex h-14 items-center gap-1 ps-[max(0.5rem,env(safe-area-inset-left))] pe-[max(0.5rem,env(safe-area-inset-right))]">
        {isRoot ? (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center">
            <BrandLogo size={32} />
          </span>
        ) : (
          <button type="button" onClick={goBack} aria-label={t('nav.back')} className={touch}>
            <ArrowLeft aria-hidden="true" className="h-6 w-6 rtl:rotate-180" />
          </button>
        )}
        <span className="min-w-0 flex-1 truncate text-lg font-bold">{title}</span>
        <span
          role="status"
          className={`flex h-9 items-center gap-1 rounded-full px-2.5 text-xs font-medium ${online ? 'bg-blush-100 text-brand-800' : 'bg-white text-brand-900'}`}
        >
          <OnlineIcon aria-hidden="true" className="h-4 w-4" />
          <span>{online ? t('common.online') : t('common.offline')}</span>
        </span>
        <Link to="/settings" aria-label={t('nav.accountLabel')} className={touch}>
          <User aria-hidden="true" className={`h-6 w-6 ${status === 'signedIn' ? 'text-gold-500' : ''}`} />
        </Link>
      </div>
    </header>
  );
}
