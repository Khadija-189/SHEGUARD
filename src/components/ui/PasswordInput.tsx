import { useState, type InputHTMLAttributes } from 'react';
import { focusRing } from './focus';
/** Password field with a show/hide toggle. Props (id, aria-*) are forwarded to the input so FormField works unchanged. */
export default function PasswordInput({ className = '', ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input {...rest} type={shown ? 'text' : 'password'} className={`${className} pe-16`} />
      <button
        type="button"
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
        className={`absolute end-1.5 top-1/2 min-h-[36px] -translate-y-1/2 rounded-full px-3 text-sm font-semibold text-brand-700 hover:bg-blush-100 ${focusRing}`}
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}
