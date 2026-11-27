import type { ReactNode } from 'react';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'error';

interface Props {
  variant?: BadgeVariant;
  children: ReactNode;
}

// Status is always conveyed by visible text, never colour alone.
const styles: Record<BadgeVariant, string> = {
  neutral: 'bg-blush-100 text-brand-800', // 11.44:1
  success: 'bg-green-100 text-green-900', // 8.30:1
  warning: 'bg-amber-100 text-amber-900', // 8.15:1
  error: 'bg-red-100 text-red-900', // 8.20:1
};

export default function Badge({ variant = 'neutral', children }: Props) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[variant]}`}>{children}</span>;
}
