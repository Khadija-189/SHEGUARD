import { useLanguage } from '../i18n';
import ComingSoonBadge from '../components/common/ComingSoonBadge';
import { Card } from '../components/ui';
import MyPlanNotice from '../components/common/MyPlanNotice';
import { PageHero } from '../components/public';

interface PlanFeature {
  label: string;
  comingSoon?: boolean;
}

interface Plan {
  id: 'free' | 'premium' | 'organization';
  name: string;
  summary: string;
  features: PlanFeature[];
  cta: string;
}

const PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    summary: 'Core safety tools for everyone.',
    features: [
      { label: 'Basic SOS' },
      { label: 'Trusted contacts' },
      { label: 'Offline Safety Center' },
      { label: 'Emergency Services directory' },
      { label: 'Basic safety information' },
    ],
    cta: 'Current MVP: all features free to try',
  },
  {
    id: 'premium',
    name: 'Premium',
    summary: 'Extended tools for individual users.',
    features: [
      { label: 'Girl AI companion', comingSoon: true },
      { label: 'Advanced Journey Planner', comingSoon: true },
      { label: 'Personalization', comingSoon: true },
      { label: 'Extended Safety History', comingSoon: true },
      { label: 'Advanced safety tools', comingSoon: true },
    ],
    cta: 'Coming soon',
  },
  {
    id: 'organization',
    name: 'University / Organization',
    summary: 'For campuses and institutions.',
    features: [
      { label: 'Institutional safety resources', comingSoon: true },
      { label: 'Configurable directory', comingSoon: true },
      { label: 'Organization information', comingSoon: true },
      { label: 'Optional journey coordination', comingSoon: true },
      { label: 'Admin dashboard', comingSoon: true },
    ],
    cta: 'Coming soon',
  },
];

export default function PricingPage() {
  const { t } = useLanguage();
  return (
    <>
      <PageHero
        title={t('page.pricing')}
        intro="Plan details are informational only. No payment is taken, no payment details are collected, and no subscription is active."
      />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="mb-4">
          <MyPlanNotice />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => (
            <Card
              key={plan.id}
              aria-labelledby={`plan-${plan.id}`}
              data-testid={`plan-${plan.id}`}
              className={plan.id === 'free' ? 'border-2 border-gold-500' : ''}
            >
              <h2 id={`plan-${plan.id}`} className="text-xl font-semibold">
                {plan.name}
              </h2>
              <p className="mt-1">{plan.summary}</p>
              {plan.id !== 'free' && (
                <p data-testid={`billing-${plan.id}`} className="mt-1 text-sm font-semibold">
                  Planned – not implemented
                </p>
              )}
              <ul className="mt-3 space-y-2">
                {plan.features.map((f) => (
                  <li key={f.label} className="flex items-center gap-2">
                    <span>{f.label}</span>
                    {f.comingSoon && <ComingSoonBadge />}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                disabled
                className="mt-4 w-full cursor-not-allowed rounded-full border border-brand-700 px-3 py-2 font-semibold text-brand-700 opacity-70"
              >
                {plan.cta}
              </button>
            </Card>
          ))}
        </div>
      </main>
    </>
  );
}
