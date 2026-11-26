import { useLanguage } from '../../i18n';

/** Persistent banner shown while Test_Mode is on (Req 6.13). */
export default function TestModeBanner() {
  const { t } = useLanguage();
  return (
    <div role="status" className="rounded-card border-2 border-dashed border-brand-700 bg-accent-100 p-3 text-center font-bold">
      {t('sos.testBanner')}
    </div>
  );
}
