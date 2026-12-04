import type { ReactNode } from 'react';
interface Props {
  title: string;
  description?: string;
  children?: ReactNode;
}
/** Consistent in-app page header: one h1, optional supporting sentence. */
export default function PageHeader({ title, description, children }: Props) {
  return (
    <header className="space-y-1">
      <h1 className="text-2xl font-bold text-brand-800 sm:text-3xl">{title}</h1>
      {description && <p className="text-sm text-brand-700">{description}</p>}
      {children}
    </header>
  );
}
