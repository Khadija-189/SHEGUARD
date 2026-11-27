import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';
import { useLanguage } from '../../i18n';

interface Props {
  title?: string;
  description?: string;
  action?: ReactNode;
}

export default function EmptyState({ title, description, action }: Props) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center gap-2 rounded-card bg-white p-6 text-center shadow-card">
      <Inbox aria-hidden="true" className="h-8 w-8 text-brand-600" />
      <p className="font-semibold">{title ?? t('common.empty')}</p>
      {description && <p className="text-sm text-brand-700">{description}</p>}
      {action}
    </div>
  );
}
