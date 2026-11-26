import { useLanguage } from '../../i18n';

/** Scope note for About and Settings (Req 7.4). */
export default function FloatingSosScopeNotice() {
  const { t } = useLanguage();
  return <p className="mt-4">{t('sos.floatingScopeNotice')}</p>;
}
