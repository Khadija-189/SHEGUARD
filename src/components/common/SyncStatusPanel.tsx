import { useCallback, useEffect, useState } from 'react';
import {
  displayStatus,
  isSyncConfigured,
  listQueue,
  processQueue,
  removeFromQueue,
  subscribeSync,
  type SyncDisplayStatus,
} from '../../services/syncService';
import type { SyncQueueRecord } from '../../types';
import { useOnlineStatus } from '../../utils/useOnlineStatus';

const LABELS: Record<SyncDisplayStatus, string> = {
  'local-only': 'local only',
  pending: 'pending',
  error: 'sync error',
  synced: 'synced (backend acknowledged)',
};

/**
 * Per-record Sync_Queue status (Req 13.6-13.9). Queued records show as pending
 * or local only; nothing is described as delivered to a person.
 */
export default function SyncStatusPanel() {
  const online = useOnlineStatus();
  const [records, setRecords] = useState<SyncQueueRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const configured = isSyncConfigured();

  const refresh = useCallback(() => {
    listQueue()
      .then(setRecords)
      .catch(() => setRecords([]));
  }, []);

  useEffect(() => {
    refresh();
    return subscribeSync(refresh);
  }, [refresh]);

  const syncNow = async () => {
    setBusy(true);
    try {
      await processQueue();
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <section className="mt-4" aria-labelledby="sync-status-heading" data-testid="sync-status-panel">
      <h2 id="sync-status-heading" className="text-lg font-semibold">
        Sync status
      </h2>
      <p className="mt-1 text-sm" data-testid="sync-mode">
        {configured
          ? 'A sync endpoint is configured. Records stay pending until the backend acknowledges them. Sync does not mean any message was delivered to a person.'
          : 'No sync endpoint is configured. Records are saved on this device only (local only).'}
      </p>
      {configured && (
        <button
          type="button"
          className="mt-2 rounded border px-3 py-1 text-sm"
          onClick={syncNow}
          disabled={busy || !online}
          data-testid="sync-now"
        >
          {busy ? 'Syncing…' : 'Sync now'}
        </button>
      )}
      {configured && !online && <p className="mt-1 text-sm">You are offline. Records will be retried when you are back online.</p>}
      {records.length === 0 ? (
        <p className="mt-2 text-sm" data-testid="sync-empty">
          No queued records.
        </p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {records.map((r) => {
            const status = displayStatus(r);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-2" data-testid="sync-record">
                <span>
                  {r.entityType} {r.operation}
                </span>
                <span className="font-medium" data-testid="sync-record-status">
                  {LABELS[status]}
                </span>
                {r.lastError && status === 'error' && <span>(error: {r.lastError})</span>}
                <button
                  type="button"
                  className="rounded border px-2 py-0.5"
                  onClick={() => void removeFromQueue(r.id)}
                  aria-label={`Remove queued ${r.entityType} ${r.operation} record`}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
