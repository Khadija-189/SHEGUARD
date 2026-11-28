import { apiGet } from './apiClient';
import { getServerId } from './syncService';

export interface SosContactDelivery {
  contactId: string;
  status: string;
  updatedAt: string;
}

/** i18n key for an honest per-contact label. "Delivered" appears only for provider-confirmed delivery. */
export function deliveryLabelKey(status: string): string {
  if (status === 'delivered') return 'history.delivery.delivered';
  if (status === 'failed') return 'history.delivery.failed';
  return 'history.delivery.sent';
}

/** Per-contact delivery rows for a synced SOS record, or [] when it is not synced or the request fails. */
export async function fetchSosDeliveries(localSosId: string): Promise<SosContactDelivery[]> {
  const mapping = await getServerId('sos', localSosId);
  if (!mapping) return [];
  const res = await apiGet<{ event?: { deliveries?: SosContactDelivery[] } }>(`/api/sos/${encodeURIComponent(mapping.serverId)}`);
  return res.ok && Array.isArray(res.data?.event?.deliveries) ? res.data.event!.deliveries! : [];
}
