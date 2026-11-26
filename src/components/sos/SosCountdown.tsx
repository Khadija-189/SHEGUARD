import { useLanguage } from '../../i18n';

interface Props {
  remainingSeconds: number;
  onCancel: () => void;
}

export default function SosCountdown({ remainingSeconds, onCancel }: Props) {
  const { t } = useLanguage();
  return (
    <section aria-live="polite" className="flex flex-col items-center gap-3 rounded-card bg-white p-6 text-center shadow-card">
      <p className="font-semibold">{t('sos.countdownTitle')}</p>
      <p className="text-6xl font-bold" data-testid="sos-remaining">{remainingSeconds}</p>
      <p className="text-sm">{t('sos.secondsUnit')}</p>
      <button type="button" onClick={onCancel} className="rounded-full border-2 border-brand-700 px-6 py-2 font-semibold text-brand-700">
        {t('sos.cancel')}
      </button>
    </section>
  );
}
