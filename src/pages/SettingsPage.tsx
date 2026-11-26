import { useState } from 'react';
import { Link } from 'react-router-dom';
import FloatingSosScopeNotice from '../components/layout/FloatingSosScopeNotice';
import LanguageSwitch from '../components/layout/LanguageSwitch';
import ConfirmDialog from '../components/common/ConfirmDialog';
import SyncStatusPanel from '../components/common/SyncStatusPanel';
import PinSettingsPanel from '../components/common/PinSettingsPanel';
import NoGuaranteedDeliveryNotice from '../components/common/NoGuaranteedDeliveryNotice';
import { isSavingEnabled, setSavingEnabled } from '../services/conversationStore';
import { useLanguage } from '../i18n';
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

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">{t('page.settings')}</h1>
      <div className="mt-4">
        <LanguageSwitch />
      </div>
      <label className="mt-4 flex items-center gap-2">
        <input
          type="checkbox"
          data-testid="settings-test-mode"
          checked={testMode}
          onChange={(e) => {
            saveSettings({ testModeEnabled: e.target.checked });
            setTestMode(e.target.checked);
          }}
        />
        {t('settings.testMode')}
      </label>
      <div className="mt-4">
        <label className="flex items-center gap-2">
          {t('settings.sosCountdown')}
          <input
            type="number"
            min={3}
            max={30}
            data-testid="settings-sos-countdown"
            value={countdown}
            onChange={(e) => onCountdown(e.target.value)}
            aria-invalid={countdownError}
            className="w-20 rounded border border-brand-700 px-2 py-1"
          />
        </label>
        {countdownError && (
          <p role="alert" data-testid="settings-sos-countdown-error">
            {t('settings.sosCountdownError')}
          </p>
        )}
      </div>
      <div className="mt-4">
        <label className="flex items-center gap-2">
          {t('settings.checkInInterval')}
          <input
            type="number"
            min={1}
            max={240}
            data-testid="settings-checkin-interval"
            value={interval}
            onChange={(e) => onInterval(e.target.value)}
            aria-invalid={intervalError}
            className="w-20 rounded border border-brand-700 px-2 py-1"
          />
        </label>
        {intervalError && (
          <p role="alert" data-testid="settings-checkin-interval-error">
            {t('settings.checkInIntervalError')}
          </p>
        )}
      </div>
      <label className="mt-4 flex items-center gap-2">
        <input
          type="checkbox"
          data-testid="settings-save-conversations"
          checked={save}
          onChange={(e) => {
            setSavingEnabled(e.target.checked);
            setSave(e.target.checked);
          }}
        />
        {t('settings.saveConversations')}
      </label>

      <section className="mt-6" data-testid="settings-privacy">
        <h2 className="text-lg font-bold">{t('settings.privacyTitle')}</h2>
        <p className="mt-2">{t('settings.privacyBody')}</p>
        <p className="mt-2" data-testid="settings-storage-limits">
          {t('settings.storageLimits')}
        </p>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-bold">{t('settings.dataTitle')}</h2>
        <ul className="mt-2 list-disc pl-5">
          <li>
            <Link to="/history" className="underline">
              {t('settings.historyLink')}
            </Link>
          </li>
          <li>
            <Link to="/contacts" className="underline">
              {t('settings.contactsLink')}
            </Link>
          </li>
          <li>
            <Link to="/incident-documentation" className="underline">
              {t('settings.incidentLink')}
            </Link>
          </li>
          <li>
            <Link to="/resources-admin" className="underline">
              {t('settings.resourceAdmin')}
            </Link>
          </li>
        </ul>
        <button
          type="button"
          data-testid="settings-clear-all"
          onClick={() => setConfirmOpen(true)}
          className="mt-3 rounded-full bg-accent-700 px-4 py-2 text-white"
        >
          {t('settings.clearAll')}
        </button>
        {clearStatus === 'done' && (
          <p role="status" data-testid="settings-clear-done">
            {t('settings.clearAllDone')}
          </p>
        )}
        {clearStatus === 'failed' && (
          <p role="alert" data-testid="settings-clear-failed">
            {t('settings.clearAllFailed')}
          </p>
        )}
      </section>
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
