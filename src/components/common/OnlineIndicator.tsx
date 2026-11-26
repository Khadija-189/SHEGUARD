import { Wifi, WifiOff } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { useOnlineStatus } from '../../utils/useOnlineStatus';

/** Shows device connectivity only (not sync or delivery status); updates immediately on online/offline events. */
export default function OnlineIndicator() {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const Icon = online ? Wifi : WifiOff;
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium ${
        online ? 'bg-lavender-100 text-plum-800' : 'bg-plum-800 text-white'
      }`}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      {online ? t('common.online') : t('common.offline')}
    </span>
  );
}
