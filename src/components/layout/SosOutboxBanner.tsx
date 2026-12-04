import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n';
import { Alert } from '../ui';
import { OUTBOX_EVENT, pendingOutboxCount } from '../../services/sosAlertService';

/** Tells the user that a saved SOS is waiting for internet, and when it has been sent. Shown on every page. */
export default function SosOutboxBanner() {
  const { t } = useLanguage();
  const [pending, setPending] = useState(0);
  const [justSent, setJustSent] = useState(false);

  useEffect(() => {
    let live = true;
    const check = (ev?: Event) => {
      void pendingOutboxCount().then((n) => live && setPending(n));
      const sent = (ev as CustomEvent<{ sent?: number }> | undefined)?.detail?.sent ?? 0;
      if (sent > 0) setJustSent(true);
    };
    check();
    window.addEventListener(OUTBOX_EVENT, check);
    window.addEventListener('online', check);
    window.addEventListener('offline', check);
    return () => {
      live = false;
      window.removeEventListener(OUTBOX_EVENT, check);
      window.removeEventListener('online', check);
      window.removeEventListener('offline', check);
    };
  }, []);

  if (pending > 0) {
    return (
      <div role="status" data-testid="outbox-pending" className="mx-auto w-full max-w-6xl px-4 pt-2">
        <Alert variant="warning">{t('sos.outboxPending')}</Alert>
      </div>
    );
  }
  if (justSent) {
    return (
      <div role="status" data-testid="outbox-sent" className="mx-auto w-full max-w-6xl px-4 pt-2">
        <Alert variant="success">{t('sos.outboxSent')}</Alert>
      </div>
    );
  }
  return null;
}
