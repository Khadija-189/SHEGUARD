import { Link } from 'react-router-dom';
import { useLanguage } from '../../i18n';

const LINKS = [
  { to: '/safe-places', key: 'footer.safePlaces' },
  { to: '/incident-documentation', key: 'footer.incidents' },
  { to: '/safety-center#fake-call', key: 'footer.fakeCall' },
  { to: '/safety-center', key: 'footer.safetyCenter' },
  { to: '/pricing', key: 'footer.pricing' },
  { to: '/about', key: 'footer.about' },
  { to: '/settings', key: 'footer.settings' },
] as const;

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="bg-plum-900 text-lavender-100">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 pb-24 text-sm">
        <nav aria-label={t('footer.links')}>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {LINKS.map((l) => (
              <li key={l.key}>
                <Link className="underline hover:text-white" to={l.to}>{t(l.key)}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <p>{t('footer.disclaimer')}</p>
      </div>
    </footer>
  );
}
