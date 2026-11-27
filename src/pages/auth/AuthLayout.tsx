import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import BrandLogo from '../../components/layout/BrandLogo';
import { Card, focusRing } from '../../components/ui';
import { NoIndexSeo } from '../../seo';

interface Props {
  title: string;
  intro?: string;
  children: ReactNode;
}

/** Shared frame for /login, /signup and the recovery pages. Never indexed. */
export default function AuthLayout({ title, intro, children }: Props) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-ivory-50 px-4 py-10 text-brand-900">
      <NoIndexSeo title={`${title} · SHEGUARD`} />
      <Link to="/" className={`mb-6 flex items-center gap-2 rounded text-xl font-bold text-brand-800 ${focusRing}`}>
        <BrandLogo size={48} />
        <span>SHEGUARD</span>
      </Link>
      <main className="w-full max-w-md space-y-4">
        <Card className="space-y-4 border border-gold-500/40 p-6">
          <h1 className="text-2xl font-bold text-brand-800">{title}</h1>
          {intro && <p className="text-sm text-brand-700">{intro}</p>}
          {children}
        </Card>
        <p className="text-center text-sm text-brand-700">
          SHEGUARD works without an account. <Link to="/dashboard" className={`font-semibold underline ${focusRing}`}>Continue without signing in</Link>
        </p>
      </main>
    </div>
  );
}
