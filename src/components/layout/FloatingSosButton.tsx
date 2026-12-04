import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../i18n';

/**
 * In-app shortcut to the SOS flow. It is fixed to the bottom-right of the
 * SHEGUARD page only; it does not appear over other apps (Req 7.4).
 * A native <button> gives Enter/Space/click activation and tab-order focus.
 */
export default function FloatingSosButton() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  return (
    <button
      type="button"
      aria-label="Open SOS"
      onClick={() => navigate('/sos')}
      className="fixed bottom-20 right-4 z-50 lg:bottom-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-700 text-sm font-bold text-white shadow-lift ring-4 ring-white hover:bg-red-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-900"
    >
      <span aria-hidden="true">{t('sos.button')}</span>
    </button>
  );
}
