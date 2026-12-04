import type { InputHTMLAttributes } from 'react';
interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}
/** iOS-style switch built on a native checkbox: keyboard, label and test ids behave exactly like a checkbox. */
export default function Toggle({ label, description, className = '', ...rest }: Props) {
  return (
    <label className={`flex min-h-[48px] cursor-pointer items-center justify-between gap-4 py-2 ${className}`}>
      <span>
        <span className="block font-medium text-brand-800">{label}</span>
        {description && <span className="block text-sm text-brand-700">{description}</span>}
      </span>
      <span className="relative inline-flex shrink-0">
        <input type="checkbox" className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer appearance-none opacity-0" {...rest} />
        <span
          aria-hidden="true"
          className="h-7 w-12 rounded-full bg-[#b9a0a6] transition-colors peer-checked:bg-brand-700 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold-600"
        />
        <span
          aria-hidden="true"
          className="absolute start-0.5 top-0.5 h-6 w-6 rounded-full bg-[#fffdfc] shadow transition-transform peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5"
        />
      </span>
    </label>
  );
}
