import { useState } from 'react';
import { useLanguage } from '../../i18n';
import FakeCallScreen from './FakeCallScreen';

/** Setup form for the fake call. Clearly labeled as a simulation. */
export default function FakeCallPanel() {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('30');
  const [error, setError] = useState(false);
  const [active, setActive] = useState<{ name: string; seconds: number } | null>(null);

  const start = () => {
    const seconds = Number(duration);
    if (!name.trim() || !Number.isInteger(seconds) || seconds < 1) {
      setError(true);
      return;
    }
    setError(false);
    setActive({ name: name.trim(), seconds });
  };

  return (
    <section id="fake-call" aria-labelledby="fake-call-h" data-testid="fake-call-panel" className="scroll-mt-4 space-y-2">
      <h2 id="fake-call-h" className="text-xl font-semibold">{t('fakeCall.title')}</h2>
      <p role="note" data-testid="fake-call-simulation-notice" className="rounded-card border border-accent-600 bg-white p-3 text-sm">
        {t('fakeCall.simulationLabel')}
      </p>
      <label className="block text-sm">
        {t('fakeCall.callerName')}
        <input
          className="mt-1 block w-full rounded-lg border border-plum-700 px-3 py-2"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        {t('fakeCall.duration')}
        <input
          type="number"
          min={1}
          className="mt-1 block w-full rounded-lg border border-plum-700 px-3 py-2"
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
        />
      </label>
      {error && <p role="alert" className="text-sm">{t('fakeCall.invalid')}</p>}
      <button type="button" className="rounded-lg border border-plum-700 px-3 py-2" onClick={start}>
        {t('fakeCall.start')}
      </button>
      {active && (
        <FakeCallScreen
          callerName={active.name}
          durationSeconds={active.seconds}
          onClose={() => setActive(null)}
        />
      )}
    </section>
  );
}
