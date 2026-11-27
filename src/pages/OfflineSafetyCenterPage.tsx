import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ErrorState } from '../components/common';
import { Alert, Button, Card, LoadingState, PageHeader, focusRing } from '../components/ui';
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
    <main className="space-y-4">
      <PageHeader title={t('page.offlineCenter')} />
      <div role="note" data-testid="offline-status-notice">
        <Alert variant={online ? 'info' : 'warning'}>{online ? t('offline.statusOnline') : t('offline.statusOffline')}</Alert>
      </div>
      <NoGuaranteedDeliveryNotice />
      {loadFailed && <ErrorState message={t('offline.loadError')} onRetry={() => window.location.reload()} />}

      <Card aria-labelledby="off-instr" data-testid="offline-instructions" className="space-y-2">
        <h2 id="off-instr" className="text-lg font-bold">{t('offline.instructionsTitle')}</h2>
        <ol className="mt-2 list-decimal space-y-1 ps-6">
          {EMERGENCY_INSTRUCTION_IDS.map((id) => (
            <li key={id}>{t(`offline.instruction.${id}`)}</li>
          ))}
        </ol>
      </Card>

      <Card aria-labelledby="off-check" data-testid="offline-checklist" className="space-y-2">
        <h2 id="off-check" className="text-lg font-bold">{t('offline.checklistTitle')}</h2>
        <ul className="mt-2 space-y-1">
          {CHECKLIST_ITEM_IDS.map((id) => (
            <li key={id}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className={`h-5 w-5 accent-brand-700 ${focusRing}`}
                  checked={!!checklist[id]}
                  onChange={(e) => setChecklist(setChecklistItem(id, e.target.checked))}
                />
                <span>{t(`offline.checklist.${id}`)}</span>
              </label>
            </li>
          ))}
        </ul>
      </Card>

      <Card aria-labelledby="off-contacts" data-testid="offline-contacts" className="space-y-2">
        <h2 id="off-contacts" className="text-lg font-bold">{t('offline.contactsTitle')}</h2>
        {!contacts ? (
          !loadFailed && <LoadingState />
        ) : contacts.length === 0 ? (
          <p className="text-sm">{t('offline.noContacts')}</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {contacts.map((c) => (
              <li key={c.id} className="break-words">
                <span className="font-medium">{c.name}</span> <span dir="ltr">{c.phone}</span>
                {c.isPrimary && <span> ({t('offline.primary')})</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card aria-labelledby="off-res" data-testid="offline-resources" className="space-y-2">
        <h2 id="off-res" className="text-lg font-bold">{t('offline.resourcesTitle')}</h2>
        <p className="text-sm" data-testid="offline-download-date">
          {download
            ? `${t('offline.downloadedOn')}: ${new Date(download.downloadedAt).toLocaleString()}`
            : t('offline.notDownloaded')}
        </p>
        <Button variant="secondary" onClick={() => void onDownload()} loading={downloading}>
          {downloading ? t('common.loading') : t('offline.downloadButton')}
        </Button>
        {downloadFailed && <Alert variant="error">{t('offline.downloadError')}</Alert>}
        {!online && !download && <p className="mt-1 text-sm">{t('offline.downloadNeedsData')}</p>}
        {resources && resources.length > 0 && (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {resources.map((e) => (
              <ServiceEntryCard key={e.id} entry={e} />
            ))}
          </ul>
        )}
      </Card>

      <Card aria-labelledby="off-tips" data-testid="offline-tips" className="space-y-2">
        <h2 id="off-tips" className="text-lg font-bold">{t('offline.tipsTitle')}</h2>
        <ul className="mt-2 list-disc space-y-1 ps-6">
          {SAFETY_TIP_IDS.map((id) => (
            <li key={id}>{t(`offline.tip.${id}`)}</li>
          ))}
        </ul>
      </Card>

      <FakeCallPanel />

      <SyncStatusPanel />
      <MoreLinks />
    </main>
  );
}
