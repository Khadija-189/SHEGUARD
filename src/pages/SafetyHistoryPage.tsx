import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, ErrorState } from '../components/common';
import { Badge, Button, Card, EmptyState, LoadingState, PageHeader } from '../components/ui';
import { deleteHistoryEntry, listHistory, type HistoryEntry } from '../services/historyService';
import SosDeliveryList from '../components/common/SosDeliveryList';
import { subscribeSync } from '../services/syncService';

const SYNC_KEYS = {
  'local-only': 'history.sync.local',
  pending: 'history.sync.pending',
  error: 'history.sync.error',
  synced: 'history.sync.synced',
} as const;

const KIND_KEYS = {
  journey: 'history.type.journey',
  checkIn: 'history.type.checkIn',
  sos: 'history.type.sos',
  incident: 'history.type.incident',
} as const;

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function SafetyHistoryPage() {
  const { t } = useLanguage();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<HistoryEntry | null>(null);

  const refresh = useCallback(async () => {
    try {
      setEntries(await listHistory());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeSync(() => void refresh());
  }, [refresh]);

  async function confirmDelete() {
    const target = pendingDelete;
    setPendingDelete(null);
    if (!target) return;
    try {
      await deleteHistoryEntry(target);
      await refresh();
    } catch {
      setFailed(true);
    }
  }

  return (
    <main className="space-y-4">
      <PageHeader title={t('page.history')} description={t('history.localNote')} />
      {failed ? (
        <ErrorState onRetry={() => void refresh()} />
      ) : entries === null ? (
        <LoadingState />
      ) : entries.length === 0 ? (
        <EmptyState title={t('history.empty')} description={t('history.emptyDesc')} />
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.key}>
              <Card as="div" className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold uppercase text-brand-700">{t(KIND_KEYS[e.kind])}</p>
                <p className="break-words font-semibold">{e.kind === 'sos' ? t(`history.sos.${e.sosStatus}`) : e.title}</p>
                <p className="text-sm text-brand-700">
                  <time dateTime={e.timestamp}>{formatTime(e.timestamp)}</time>
                </p>
                {e.kind === 'sos' && e.sosStatus !== 'test' && <SosDeliveryList localSosId={e.entityId} />}
                <div>
                  <Badge variant={e.sync === 'error' ? 'error' : e.sync === 'synced' ? 'success' : 'neutral'}>{t(SYNC_KEYS[e.sync])}</Badge>
                </div>
              </div>
              {e.deletable && (
                <Button
                  variant="danger"
                  onClick={() => setPendingDelete(e)}
                  aria-label={`${t('history.deleteAction')}: ${e.kind === 'sos' ? t(`history.sos.${e.sosStatus}`) : e.title}`}
                  className="shrink-0"
                >
                  {t('common.delete')}
                </Button>
              )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('history.deleteTitle')}
        message={t('history.deleteMessage')}
        confirmLabel={t('common.delete')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </main>
  );
}
