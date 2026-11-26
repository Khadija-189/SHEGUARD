import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../components/common';
import { deleteHistoryEntry, listHistory, type HistoryEntry } from '../services/historyService';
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
      <h1 className="text-2xl font-bold">{t('page.history')}</h1>
      <p className="text-sm text-plum-700">{t('history.localNote')}</p>
      {failed ? (
        <ErrorState onRetry={() => void refresh()} />
      ) : entries === null ? (
        <LoadingState />
      ) : entries.length === 0 ? (
        <EmptyState title={t('history.empty')} description={t('history.emptyDesc')} />
      ) : (
        <ul className="space-y-3">
          {entries.map((e) => (
            <li key={e.key} className="flex items-start justify-between gap-3 rounded-card bg-white p-4 shadow-card">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-brand-700">{t(KIND_KEYS[e.kind])}</p>
                <p className="font-semibold">{e.kind === 'sos' ? t(`history.sos.${e.sosStatus}`) : e.title}</p>
                <p className="text-sm text-plum-700">
                  <time dateTime={e.timestamp}>{formatTime(e.timestamp)}</time>
                </p>
                <span className="inline-block rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-700">
                  {t(SYNC_KEYS[e.sync])}
                </span>
              </div>
              {e.deletable && (
                <button
                  type="button"
                  onClick={() => setPendingDelete(e)}
                  aria-label={`${t('history.deleteAction')}: ${e.kind === 'sos' ? t(`history.sos.${e.sosStatus}`) : e.title}`}
                  className="rounded-full border border-accent-700 px-3 py-1 text-sm text-accent-700"
                >
                  {t('common.delete')}
                </button>
              )}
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
