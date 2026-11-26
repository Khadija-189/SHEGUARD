import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ErrorState, LoadingState } from '../components/common';
import SyncStatusPanel from '../components/common/SyncStatusPanel';
import NoGuaranteedDeliveryNotice from '../components/common/NoGuaranteedDeliveryNotice';
import { MoreLinks } from '../components/layout';
import { FakeCallPanel } from '../components/fakeCall';
import ServiceEntryCard from '../components/services/ServiceEntryCard';
import { listContacts } from '../services/contactsService';
import {
  CHECKLIST_ITEM_IDS,
  EMERGENCY_INSTRUCTION_IDS,
  SAFETY_TIP_IDS,
  downloadOfflineResources,
  getChecklist,
  getDownloadInfo,
  listSavedResources,
  setChecklistItem,
  type OfflineDownloadInfo,
} from '../services/offlineCenterService';
import type { ServiceEntry, TrustedContact } from '../types';
import { useOnlineStatus } from '../utils/useOnlineStatus';

export default function OfflineSafetyCenterPage() {
  const { t } = useLanguage();
  const online = useOnlineStatus();
  const [contacts, setContacts] = useState<TrustedContact[] | null>(null);
  const [resources, setResources] = useState<ServiceEntry[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() => getChecklist());
  const [download, setDownload] = useState<OfflineDownloadInfo | null>(() => getDownloadInfo());
  const [downloading, setDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listContacts(), listSavedResources()])
      .then(([c, r]) => {
        if (cancelled) return;
        setContacts(c);
        setResources(r);
      })
      .catch(() => !cancelled && setLoadFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const onDownload = async () => {
    setDownloading(true);
    setDownloadFailed(false);
    try {
      setDownload(await downloadOfflineResources());
      setResources(await listSavedResources());
    } catch {
      setDownloadFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-bold">{t('page.offlineCenter')}</h1>
      <p role="note" data-testid="offline-status-notice" className="rounded-card border border-accent-600 bg-white p-3 text-sm">
        {online ? t('offline.statusOnline') : t('offline.statusOffline')}
      </p>
      <NoGuaranteedDeliveryNotice />
      {loadFailed && <ErrorState message={t('offline.loadError')} onRetry={() => window.location.reload()} />}

      <section aria-labelledby="off-instr" data-testid="offline-instructions">
        <h2 id="off-instr" className="text-xl font-semibold">{t('offline.instructionsTitle')}</h2>
        <ol className="mt-2 list-decimal space-y-1 ps-6">
          {EMERGENCY_INSTRUCTION_IDS.map((id) => (
            <li key={id}>{t(`offline.instruction.${id}`)}</li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="off-check" data-testid="offline-checklist">
        <h2 id="off-check" className="text-xl font-semibold">{t('offline.checklistTitle')}</h2>
        <ul className="mt-2 space-y-1">
          {CHECKLIST_ITEM_IDS.map((id) => (
            <li key={id}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={!!checklist[id]}
                  onChange={(e) => setChecklist(setChecklistItem(id, e.target.checked))}
                />
                <span>{t(`offline.checklist.${id}`)}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="off-contacts" data-testid="offline-contacts">
        <h2 id="off-contacts" className="text-xl font-semibold">{t('offline.contactsTitle')}</h2>
        {!contacts ? (
          !loadFailed && <LoadingState />
        ) : contacts.length === 0 ? (
          <p className="text-sm">{t('offline.noContacts')}</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {contacts.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{c.name}</span> <span dir="ltr">{c.phone}</span>
                {c.isPrimary && <span> ({t('offline.primary')})</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="off-res" data-testid="offline-resources">
        <h2 id="off-res" className="text-xl font-semibold">{t('offline.resourcesTitle')}</h2>
        <p className="text-sm" data-testid="offline-download-date">
          {download
            ? `${t('offline.downloadedOn')}: ${new Date(download.downloadedAt).toLocaleString()}`
            : t('offline.notDownloaded')}
        </p>
        <button
          type="button"
          className="mt-2 rounded-lg border border-plum-700 px-3 py-2"
          onClick={() => void onDownload()}
          disabled={downloading}
        >
          {downloading ? t('common.loading') : t('offline.downloadButton')}
        </button>
        {downloadFailed && <p role="alert" className="mt-1 text-sm">{t('offline.downloadError')}</p>}
        {!online && !download && <p className="mt-1 text-sm">{t('offline.downloadNeedsData')}</p>}
        {resources && resources.length > 0 && (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {resources.map((e) => (
              <ServiceEntryCard key={e.id} entry={e} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="off-tips" data-testid="offline-tips">
        <h2 id="off-tips" className="text-xl font-semibold">{t('offline.tipsTitle')}</h2>
        <ul className="mt-2 list-disc space-y-1 ps-6">
          {SAFETY_TIP_IDS.map((id) => (
            <li key={id}>{t(`offline.tip.${id}`)}</li>
          ))}
        </ul>
      </section>

      <FakeCallPanel />

      <SyncStatusPanel />
      <MoreLinks />
    </main>
  );
}
