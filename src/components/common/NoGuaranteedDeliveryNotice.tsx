import { useLanguage } from '../../i18n';

/**
 * Shared notice (Req 13.10): without internet and cellular service, calls, SMS
 * and alerts cannot be delivered; GPS may work offline but is not guaranteed.
 */
export default function NoGuaranteedDeliveryNotice() {
  const { t } = useLanguage();
  return (
    <p className="mt-4" data-testid="no-guaranteed-delivery-notice">
      {t('notice.noGuaranteedDelivery')}
    </p>
  );
}
