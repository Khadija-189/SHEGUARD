import { useLanguage } from '../i18n';
import FloatingSosScopeNotice from '../components/layout/FloatingSosScopeNotice';
import NoGuaranteedDeliveryNotice from '../components/common/NoGuaranteedDeliveryNotice';
import { Card } from '../components/ui';
import { PageHero, StatusBadge } from '../components/public';

function List({ prefix, count }: { prefix: string; count: number }) {
  const { t } = useLanguage();
  return (
    <ul className="mt-2 list-disc space-y-1 ps-5">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>{t(`${prefix}${i + 1}`)}</li>
      ))}
    </ul>
  );
}

export default function AboutPage() {
  const { t } = useLanguage();
  return (
    <>
      <PageHero title={t('page.about')} intro={t('app.tagline')} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
        <Card as="section" aria-labelledby="about-mission">
          <h2 id="about-mission" className="text-xl font-bold">{t('about.missionTitle')}</h2>
          <p className="mt-2">{t('about.missionBody')}</p>
        </Card>
        <Card as="section" aria-labelledby="about-implemented">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="about-implemented" className="text-xl font-bold">{t('about.implementedTitle')}</h2>
            <StatusBadge status="completed" />
          </div>
          <List prefix="about.implemented" count={4} />
        </Card>
        <Card as="section" aria-labelledby="about-limits">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="about-limits" className="text-xl font-bold">{t('about.limitsTitle')}</h2>
            <StatusBadge status="native" />
          </div>
          <List prefix="about.limit" count={5} />
          <NoGuaranteedDeliveryNotice />
          <FloatingSosScopeNotice />
        </Card>
        <Card as="section" aria-labelledby="about-roadmap">
          <h2 id="about-roadmap" className="text-xl font-bold">{t('about.roadmapTitle')}</h2>
          <p className="mt-2">{t('about.roadmapIntro')}</p>
          <List prefix="about.roadmap" count={4} />
        </Card>
      </main>
    </>
  );
}
