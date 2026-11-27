import { Card } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';

const STEPS = [
  { title: 'Open the app', body: 'Use SHEGUARD in your browser or install it to your home screen. No account is needed today.' },
  { title: 'Add trusted contacts', body: 'Save the people you would reach out to. They are stored on your device.' },
  { title: 'Prepare before you need it', body: 'Browse the Offline Safety Center, set up a fake call and plan journeys.' },
  { title: 'Use SOS when needed', body: 'SOS prepares your message and location. You send it from your own messaging app, and you should also call local emergency services.' },
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHero title="How it works" intro="Four steps from first open to being ready." />
      <PageBody>
        <ol className="grid gap-4 sm:grid-cols-2">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Card as="article" className="h-full">
                <p className="text-sm font-semibold text-gold-600">Step {i + 1}</p>
                <h2 className="text-lg font-bold">{s.title}</h2>
                <p className="mt-2 text-sm">{s.body}</p>
              </Card>
            </li>
          ))}
        </ol>
      </PageBody>
    </>
  );
}
