import { Link } from 'react-router-dom';
import { FeatureArt, focusRing } from '../../components/ui';
import { PageBody, PageHero } from '../../components/public';
import { PUBLIC_FEATURES } from './content';

export default function FeaturesPage() {
  return (
    <>
      <PageHero title="Features" intro="Calm, practical tools for the moments you want to feel prepared." />
      <PageBody>
        <ul className="grid gap-5 sm:grid-cols-2">
          {PUBLIC_FEATURES.map((f) => (
            <li key={f.id}>
              <article className="card-hover h-full overflow-hidden rounded-card border border-brand-900/5 bg-white shadow-card">
                <div className="bg-gradient-to-b from-[#fbeceb] to-[#f6ddd8] px-6 pt-4 dark:from-[#3a1d29] dark:to-[#2d1722]">
                  <FeatureArt kind={f.art} className="h-24 w-full" />
                </div>
                <div className="p-5">
                  <h2 className="font-display text-xl font-bold text-brand-800">{f.title}</h2>
                  <p className="mt-1.5 text-sm text-brand-700">{f.body}</p>
                </div>
              </article>
            </li>
          ))}
        </ul>
        <p className="text-center">
          <Link to="/signup" className={`inline-flex min-h-[48px] items-center rounded-full bg-brand-700 px-7 font-semibold text-white shadow-card hover:bg-brand-800 ${focusRing}`}>
            Get started free
          </Link>
        </p>
      </PageBody>
    </>
  );
}
