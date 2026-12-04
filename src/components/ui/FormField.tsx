import { cloneElement, useId } from 'react';
import type { ReactElement } from 'react';
import { focusRing } from './focus';

interface ControlProps {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

interface Props {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  /** A single input/select/textarea element; id and aria attributes are wired automatically. */
  children: ReactElement<ControlProps>;
}

/** Class string for native controls placed inside a FormField (brand-800 on white 14.19:1). */
export const controlClass = `w-full rounded-xl border border-brand-700/50 bg-white px-3.5 py-2.5 text-brand-800 shadow-[inset_0_1px_2px_rgba(72,8,24,0.06)] transition-shadow placeholder:text-brand-600/70 ${focusRing}`;

export default function FormField({ label, hint, error, required, children }: Props) {
  const autoId = useId();
  const id = children.props.id ?? autoId;
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold text-brand-800">
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </label>
      {cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={hintId} className="text-sm text-brand-700">{hint}</p>}
      {error && <p id={errId} role="alert" className="text-sm font-semibold text-red-800">{error}</p>}
    </div>
  );
}
