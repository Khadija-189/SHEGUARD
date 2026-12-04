import { useLanguage } from '../../i18n';
import { focusRing } from '../ui';

/**
 * Free emergency calls, shown at the top of the SOS screen in every state (also offline). In Pakistan 15 and
 * 1122 are free and work without balance. This does not claim they work without any mobile signal.
 */
export default function EmergencyCallBar() {
  const { t } = useLanguage();
  const btn = `flex min-h-[64px] flex-1 items-center justify-center rounded-2xl bg-red-800 px-4 py-3 text-center text-lg font-bold text-white hover:bg-red-900 ${focusRing}`;
  return (
    <section aria-label={t('sos.callHeading')} className="space-y-2" data-testid="sos-call-bar">
      <div className="flex gap-3">
        <a href="tel:15" className={btn} data-testid="call-police">{t('sos.callPolice')}</a>
        <a href="tel:1122" className={btn} data-testid="call-rescue">{t('sos.callRescue')}</a>
      </div>
      <p className="text-sm">{t('sos.callNote')}</p>
    </section>
  );
}
