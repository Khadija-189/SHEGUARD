import type { ButtonHTMLAttributes, Ref } from 'react';
import { Loader2 } from 'lucide-react';
import { focusRing } from './focus';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand-700 text-white shadow-[0_6px_16px_-6px_rgba(104,40,56,0.6)] hover:bg-brand-800', // 10.77:1
  secondary: 'border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100', // 10.09:1
  ghost: 'bg-transparent text-brand-700 hover:bg-blush-100',
  danger: 'bg-red-700 text-white hover:bg-red-800', // 6.47:1
};

export default function Button({ variant = 'primary', loading = false, disabled, className = '', children, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${focusRing} ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  );
}
