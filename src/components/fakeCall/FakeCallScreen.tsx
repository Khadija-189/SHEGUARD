import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n';

interface Props {
  callerName: string;
  durationSeconds: number;
  onClose: () => void;
}

function format(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Full-screen simulated incoming call. Answer starts a timer; End or elapsed duration closes it. */
export default function FakeCallScreen({ callerName, durationSeconds, onClose }: Props) {
  const { t } = useLanguage();
  const [answered, setAnswered] = useState(false);
  const [remaining, setRemaining] = useState(durationSeconds);

  useEffect(() => {
    if (!answered) return;
    const id = setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(id);
  }, [answered]);

  useEffect(() => {
    if (answered && remaining <= 0) onClose();
  }, [answered, remaining, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('fakeCall.incomingLabel')}
      data-testid="fake-call-screen"
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-plum-700 p-8 text-white"
    >
      <div className="text-center">
        <p className="text-sm uppercase tracking-wide">
          {answered ? t('fakeCall.inCall') : t('fakeCall.incoming')}
        </p>
        <p className="mt-4 text-3xl font-bold" data-testid="fake-call-name">{callerName}</p>
        {answered && (
          <p className="mt-2 text-xl" data-testid="fake-call-timer" aria-live="off">{format(remaining)}</p>
        )}
        <p className="mt-6 text-xs" data-testid="fake-call-sim-label">{t('fakeCall.simulationLabel')}</p>
      </div>
      <div className="flex gap-10">
        {!answered && (
          <button
            type="button"
            className="rounded-full bg-green-600 px-8 py-4 text-lg font-semibold"
            onClick={() => setAnswered(true)}
          >
            {t('fakeCall.answer')}
          </button>
        )}
        <button
          type="button"
          className="rounded-full bg-red-600 px-8 py-4 text-lg font-semibold"
          onClick={onClose}
        >
          {t('fakeCall.end')}
        </button>
      </div>
    </div>
  );
}
