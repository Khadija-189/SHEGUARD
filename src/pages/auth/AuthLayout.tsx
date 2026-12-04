import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import BrandLogo from '../../components/layout/BrandLogo';
import { HeroOrbs, focusRing } from '../../components/ui';
import { NoIndexSeo } from '../../seo';
interface Props {
  title: string;
  intro?: string;
  children: ReactNode;
}
const POINTS = ['Works without an account, even offline', 'Your safety data stays on your device', 'You review and send every message'];
/** Shared frame for /login, /signup and the recovery pages: split layout on desktop, card on mobile. Never indexed. */
export default function AuthLayout({ title, intro, children }: Props) {
  return (
    <div className="grid min-h-screen bg-ivory-50 text-brand-900 lg:grid-cols-[1.05fr_1fr]">
      <NoIndexSeo title={`${title} · SHEGUARD`} />
      <aside className="bg-hero relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <HeroOrbs className="pointer-events-none absolute -right-24 -top-24 h-[30rem] w-[30rem]" />
        <Link to="/" className={`relative flex w-fit items-center gap-3 rounded-full font-display text-2xl font-bold ${focusRing}`}>
          <BrandLogo size={56} />
          SHEGUARD
        </Link>
        <div className="relative max-w-md">
          <p className="font-display text-4xl font-bold leading-tight">Your Safety, Your Power.</p>
          <ul className="mt-8 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-brand-50">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/15">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-brand-50">SHEGUARD does not replace emergency services.</p>
      </aside>
      <div className="flex flex-col items-center justify-center px-4 py-10">
        <Link to="/" className={`mb-6 flex items-center gap-2.5 rounded-full font-display text-xl font-bold text-brand-800 lg:hidden ${focusRing}`}>
          <BrandLogo size={48} />
          <span>SHEGUARD</span>
        </Link>
        <main className="w-full max-w-md space-y-4">
          <div className="space-y-4 rounded-[1.5rem] border border-brand-900/5 bg-white p-6 text-brand-800 shadow-lift sm:p-8">
            <h1 className="text-3xl font-bold text-brand-800">{title}</h1>
            {intro && <p className="text-sm text-brand-700">{intro}</p>}
            {children}
          </div>
          <p className="text-center text-sm text-brand-700">
            <Link to="/dashboard" className={`rounded font-semibold underline underline-offset-4 ${focusRing}`}>
              Continue without signing in
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
}
