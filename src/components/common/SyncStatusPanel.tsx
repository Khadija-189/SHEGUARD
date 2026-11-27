import { Badge, Button, Card } from '../ui';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  describeSyncMode,
  displayStatus,
  getSyncMode,
  isSyncAvailable,
  listQueue,
  processQueue,
  removeFromQueue,
  retryRecord,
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
  const [, setTick] = useState(0);
  const mode = getSyncMode();
  const available = isSyncAvailable();

  const refresh = useCallback(() => {
    setTick((n) => n + 1);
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
      await processQueue({ force: true });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <Card aria-labelledby="sync-status-heading" data-testid="sync-status-panel" className="space-y-2">
      <h2 id="sync-status-heading" className="text-lg font-bold">
        Sync status
      </h2>
      <p className="text-sm" data-testid="sync-mode">
        {describeSyncMode(mode)}
      </p>
      {(mode === 'signed-out' || mode === 'paused-sign-in') && (
        <p className="text-sm">
          <Link to="/login" className="underline" data-testid="sync-sign-in">
            Sign in
          </Link>{' '}
          to sync your saved records to your account.
        </p>
      )}
      <Button variant="secondary" onClick={syncNow} disabled={busy || !online} data-testid="sync-now">
        {busy ? 'Syncing…' : 'Sync now'}
      </Button>
      {!online && <p className="text-sm">You are offline. Records will be retried when you are back online.</p>}
      {records.length === 0 ? (
        <p className="text-sm" data-testid="sync-empty">
          No queued records.
        </p>
      ) : (
        <ul className="space-y-2 text-sm">
          {records.map((r) => {
            const status = displayStatus(r, available);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-2" data-testid="sync-record">
                <span>
                  {r.entityType} {r.operation}
                </span>
                <span data-testid="sync-record-status">
                  <Badge variant={status === 'error' ? 'error' : status === 'synced' ? 'success' : 'neutral'}>{LABELS[status]}</Badge>
                </span>
                {r.lastError && status === 'error' && <span className="break-words">(error: {r.lastError})</span>}
                {status === 'error' && (
                  <Button
                    variant="secondary"
                    className="min-h-[44px] px-3 py-1 text-sm"
                    onClick={() => void retryRecord(r.id).then(() => processQueue({ force: true }))}
                    aria-label={`Retry queued ${r.entityType} ${r.operation} record`}
                    data-testid="sync-retry"
                  >
                    Retry
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="min-h-[44px] px-3 py-1 text-sm"
                  onClick={() => void removeFromQueue(r.id)}
                  aria-label={`Delete queued ${r.entityType} ${r.operation} record`}
                >
                  Delete
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
