import { isValidPhone } from '../utils/validation';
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
import { Alert, Button, Card, FormField, PageHeader, Toggle, controlClass, focusRing } from '../components/ui';
import { getThemePreference, setThemePreference, type ThemePreference } from '../design/theme';
import { clearAllStores } from '../store/db';
import { useAuth } from '../store/AuthContext';
import { COUNTDOWN_OPTIONS } from '../services/sosService';
import { DISPLAY_NAME_MAX, getCachedProfile, saveProfile } from '../services/profileService';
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
  const [sosName, setSosName] = useState(initial.sosName);
  const [countdown, setCountdown] = useState(String(initial.sosCountdown));
  const { status: authStatus, user } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? getCachedProfile()?.displayName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? getCachedProfile()?.phone ?? '');
  const [phoneError, setPhoneError] = useState(false);
  const [profileStatus, setProfileStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [interval, setIntervalText] = useState(String(initial.checkInIntervalMinutes));
  const [intervalError, setIntervalError] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clearStatus, setClearStatus] = useState<'idle' | 'done' | 'failed'>('idle');

  const onCountdown = (raw: string) => {
    setCountdown(raw);
    const n = Number(raw);
    if ((COUNTDOWN_OPTIONS as readonly number[]).includes(n)) saveSettings({ sosCountdown: n as (typeof COUNTDOWN_OPTIONS)[number] });
  };
  const onSaveProfile = async () => {
    if (phone.trim() !== '' && !isValidPhone(phone)) {
      setPhoneError(true);
      setProfileStatus('idle');
      return;
    }
    setPhoneError(false);
    const res = await saveProfile({ displayName: displayName.trim(), phone: phone.trim() });
    setProfileStatus(res.ok ? 'saved' : 'error');
    if (res.ok) {
      setDisplayName(res.displayName);
      setPhone(res.phone);
    }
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
      setSosName(s.sosName);
      setCountdown(String(s.sosCountdown));
      setIntervalText(String(s.checkInIntervalMinutes));
      setIntervalError(false);
      setClearStatus('done');
    } catch {
      setClearStatus('failed');
    }
  };

  return (
    <main className="space-y-4">
      <PageHeader title={t('page.settings')} />
      <MyPlanNotice />
      <Card title="Appearance" className="space-y-3">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
          {(['system', 'light', 'dark'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={theme === opt}
              data-testid={`theme-${opt}`}
              onClick={() => {
                setTheme(opt);
                setThemePreference(opt);
              }}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold capitalize ${focusRing} ${theme === opt ? 'border-brand-700 bg-brand-700 text-white' : 'border-brand-700/40 bg-ivory-50 text-brand-800'}`}
            >
              {opt}
            </button>
          ))}
        </div>
      </Card>
      <Card className="space-y-2 divide-y divide-brand-900/10">
        <LanguageSwitch />
        <Toggle
          data-testid="settings-test-mode"
          checked={testMode}
          label={t('settings.testMode')}
          onChange={(e) => {
            saveSettings({ testModeEnabled: e.target.checked });
            setTestMode(e.target.checked);
          }}
        />
        <FormField label={t('settings.sosName')} hint={t('settings.sosNameHint')}>
          <input
            type="text"
            maxLength={40}
            autoComplete="given-name"
            data-testid="settings-sos-name"
            value={sosName}
            onChange={(e) => {
              setSosName(e.target.value);
              saveSettings({ sosName: e.target.value.trim() });
            }}
            className={controlClass}
          />
        </FormField>
        {authStatus === 'signedIn' ? (
          <div className="space-y-2">
            <FormField label={t('settings.displayName')} hint={t('settings.displayNameHint')}>
              <input
                type="text"
                maxLength={DISPLAY_NAME_MAX}
                autoComplete="name"
                data-testid="settings-display-name"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setProfileStatus('idle');
                }}
                className={controlClass}
              />
            </FormField>
            <FormField label={t('settings.phone')} hint={t('settings.phoneHint')} error={phoneError ? t('settings.phoneInvalid') : undefined}>
              <input
                type="tel"
                inputMode="tel"
                dir="ltr"
                autoComplete="tel"
                data-testid="settings-phone"
                value={phone}
                onChange={(e) => {
                  setPhoneError(false);
                  setPhone(e.target.value);
                  setProfileStatus('idle');
                }}
                className={controlClass}
              />
            </FormField>
            <Button data-testid="settings-profile-save" onClick={() => void onSaveProfile()}>
              {t('settings.profileSave')}
            </Button>
            {profileStatus === 'saved' && <p role="status" data-testid="settings-profile-saved">{phone ? t('settings.profileSavedWith').replace('{phone}', phone) : t('settings.profileSaved')}</p>}
            {profileStatus === 'error' && <Alert variant="error">{t('settings.profileError')}</Alert>}
          </div>
        ) : (
          <p className="text-sm">{t('settings.profileSignIn')}</p>
        )}
        <FormField label={t('settings.sosCountdown')} hint={t('settings.sosCountdownHint')}>
          <select
            data-testid="settings-sos-countdown"
            value={countdown}
            onChange={(e) => onCountdown(e.target.value)}
            className={`${controlClass} max-w-[10rem]`}
          >
            {COUNTDOWN_OPTIONS.map((n) => (
              <option key={n} value={String(n)}>
                {n === 0 ? t('settings.countdownOff') : `${n} s`}
              </option>
            ))}
          </select>
        </FormField>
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
        <Toggle
          data-testid="settings-save-conversations"
          checked={save}
          label={t('settings.saveConversations')}
          onChange={(e) => {
            setSavingEnabled(e.target.checked);
            setSave(e.target.checked);
          }}
        />
      </Card>
      <Card title={t('settings.privacyTitle')} data-testid="settings-privacy" className="space-y-2">
        <p>{t('settings.privacyBody')}</p>
        <AiDisclosure variant="settings" className="" />
        <p data-testid="settings-storage-limits">{t('settings.storageLimits')}</p>
      </Card>
      <InstallCard />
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
