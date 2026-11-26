import { Link } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import { MORE_LINKS } from './moreLinksData';

/** Card of secondary links (Safe Places, Incidents, Fake Call, Pricing, About). */
export default function MoreLinks() {
  const { t } = useLanguage();
  return (
    <section aria-labelledby="more-links-h" className="space-y-3 rounded-card bg-white p-5 shadow-card">
      <h2 id="more-links-h" className="text-lg font-semibold">{t('more.title')}</h2>
      <ul className="flex flex-wrap gap-2">
        {MORE_LINKS.map((l) => (
          <li key={l.key}>
            <Link
              to={l.to}
              className="inline-flex items-center rounded-full border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-lavender-100"
            >
              {t(l.labelKey)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
