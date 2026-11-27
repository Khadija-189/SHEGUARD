import { useLanguage } from '../../i18n';
import { Alert } from '../ui';
/** Persistent banner shown while Test_Mode is on (Req 6.13). */
export default function TestModeBanner() {
  const { t } = useLanguage();
  return <Alert variant="info">{t('sos.testBanner')}</Alert>;
}
