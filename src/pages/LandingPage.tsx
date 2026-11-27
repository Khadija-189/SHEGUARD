import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  EyeOff,
  MapPin,
  Route,
  ShieldCheck,
  Users,
  WifiOff,
  Bot,
  type LucideIcon,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import { Card, focusRing } from '../components/ui';
import { StatusBadge, StatusLegend, type FeatureStatus } from '../components/public';

const FEATURES: Array<{ icon: LucideIcon; key: string; status: FeatureStatus }> = [
  { icon: AlertTriangle, key: 'sos', status: 'completed' },
  { icon: Users, key: 'contacts', status: 'completed' },
  { icon: Route, key: 'journey', status: 'completed' },
  { icon: Building2, key: 'services', status: 'completed' },
  { icon: MapPin, key: 'places', status: 'completed' },
];

const primaryCta = `inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-gold-500 px-6 py-3 font-semibold text-brand-900 hover:bg-gold-600 hover:text-white sm:w-auto ${focusRing}`;
const secondaryCta = `inline-flex min-h-[44px] w-full items-center justify-center rounded-full border border-white px-6 py-3 font-semibold text-white hover:bg-white/10 sm:w-auto ${focusRing}`;

export default function LandingPage() {
  const { t } = useLanguage();
  return (
    <main>
      <section className="bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 text-white" aria-labelledby="landing-hero">
        <div className="mx-auto max-w-5xl px-4 py-14 text-center sm:py-20">
          <ShieldCheck className="mx-auto h-12 w-12 text-gold-500" aria-hidden="true" />
          <h1 id="landing-hero" className="mt-3 text-4xl font-bold sm:text-5xl">
            {t('app.name')}
          </h1>
          <p className="mt-3 text-xl font-semibold text-gold-500 sm:text-2xl" data-testid="landing-tagline">
            {t('app.tagline')}
          </p>
          <p className="mx-auto mt-4 max-w-2xl text-base text-brand-50 sm:text-lg">{t('landing.heroSub')}</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link className={primaryCta} to="/dashboard">
              {t('landing.open')}
            </Link>
            <Link className={secondaryCta} to="/pricing">
              {t('landing.ctaPricing')}
            </Link>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:py-14">
        <section aria-labelledby="landing-problem">
          <h2 id="landing-problem" className="text-2xl font-bold text-brand-800">
            {t('landing.problemTitle')}
          </h2>
          <p className="mt-2 max-w-3xl">{t('landing.problemBody')}</p>
        </section>

        <section aria-labelledby="landing-features">
          <h2 id="landing-features" className="text-2xl font-bold text-brand-800">
            {t('landing.featuresTitle')}
          </h2>
          <div className="mt-3">
            <StatusLegend />
          </div>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, key, status }) => (
              <li key={key}>
                <Card as="article" className="h-full">
                  <Icon className="h-6 w-6 text-gold-600" aria-hidden="true" />
                  <h3 className="mt-2 font-semibold">{t(`landing.feature.${key}`)}</h3>
                  <p className="mt-1 text-sm">{t(`landing.feature.${key}Body`)}</p>
                  <div className="mt-3">
                    <StatusBadge status={status} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">
            <Link className="font-semibold underline" to="/features">
              See every feature and its status
            </Link>
          </p>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <Card as="div" aria-labelledby="landing-offline">
            <WifiOff className="h-6 w-6 text-gold-600" aria-hidden="true" />
            <h2 id="landing-offline" className="mt-2 text-xl font-bold">
              {t('landing.offlineTitle')}
            </h2>
            <p className="mt-1 text-sm">{t('landing.offlineBody')}</p>
            <div className="mt-3">
              <StatusBadge status="completed" />
            </div>
          </Card>
          <Card as="div" aria-labelledby="landing-girlai">
            <Bot className="h-6 w-6 text-gold-600" aria-hidden="true" />
            <h2 id="landing-girlai" className="mt-2 text-xl font-bold">
              {t('landing.girlAiTitle')}
            </h2>
            <p className="mt-1 text-sm">{t('landing.girlAiBody')}</p>
            <div className="mt-3">
              <StatusBadge status="awaiting" />
            </div>
          </Card>
        </section>

        <section aria-labelledby="landing-privacy">
          <EyeOff className="h-6 w-6 text-gold-600" aria-hidden="true" />
          <h2 id="landing-privacy" className="mt-2 text-2xl font-bold text-brand-800">
            {t('landing.privacyTitle')}
          </h2>
          <ul className="mt-3 list-disc space-y-1 ps-5">
            <li>{t('landing.privacy1')}</li>
            <li>{t('landing.privacy2')}</li>
            <li>{t('landing.privacy3')}</li>
          </ul>
        </section>

        <section className="rounded-card bg-brand-900 p-6 text-center text-white" aria-labelledby="landing-cta">
          <h2 id="landing-cta" className="text-2xl font-bold">
            {t('landing.ctaTitle')}
          </h2>
          <p className="mt-2 text-brand-50">{t('landing.ctaBody')}</p>
          <div className="mt-4 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link className={primaryCta} to="/dashboard">
              {t('landing.open')}
            </Link>
            <Link className={secondaryCta} to="/pricing">
              {t('landing.ctaPricing')}
            </Link>
            <Link className="underline" to="/about">
              {t('landing.ctaAbout')}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
