import { AlertCircle } from 'lucide-react';
import { useLanguage } from '../../i18n';

interface Props {
  message?: string;
  onRetry?: () => void;
}

export default function ErrorState({ message, onRetry }: Props) {
  const { t } = useLanguage();
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-card border border-accent-600 bg-white p-6 text-center">
      <AlertCircle aria-hidden="true" className="h-8 w-8 text-accent-700" />
      <p className="font-semibold">{message ?? t('common.error')}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="rounded-full bg-brand-700 px-4 py-2 text-white">
          {t('common.retry')}
        </button>
      )}
    </div>
  );
}
