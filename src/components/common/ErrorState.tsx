import { AlertCircle } from 'lucide-react';
import { Button } from '../ui';
import { useLanguage } from '../../i18n';

interface Props {
  message?: string;
  onRetry?: () => void;
}

export default function ErrorState({ message, onRetry }: Props) {
  const { t } = useLanguage();
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-card border border-red-700 bg-white p-6 text-center">
      <AlertCircle aria-hidden="true" className="h-8 w-8 text-red-700" />
      <p className="font-semibold">{message ?? t('common.error')}</p>
      {onRetry && (
        <Button onClick={onRetry}>{t('common.retry')}</Button>
      )}
    </div>
  );
}
