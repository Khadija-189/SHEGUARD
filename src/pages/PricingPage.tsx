import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useLanguage } from '../i18n';
import { focusRing } from '../components/ui';
import { PageHero } from '../components/public';

interface Plan {
  id: 'free' | 'premium' | 'organization';
  name: string;
  summary: string;
  features: string[];
  cta: string;
  to: string;
}

const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    summary: 'Everything you need to stay safe.',
    features: ['Emergency SOS', 'Trusted contacts', 'Offline Safety Center', 'Emergency services directory', 'Journey planner and check-ins', 'Girl AI companion'],
    cta: 'Get started free',
    to: '/signup',
  },
  {
    id: 'premium',
    name: 'Premium',
    summary: 'More depth for individuals.',
    features: ['Advanced journey planning', 'Personalization', 'Extended safety history'],
    cta: 'Join the waitlist',
    to: '/contact?topic=premium',
  },
  {
    id: 'organization',
    name: 'University / Organization',
    summary: 'For campuses and institutions.',
    features: ['Institutional safety resources', 'Configurable directory', 'Admin dashboard'],
    cta: 'Contact us',
    to: '/contact?topic=organization',
  },
];

export default function PricingPage() {
  const { t } = useLanguage();
  return (
    <>
      <PageHero title={t('page.pricing')} intro="Free – everything you need to stay safe. More plans are on the way." />
      <main className="mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <div className="grid items-stretch gap-6 lg:grid-cols-[1.25fr_1fr_1fr]">
          {PLANS.map((plan) => {
            const free = plan.id === 'free';
            return (
              <section
                key={plan.id}
                aria-labelledby={`plan-${plan.id}`}
                data-testid={`plan-${plan.id}`}
                className={
                  free
                    ? 'bg-brand-gradient relative flex flex-col rounded-[1.75rem] p-7 text-white shadow-lift ring-2 ring-[#e0a98f] sm:p-9'
                    : 'relative flex flex-col rounded-[1.75rem] border border-brand-900/5 bg-white p-7 text-brand-800 shadow-card'
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 id={`plan-${plan.id}`} className="font-display text-2xl font-bold">
                    {plan.name}
                  </h2>
                  {free ? (
                    <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">Available now</span>
                  ) : (
                    <span data-testid={`billing-${plan.id}`} className="shrink-0 whitespace-nowrap rounded-full bg-blush-100 px-3 py-1 text-xs font-semibold text-brand-800">
                      Coming soon
                    </span>
                  )}
                </div>
                <p className={`mt-2 ${free ? 'text-lg text-brand-50' : 'text-brand-700'}`}>{plan.summary}</p>
                {free && <p className="mt-4 font-display text-5xl font-bold">Free</p>}
                <ul className="mt-6 flex-1 space-y-3">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-3 text-sm">
                      <Check className={`mt-0.5 h-5 w-5 shrink-0 ${free ? 'text-[#f1c4b0]' : 'text-gold-600'}`} aria-hidden="true" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={plan.to}
                  className={`mt-8 inline-flex min-h-[48px] items-center justify-center rounded-full px-6 font-semibold ${focusRing} ${
                    free ? 'bg-rose-gradient text-brand-900 shadow-lift hover:brightness-105' : 'border border-brand-700 text-brand-700 hover:bg-blush-100'
                  }`}
                >
                  {plan.cta}
                </Link>
              </section>
            );
          })}
        </div>
        <p className="mt-8 text-center text-sm text-brand-700">No payments are taken today, and no payment details are collected.</p>
      </main>
    </>
  );
}
