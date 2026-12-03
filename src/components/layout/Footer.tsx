import { Link } from 'react-router-dom';
import { useLanguage } from '../../i18n';
import { isStandalone } from '../../pwa/install';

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
  const standalone = isStandalone(); // installed app: no marketing links, keep the safety disclaimer
  return (
    <footer className="bg-brand-900 text-brand-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] text-sm lg:pb-24">
        {!standalone && (
        <nav aria-label={t('footer.links')}>
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {LINKS.map((l) => (
              <li key={l.key}>
                <Link className="underline hover:text-white" to={l.to}>{t(l.key)}</Link>
              </li>
            ))}
          </ul>
        </nav>
        )}
        <p>{t('footer.disclaimer')}</p>
      </div>
    </footer>
  );
}
