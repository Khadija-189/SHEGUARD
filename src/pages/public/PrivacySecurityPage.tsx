import { Check } from 'lucide-react';
import AiDisclosure from '../../components/girlAi/AiDisclosure';
import { Card } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';

const PROMISES = [
  { title: 'Your safety data stays on your device', body: 'Contacts, journeys, incident notes and settings live on your device unless you create an account. Clear them anytime from Settings.' },
  { title: 'Sensitive account data is encrypted', body: 'If you create an account, sensitive fields are encrypted with AES-256-GCM on our servers.' },
  { title: 'You decide what to share', body: 'Your location is read only when you use SOS or a location feature, and nothing is sent without your tap. There is no background tracking.' },
  { title: 'Delete everything anytime', body: 'Remove your local data and your account from Settings whenever you like.' },
];

export default function PrivacySecurityPage() {
  return (
    <>
      <PageHero title="Privacy & security" intro="Private by design. You stay in control of your data." />
      <PageBody>
        <ul className="grid gap-4 md:grid-cols-2">
          {PROMISES.map((p) => (
            <li key={p.title}>
              <article className="flex h-full gap-4 rounded-card border border-brand-900/5 bg-white p-5 shadow-card">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-100 text-green-900">
                  <Check className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-brand-800">{p.title}</h2>
                  <p className="mt-1 text-sm text-brand-700">{p.body}</p>
                </div>
              </article>
            </li>
          ))}
        </ul>
        <section aria-labelledby="good-to-know" className="space-y-4">
          <h2 id="good-to-know" className="text-2xl font-bold text-brand-800">
            Good to know
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Card as="article">
              <h3 className="font-display text-lg font-bold">On-device storage</h3>
              <p className="mt-2 text-sm">Data kept on your device uses your browser storage and is not separately encrypted. Use your phone or browser lock, and clear your data on shared devices.</p>
            </Card>
            <Card as="article">
              <h3 className="font-display text-lg font-bold">Girl AI conversations</h3>
              <AiDisclosure variant="privacy" className="mt-2 text-sm" />
            </Card>
            <Card as="article" data-testid="analytics-disclosure" className="md:col-span-2">
              <h3 className="font-display text-lg font-bold">Usage analytics (optional, off by default)</h3>
              <p className="mt-2 text-sm">Only if you are signed in and turn on the Analytics consent in Settings, SHEGUARD records which page names (no query strings) and which features (SOS test run, journey started, Girl AI message sent, cycle record added) you use. Each event stores just the event name, the day and your account id. It never includes message text, location, contacts, or cycle details. Nothing is sent if your browser signals Do Not Track or Global Privacy Control. Administrators see only aggregate counts, and groups smaller than 5 are shown as &quot;&lt;5&quot;. SHEGUARD uses no third-party analytics or advertising trackers. You can revoke consent at any time.</p>
            </Card>
          </div>
        </section>
      </PageBody>
    </>
  );
}
