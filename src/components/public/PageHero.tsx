import type { ReactNode } from 'react';
import { HeroOrbs } from '../ui/illustrations';
/** Burgundy hero band used at the top of every public page. */
export default function PageHero({ title, intro, children }: { title: string; intro?: string; children?: ReactNode }) {
  return (
    <section className="bg-hero relative overflow-hidden text-white">
      <HeroOrbs className="pointer-events-none absolute -right-24 -top-24 h-[26rem] w-[26rem] opacity-80" />
      <div className="relative mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <h1 className="text-3xl font-bold sm:text-5xl">{title}</h1>
        {intro && <p className="mt-3 max-w-2xl text-lg text-brand-50">{intro}</p>}
        {children && <div className="mt-6">{children}</div>}
      </div>
    </section>
  );
}
export function PageBody({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:py-14">{children}</main>;
}
