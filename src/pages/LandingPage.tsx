import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  Building2,
  EyeOff,
  MapPin,
  Route,
  ShieldCheck,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { useLanguage } from '../i18n';

const FEATURES: Array<{ icon: LucideIcon; key: string }> = [
  { icon: AlertTriangle, key: 'sos' },
  { icon: Users, key: 'contacts' },
  { icon: Route, key: 'journey' },
  { icon: Building2, key: 'services' },
  { icon: MapPin, key: 'places' },
];

export default function LandingPage() {
  const { t } = useLanguage();
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-8 sm:py-12">
      <section className="text-center" aria-labelledby="landing-hero">
        <ShieldCheck className="mx-auto h-12 w-12" aria-hidden="true" />
        <h1 id="landing-hero" className="mt-3 text-4xl font-bold sm:text-5xl">
          {t('app.name')}
        </h1>
        <p className="mt-3 text-xl font-semibold sm:text-2xl" data-testid="landing-tagline">
          {t('app.tagline')}
        </p>
        <p className="mx-auto mt-4 max-w-2xl text-base opacity-80 sm:text-lg">
          {t('landing.heroSub')}
        </p>
        <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            className="w-full rounded-lg bg-black px-6 py-3 font-semibold text-white sm:w-auto"
            to="/dashboard"
          >
            {t('landing.open')}
          </Link>
          <Link className="w-full rounded-lg border px-6 py-3 font-semibold sm:w-auto" to="/pricing">
            {t('landing.ctaPricing')}
          </Link>
        </div>
      </section>

      <section aria-labelledby="landing-problem">
        <h2 id="landing-problem" className="text-2xl font-bold">
          {t('landing.problemTitle')}
        </h2>
        <p className="mt-2 max-w-3xl opacity-90">{t('landing.problemBody')}</p>
      </section>

      <section aria-labelledby="landing-features">
        <h2 id="landing-features" className="text-2xl font-bold">
          {t('landing.featuresTitle')}
        </h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, key }) => (
            <li key={key} className="rounded-lg border p-4">
              <Icon className="h-6 w-6" aria-hidden="true" />
              <h3 className="mt-2 font-semibold">{t(`landing.feature.${key}`)}</h3>
              <p className="mt-1 text-sm opacity-80">{t(`landing.feature.${key}Body`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border p-4" aria-labelledby="landing-offline">
          <WifiOff className="h-6 w-6" aria-hidden="true" />
          <h2 id="landing-offline" className="mt-2 text-xl font-bold">
            {t('landing.offlineTitle')}
          </h2>
          <p className="mt-1 text-sm opacity-90">{t('landing.offlineBody')}</p>
        </div>
        <div className="rounded-lg border p-4" aria-labelledby="landing-girlai">
          <Bot className="h-6 w-6" aria-hidden="true" />
          <h2 id="landing-girlai" className="mt-2 text-xl font-bold">
            {t('landing.girlAiTitle')}
          </h2>
          <p className="mt-1 text-sm opacity-90">{t('landing.girlAiBody')}</p>
        </div>
      </section>

      <section aria-labelledby="landing-privacy">
        <EyeOff className="h-6 w-6" aria-hidden="true" />
        <h2 id="landing-privacy" className="mt-2 text-2xl font-bold">
          {t('landing.privacyTitle')}
        </h2>
        <ul className="mt-3 list-disc space-y-1 ps-5">
          <li>{t('landing.privacy1')}</li>
          <li>{t('landing.privacy2')}</li>
          <li>{t('landing.privacy3')}</li>
        </ul>
      </section>

      <section className="rounded-lg border p-6 text-center" aria-labelledby="landing-cta">
        <h2 id="landing-cta" className="text-2xl font-bold">
          {t('landing.ctaTitle')}
        </h2>
        <p className="mt-2 opacity-80">{t('landing.ctaBody')}</p>
        <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            className="w-full rounded-lg bg-black px-6 py-3 font-semibold text-white sm:w-auto"
            to="/dashboard"
          >
            {t('landing.open')}
          </Link>
          <Link className="w-full rounded-lg border px-6 py-3 font-semibold sm:w-auto" to="/pricing">
            {t('landing.ctaPricing')}
          </Link>
          <Link className="underline" to="/about">
            {t('landing.ctaAbout')}
          </Link>
        </div>
      </section>
    </main>
  );
}
