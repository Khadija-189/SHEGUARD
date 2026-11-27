import { Loader2 } from 'lucide-react';
import { useLanguage } from '../../i18n';

export default function LoadingState({ label }: { label?: string }) {
  const { t } = useLanguage();
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-6 text-brand-700">
      <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />
      <span>{label ?? t('common.loading')}</span>
    </div>
  );
}
