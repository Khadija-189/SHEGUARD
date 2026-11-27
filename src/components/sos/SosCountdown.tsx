import { useLanguage } from '../../i18n';
import { Button, Card } from '../ui';
interface Props {
  remainingSeconds: number;
  onCancel: () => void;
}
export default function SosCountdown({ remainingSeconds, onCancel }: Props) {
  const { t } = useLanguage();
  return (
    <Card aria-live="polite" className="flex flex-col items-center gap-3 p-6 text-center">
      <p className="font-semibold">{t('sos.countdownTitle')}</p>
      <p className="text-6xl font-bold" data-testid="sos-remaining">{remainingSeconds}</p>
      <p className="text-sm">{t('sos.secondsUnit')}</p>
      <Button variant="secondary" onClick={onCancel} className="px-6">
        {t('sos.cancel')}
      </Button>
    </Card>
  );
}
