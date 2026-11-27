import type { ReactNode } from 'react';

/** Burgundy hero band used at the top of every public page. */
export default function PageHero({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return (
    <section className="bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 text-white">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
        {intro && <p className="mt-3 max-w-3xl text-lg text-brand-50">{intro}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </section>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-6xl space-y-10 px-4 py-10">{children}</main>;
}
