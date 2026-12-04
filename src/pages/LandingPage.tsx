import { Link } from 'react-router-dom';
import { Bot, Check, EyeOff, Hand, Lock, Smartphone, Trash2, WifiOff } from 'lucide-react';
import { useLanguage } from '../i18n';
import { FeatureArt, HeroOrbs, MiniAvatar, focusRing } from '../components/ui';
import { PhoneMockup } from '../components/public';
import { PUBLIC_FEATURES } from './public/content';

const primaryCta = `inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-rose-gradient px-7 py-3 font-semibold text-brand-900 shadow-lift hover:brightness-105 sm:w-auto ${focusRing}`;
const secondaryCta = `inline-flex min-h-[48px] w-full items-center justify-center rounded-full border border-white/70 px-7 py-3 font-semibold text-white hover:bg-white/10 sm:w-auto ${focusRing}`;
const FEATURE_IDS = ['sos', 'contacts', 'journey', 'offline', 'services', 'girl-ai'];
const STEPS = [
  { n: 1, title: 'Add your people', body: 'Save the contacts you trust. It takes a minute.' },
  { n: 2, title: 'Get ready', body: 'Explore the Offline Safety Center and plan your journeys.' },
  { n: 3, title: 'Stay in control', body: 'In a hard moment, SOS prepares your message. You review and send.' },
];
const FAQ_TEASER = [
  { q: 'Do I need an account?', a: 'No. Everything core works without one.' },
  { q: 'Does it work offline?', a: 'Yes. The Offline Safety Center, emergency numbers and fake call open without a connection.' },
  { q: 'Does SHEGUARD replace emergency services?', a: 'No. In danger, call your local emergency number first.' },
];

export default function LandingPage() {
  const { t } = useLanguage();
  const features = PUBLIC_FEATURES.filter((f) => FEATURE_IDS.includes(f.id));
  return (
    <main>
      <section className="bg-hero relative overflow-hidden text-white" aria-labelledby="landing-hero">
        <HeroOrbs className="pointer-events-none absolute -left-32 -top-24 h-[34rem] w-[34rem]" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:py-20 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="text-center lg:text-start">
            <img
              src="/brand/sheguard-logo-header@2x.webp"
              width={112}
              height={112}
              alt=""
              className="mx-auto h-24 w-24 rounded-full shadow-lift ring-4 ring-white/15 sm:h-28 sm:w-28 lg:mx-0"
            />
            <h1 id="landing-hero" className="mt-5 text-4xl font-bold leading-tight sm:text-6xl">
              {t('app.name')}
            </h1>
            <p className="mt-3 font-display text-2xl font-semibold text-[#f1c4b0] sm:text-3xl" data-testid="landing-tagline">
              {t('app.tagline')}
            </p>
            <p className="mx-auto mt-4 max-w-xl text-base text-brand-50 sm:text-lg lg:mx-0">{t('landing.heroSub')}</p>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link className={primaryCta} to="/dashboard">
                {t('landing.open')}
              </Link>
              <Link className={secondaryCta} to="/pricing">
                {t('landing.ctaPricing')}
              </Link>
            </div>
          </div>
          <div className="float-y relative hidden sm:block">
            <PhoneMockup />
          </div>
        </div>
      </section>

      <section aria-label="Highlights" className="border-b border-brand-900/5 bg-white">
        <ul className="mx-auto grid max-w-6xl grid-cols-2 gap-4 px-4 py-6 text-sm font-semibold text-brand-800 md:grid-cols-4">
          {[
            [WifiOff, 'Works offline'],
            [Smartphone, 'No account needed'],
            [Hand, 'You send, always'],
            [Lock, 'Private by design'],
          ].map(([Icon, label]) => {
            const I = Icon as typeof Lock;
            return (
              <li key={label as string} className="flex items-center gap-3">
                <span className="icon-tile">
                  <I className="h-5 w-5" aria-hidden="true" />
                </span>
                {label as string}
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mx-auto max-w-6xl space-y-16 px-4 py-12 sm:space-y-24 sm:py-20">
        <section aria-labelledby="landing-features">
          <div className="mx-auto max-w-2xl text-center">
            <h2 id="landing-features" className="text-3xl font-bold text-brand-800 sm:text-4xl">
              {t('landing.featuresTitle')}
            </h2>
            <p className="mt-3 text-brand-700">{t('landing.problemBody')}</p>
          </div>
          <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <li key={f.id}>
                <article className="card-hover h-full overflow-hidden rounded-card border border-brand-900/5 bg-white shadow-card">
                  <div className="bg-gradient-to-b from-[#fbeceb] to-[#f6ddd8] px-6 pt-5 dark:from-[#3a1d29] dark:to-[#2d1722]">
                    <FeatureArt kind={f.art} />
                  </div>
                  <div className="p-5">
                    <h3 className="font-display text-xl font-bold text-brand-800">{f.title}</h3>
                    <p className="mt-1.5 text-sm text-brand-700">{f.body}</p>
                  </div>
                </article>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-center">
            <Link className={`rounded font-semibold text-brand-700 underline underline-offset-4 ${focusRing}`} to="/features">
              Explore all features
            </Link>
          </p>
        </section>

        <section aria-labelledby="landing-how">
          <h2 id="landing-how" className="text-center text-3xl font-bold text-brand-800 sm:text-4xl">
            Ready in three steps
          </h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-card border border-brand-900/5 bg-white p-6 shadow-card">
                <span className="bg-brand-gradient flex h-11 w-11 items-center justify-center rounded-full font-display text-lg font-bold text-white">{s.n}</span>
                <h3 className="mt-4 font-display text-xl font-bold text-brand-800">{s.title}</h3>
                <p className="mt-1.5 text-sm text-brand-700">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="landing-girlai" className="bg-brand-gradient overflow-hidden rounded-[2rem] text-white shadow-lift">
          <div className="grid items-center gap-8 p-8 sm:p-12 md:grid-cols-[auto_1fr]">
            <div className="mx-auto flex flex-col items-center gap-3">
              <MiniAvatar className="h-32 w-32 rounded-full ring-4 ring-white/20 sm:h-40 sm:w-40" />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                <Bot className="h-3.5 w-3.5" aria-hidden="true" /> Girl AI
              </span>
            </div>
            <div>
              <h2 id="landing-girlai" className="text-3xl font-bold sm:text-4xl">
                {t('landing.girlAiTitle')}
              </h2>
              <p className="mt-3 max-w-xl text-brand-50">{t('landing.girlAiBody')}</p>
              <div className="mt-5 space-y-2 text-sm">
                <p className="max-w-sm rounded-2xl rounded-es-sm bg-white/15 px-4 py-2.5">I feel uneasy walking home tonight.</p>
                <p className="ms-auto max-w-sm rounded-2xl rounded-ee-sm bg-[#fffdfc] px-4 py-2.5 text-[#480818]">
                  I am here with you. Let us make a quick plan: who can you call, and what is the safest route?
                </p>
              </div>
              <p className="mt-4 text-xs text-brand-50">Girl AI is a companion, not a doctor or an emergency service.</p>
            </div>
          </div>
        </section>

        <section aria-labelledby="landing-privacy" className="grid items-center gap-10 md:grid-cols-2">
          <div>
            <span className="icon-tile">
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 id="landing-privacy" className="mt-4 text-3xl font-bold text-brand-800 sm:text-4xl">
              {t('landing.privacyTitle')}
            </h2>
            <p className="mt-3 text-brand-700">
              <Link className={`rounded font-semibold underline underline-offset-4 ${focusRing}`} to="/privacy-and-security">
                Read how we protect your data
              </Link>
            </p>
          </div>
          <ul className="space-y-3">
            {[t('landing.privacy1'), t('landing.privacy2'), t('landing.privacy3')].map((line) => (
              <li key={line} className="flex items-start gap-3 rounded-2xl border border-brand-900/5 bg-white p-4 shadow-card">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-900">
                  <Check className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-sm text-brand-800">{line}</span>
              </li>
            ))}
            <li className="flex items-center gap-2 ps-1 text-xs text-brand-700">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete everything anytime from Settings.
            </li>
          </ul>
        </section>

        <section aria-labelledby="landing-pricing" className="text-center">
          <h2 id="landing-pricing" className="text-3xl font-bold text-brand-800 sm:text-4xl">
            Free to stay safe
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-brand-700">
            Every safety tool is free. Premium and organization plans are coming later.
          </p>
          <Link className={`mt-6 inline-flex min-h-[48px] items-center rounded-full bg-brand-700 px-7 font-semibold text-white shadow-card hover:bg-brand-800 ${focusRing}`} to="/pricing">
            {t('landing.ctaPricing')}
          </Link>
        </section>

        <section aria-labelledby="landing-faq" className="mx-auto max-w-3xl">
          <h2 id="landing-faq" className="text-center text-3xl font-bold text-brand-800">
            Quick answers
          </h2>
          <div className="mt-6 space-y-3">
            {FAQ_TEASER.map((f) => (
              <details key={f.q} className="group rounded-2xl border border-brand-900/5 bg-white p-4 shadow-card">
                <summary className={`cursor-pointer rounded font-semibold text-brand-800 ${focusRing}`}>{f.q}</summary>
                <p className="mt-2 text-sm text-brand-700">{f.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-5 text-center text-sm">
            <Link className={`rounded font-semibold text-brand-700 underline underline-offset-4 ${focusRing}`} to="/faq">
              More answers
            </Link>
          </p>
        </section>

        <section className="bg-hero rounded-[2rem] p-8 text-center text-white shadow-lift sm:p-14" aria-labelledby="landing-cta">
          <h2 id="landing-cta" className="text-3xl font-bold sm:text-4xl">
            {t('landing.ctaTitle')}
          </h2>
          <p className="mt-3 text-brand-50">{t('landing.ctaBody')}</p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link className={primaryCta} to="/dashboard">
              {t('landing.open')}
            </Link>
            <Link className={secondaryCta} to="/about">
              {t('landing.ctaAbout')}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
