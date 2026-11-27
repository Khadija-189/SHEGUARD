import { Card } from '../../components/ui';
import { PageBody, PageHero, StatusBadge, StatusLegend } from '../../components/public';
import { PUBLIC_FEATURES } from './content';

export default function FeaturesPage() {
  return (
    <>
      <PageHero title="Features" intro="What SHEGUARD does today, and what still needs configuration or a native app." />
      <PageBody>
        <StatusLegend />
        <ul className="grid gap-4 sm:grid-cols-2">
          {PUBLIC_FEATURES.map((f) => (
            <li key={f.id}>
              <Card as="article" className="h-full">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold">{f.title}</h2>
                  <StatusBadge status={f.status} />
                </div>
                <p className="mt-2 text-sm">{f.body}</p>
              </Card>
            </li>
          ))}
        </ul>
      </PageBody>
    </>
  );
}
