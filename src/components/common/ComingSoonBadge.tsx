import { useLanguage } from '../../i18n';

/** Labels an unimplemented control. Purely informational: performs no action. */
export default function ComingSoonBadge() {
  const { t } = useLanguage();
  return (
    <span className="inline-block rounded-full bg-accent-700 px-2 py-0.5 text-xs font-semibold text-white">
      {t('common.comingSoon')}
    </span>
  );
}
