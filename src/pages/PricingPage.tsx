import { useLanguage } from '../i18n';
import ComingSoonBadge from '../components/common/ComingSoonBadge';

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
    <main>
      <h1 className="text-2xl font-bold">{t('page.pricing')}</h1>
      <p className="mt-2">
        Plan details are informational only. No payment is taken, no payment details are collected, and no
        subscription is active.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {PLANS.map((plan) => (
          <section
            key={plan.id}
            aria-labelledby={`plan-${plan.id}`}
            data-testid={`plan-${plan.id}`}
            className="rounded-2xl border p-4"
          >
            <h2 id={`plan-${plan.id}`} className="text-xl font-semibold">
              {plan.name}
            </h2>
            <p className="mt-1">{plan.summary}</p>
            <ul className="mt-3 space-y-2">
              {plan.features.map((f) => (
                <li key={f.label} className="flex items-center gap-2">
                  <span>{f.label}</span>
                  {f.comingSoon && <ComingSoonBadge />}
                </li>
              ))}
            </ul>
            <button type="button" disabled className="mt-4 w-full cursor-not-allowed rounded-xl border px-3 py-2 opacity-70">
              {plan.cta}
            </button>
          </section>
        ))}
      </div>
    </main>
  );
}
