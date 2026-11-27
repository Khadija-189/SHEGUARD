import { useState } from 'react';
import { useLanguage } from '../../i18n';
import { Alert, Button, Card, FormField, controlClass } from '../ui';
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
    <Card id="fake-call" aria-labelledby="fake-call-h" data-testid="fake-call-panel" className="scroll-mt-4 space-y-3">
      <h2 id="fake-call-h" className="text-lg font-bold">{t('fakeCall.title')}</h2>
      <div role="note" data-testid="fake-call-simulation-notice">
        <Alert variant="info">{t('fakeCall.simulationLabel')}</Alert>
      </div>
      <FormField label={t('fakeCall.callerName')}>
        <input className={controlClass} value={name} onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField label={t('fakeCall.duration')}>
        <input type="number" min={1} className={controlClass} value={duration} onChange={(e) => setDuration(e.target.value)} />
      </FormField>
      {error && <Alert variant="error">{t('fakeCall.invalid')}</Alert>}
      <Button variant="secondary" onClick={start}>
        {t('fakeCall.start')}
      </Button>
      {active && (
        <FakeCallScreen
          callerName={active.name}
          durationSeconds={active.seconds}
          onClose={() => setActive(null)}
        />
      )}
    </Card>
  );
}
