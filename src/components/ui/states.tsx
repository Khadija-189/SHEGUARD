import type { ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useLanguage } from '../../i18n';
import { SkeletonBlock } from './Skeleton';
import { EmptyIllustration } from './illustrations';

/** Unified props contract for LoadingState, EmptyState and ErrorState. */
export interface StateProps {
  title?: string;
  description?: string;
  action?: ReactNode;
}

export function LoadingState({ title, description, action }: StateProps) {
  const { t } = useLanguage();
  return (
    <div role="status" className="flex flex-col items-center justify-center gap-2 p-6 text-center text-brand-800">
      <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
      <span>{title ?? t('common.loading')}</span>
      {description && <p className="text-sm text-brand-700">{description}</p>}
      <div aria-hidden="true" className="mt-2 w-full max-w-md space-y-2">
        <SkeletonBlock className="h-4 w-full" />
        <SkeletonBlock className="h-4 w-4/5" />
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, description, action }: StateProps) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center gap-2 rounded-card bg-white p-6 text-center text-brand-800 shadow-card">
      <EmptyIllustration />
      <p className="font-semibold">{title ?? t('common.empty')}</p>
      {description && <p className="text-sm text-brand-700">{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title, description, action }: StateProps) {
  const { t } = useLanguage();
  return (
    <div role="alert" className="flex flex-col items-center gap-2 rounded-card border border-red-800 bg-white p-6 text-center text-brand-800">
      <AlertCircle aria-hidden="true" className="h-8 w-8 text-red-700" />
      <p className="font-semibold">{title ?? t('common.error')}</p>
      {description && <p className="text-sm text-brand-700">{description}</p>}
      {action}
    </div>
  );
}
