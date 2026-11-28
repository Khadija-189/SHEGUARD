import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n';
import { Badge } from '../ui';
import { deliveryLabelKey, fetchSosDeliveries, type SosContactDelivery } from '../../services/sosDeliveryService';

/** Per-contact provider delivery states for a synced SOS record. Renders nothing when there are none. */
export default function SosDeliveryList({ localSosId }: { localSosId: string }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<SosContactDelivery[]>([]);
  useEffect(() => {
    let live = true;
    void fetchSosDeliveries(localSosId)
      .then((r) => live && setRows(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [localSosId]);
  if (rows.length === 0) return null;
  return (
    <ul className="space-y-1 text-sm" aria-live="polite">
      {rows.map((r, i) => (
        <li key={r.contactId} className="flex flex-wrap items-center gap-2">
          <span>{`${t('history.delivery.contact')} ${i + 1}`}</span>
          <Badge variant={r.status === 'delivered' ? 'success' : r.status === 'failed' ? 'error' : 'neutral'}>{t(deliveryLabelKey(r.status))}</Badge>
        </li>
      ))}
    </ul>
  );
}
