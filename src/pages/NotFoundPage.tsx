import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';

export default function NotFoundPage() {
  const { t } = useLanguage();
  return (
    <main>
      <h1 className="text-2xl font-bold">{t('page.notFound')}</h1>
      <Link className="mt-4 inline-block underline" to="/">
        {t('page.backHome')}
      </Link>
    </main>
  );
}
