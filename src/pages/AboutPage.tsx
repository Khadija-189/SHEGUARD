import { useLanguage } from '../i18n';
import FloatingSosScopeNotice from '../components/layout/FloatingSosScopeNotice';
import NoGuaranteedDeliveryNotice from '../components/common/NoGuaranteedDeliveryNotice';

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
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-8">
      <h1 className="text-3xl font-bold">{t('page.about')}</h1>
      <p className="font-semibold">{t('app.tagline')}</p>
      <section aria-labelledby="about-mission">
        <h2 id="about-mission" className="text-xl font-bold">{t('about.missionTitle')}</h2>
        <p className="mt-2">{t('about.missionBody')}</p>
      </section>
      <section aria-labelledby="about-implemented">
        <h2 id="about-implemented" className="text-xl font-bold">{t('about.implementedTitle')}</h2>
        <List prefix="about.implemented" count={4} />
      </section>
      <section aria-labelledby="about-limits">
        <h2 id="about-limits" className="text-xl font-bold">{t('about.limitsTitle')}</h2>
        <List prefix="about.limit" count={5} />
        <NoGuaranteedDeliveryNotice />
        <FloatingSosScopeNotice />
      </section>
      <section aria-labelledby="about-roadmap">
        <h2 id="about-roadmap" className="text-xl font-bold">{t('about.roadmapTitle')}</h2>
        <p className="mt-2">{t('about.roadmapIntro')}</p>
        <List prefix="about.roadmap" count={4} />
      </section>
    </main>
  );
}
