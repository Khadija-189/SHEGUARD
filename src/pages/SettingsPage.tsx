import { InstallCard } from '../components/layout/InstallPrompt';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import FloatingSosScopeNotice from '../components/layout/FloatingSosScopeNotice';
import LanguageSwitch from '../components/layout/LanguageSwitch';
import ConfirmDialog from '../components/common/ConfirmDialog';
import SyncStatusPanel from '../components/common/SyncStatusPanel';
import MyPlanNotice from '../components/common/MyPlanNotice';
import AccountPrivacyPanel from '../components/common/AccountPrivacyPanel';
import DataTransferPanel from '../components/common/DataTransferPanel';
import PinSettingsPanel from '../components/common/PinSettingsPanel';
import NoGuaranteedDeliveryNotice from '../components/common/NoGuaranteedDeliveryNotice';
import { isSavingEnabled, setSavingEnabled } from '../services/conversationStore';
import AiDisclosure from '../components/girlAi/AiDisclosure';
import { useLanguage } from '../i18n';
import { Alert, Button, Card, FormField, PageHeader, controlClass, focusRing } from '../components/ui';
import { clearAllStores } from '../store/db';
import { clearAppLocalStorage, getSettings, removeItem, saveSettings } from '../store/localStorage';

const SERVICES_SEEDED_KEY = 'sheguard.servicesSeeded';

/** Deletes every IndexedDB record, all `sheguard.*` LocalStorage keys and the services seeded flag. */
export async function clearAllData(): Promise<void> {
  await clearAllStores();
  clearAppLocalStorage();
  removeItem(SERVICES_SEEDED_KEY);
}

function parseIntInRange(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}

export default function SettingsPage() {
  const { t } = useLanguage();
  const initial = getSettings();
  const [save, setSave] = useState(isSavingEnabled());
  const [testMode, setTestMode] = useState(initial.testModeEnabled);
  const [countdown, setCountdown] = useState(String(initial.sosCountdownSeconds));
  const [interval, setIntervalText] = useState(String(initial.checkInIntervalMinutes));
  const [countdownError, setCountdownError] = useState(false);
  const [intervalError, setIntervalError] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearStatus, setClearStatus] = useState<'idle' | 'done' | 'failed'>('idle');

  const onCountdown = (raw: string) => {
    setCountdown(raw);
    const n = parseIntInRange(raw, 3, 30);
    setCountdownError(n === null);
    if (n !== null) saveSettings({ sosCountdownSeconds: n });
  };
  const onInterval = (raw: string) => {
    setIntervalText(raw);
    const n = parseIntInRange(raw, 1, 240);
    setIntervalError(n === null);
    if (n !== null) saveSettings({ checkInIntervalMinutes: n });
  };
  const onClearAll = async () => {
    setConfirmOpen(false);
    try {
      await clearAllData();
      const s = getSettings();
      setSave(isSavingEnabled());
      setTestMode(s.testModeEnabled);
      setCountdown(String(s.sosCountdownSeconds));
      setIntervalText(String(s.checkInIntervalMinutes));
      setCountdownError(false);
      setIntervalError(false);
      setClearStatus('done');
    } catch {
      setClearStatus('failed');
    }
  };

  const checkClass = `h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`;
  return (
    <main className="space-y-4">
      <PageHeader title={t('page.settings')} />
      <Card className="space-y-4">
        <LanguageSwitch />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className={checkClass}
            data-testid="settings-test-mode"
            checked={testMode}
            onChange={(e) => {
              saveSettings({ testModeEnabled: e.target.checked });
              setTestMode(e.target.checked);
            }}
          />
          {t('settings.testMode')}
        </label>
        <FormField label={t('settings.sosCountdown')}>
          <input
            type="number"
            min={3}
            max={30}
            data-testid="settings-sos-countdown"
            value={countdown}
            onChange={(e) => onCountdown(e.target.value)}
            className={`${controlClass} max-w-[8rem]`}
          />
        </FormField>
        {countdownError && (
          <div data-testid="settings-sos-countdown-error">
            <Alert variant="error">{t('settings.sosCountdownError')}</Alert>
          </div>
        )}
        <FormField label={t('settings.checkInInterval')}>
          <input
            type="number"
            min={1}
            max={240}
            data-testid="settings-checkin-interval"
            value={interval}
            onChange={(e) => onInterval(e.target.value)}
            className={`${controlClass} max-w-[8rem]`}
          />
        </FormField>
        {intervalError && (
          <div data-testid="settings-checkin-interval-error">
            <Alert variant="error">{t('settings.checkInIntervalError')}</Alert>
          </div>
        )}
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className={checkClass}
            data-testid="settings-save-conversations"
            checked={save}
            onChange={(e) => {
              setSavingEnabled(e.target.checked);
              setSave(e.target.checked);
            }}
          />
          {t('settings.saveConversations')}
        </label>
      </Card>
      <Card title={t('settings.privacyTitle')} data-testid="settings-privacy" className="space-y-2">
        <p>{t('settings.privacyBody')}</p>
        <AiDisclosure variant="settings" className="" />
        <p data-testid="settings-storage-limits">{t('settings.storageLimits')}</p>
      </Card>
      <InstallCard />
      <MyPlanNotice />
      <AccountPrivacyPanel />
      <DataTransferPanel />
      <Card title={t('settings.dataTitle')} className="space-y-3">
        <ul className="list-disc space-y-1 ps-5">
          {([
            ['/history', 'settings.historyLink'],
            ['/contacts', 'settings.contactsLink'],
            ['/incident-documentation', 'settings.incidentLink'],
            ['/resources-admin', 'settings.resourceAdmin'],
          ] as const).map(([to, key]) => (
            <li key={to}>
              <Link to={to} className={`font-semibold text-brand-700 underline ${focusRing}`}>
                {t(key)}
              </Link>
            </li>
          ))}
          <li>
            <Link to="/support" className={`font-semibold text-brand-700 underline ${focusRing}`}>
              Help &amp; support
            </Link>
          </li>
        </ul>
        <Button variant="danger" data-testid="settings-clear-all" onClick={() => setConfirmOpen(true)}>
          {t('settings.clearAll')}
        </Button>
        {clearStatus === 'done' && (
          <div data-testid="settings-clear-done">
            <Alert variant="success">{t('settings.clearAllDone')}</Alert>
          </div>
        )}
        {clearStatus === 'failed' && (
          <div data-testid="settings-clear-failed">
            <Alert variant="error">{t('settings.clearAllFailed')}</Alert>
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        title={t('settings.clearAllTitle')}
        message={t('settings.clearAllMessage')}
        confirmLabel={t('settings.clearAllConfirm')}
        onConfirm={onClearAll}
        onCancel={() => setConfirmOpen(false)}
      />

      <PinSettingsPanel />
      <SyncStatusPanel />
      <NoGuaranteedDeliveryNotice />
      <FloatingSosScopeNotice />
    </main>
  );
}
