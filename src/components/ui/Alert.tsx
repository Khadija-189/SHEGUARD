import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

interface Props {
  variant?: AlertVariant;
  title?: string;
  children?: ReactNode;
}

// Contrast: info 11.44:1, success 8.30:1, warning 8.15:1, error 8.20:1.
const styles: Record<AlertVariant, { box: string; Icon: typeof Info }> = {
  info: { box: 'border-brand-700 bg-blush-100 text-brand-800', Icon: Info },
  success: { box: 'border-green-800 bg-green-100 text-green-900', Icon: CheckCircle2 },
  warning: { box: 'border-amber-800 bg-amber-100 text-amber-900', Icon: AlertTriangle },
  error: { box: 'border-red-800 bg-red-100 text-red-900', Icon: AlertCircle },
};

export default function Alert({ variant = 'info', title, children }: Props) {
  const { box, Icon } = styles[variant];
  return (
    <div role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'} className={`flex gap-3 rounded-card border p-4 ${box}`}>
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-sm">{children}</div>}
      </div>
    </div>
  );
}
