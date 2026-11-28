import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, FormField, Modal, controlClass, focusRing } from '../ui';
import {
  CONSENT_PURPOSES,
  deleteMyAccount,
  exportMyData,
  getConsents,
  setConsent,
  type ConsentPurpose,
  type ConsentView,
} from '../../services/accountService';
import { ACCOUNTS_UNAVAILABLE_MESSAGE } from '../../services/authService';
import { resetAnalyticsConsentCache } from '../../services/analyticsService';
import { useAuth } from '../../store/AuthContext';

const PURPOSE_LABELS: Record<ConsentPurpose, { label: string; hint: string }> = {
  location_sharing: { label: 'Location sharing', hint: 'Attach your location to SOS alerts.' },
  ai_memory: { label: 'Girl AI memory', hint: 'Let Girl AI remember details you approve.' },
  journey_sharing: { label: 'Journey sharing', hint: 'Share journey progress with trusted contacts.' },
  analytics: { label: 'Analytics', hint: 'Counts which pages and features are used (event name and day only, linked to your account). Never message text, location, contacts or cycle data. No third-party trackers. Not sent if your browser signals Do Not Track or Global Privacy Control.' },
  cycle_sharing_with_ai: { label: 'Share cycle summary with Girl AI', hint: 'Lets Girl AI see only your last period date and estimated window, never symptoms or notes. Needs Girl AI memory too. Off by default.' },
  image_analysis: { label: 'Image analysis', hint: 'Send images you choose to an image-understanding provider.' },
  conversation_history: { label: 'Save Girl AI conversations', hint: 'Store your chats, encrypted, in your account. Off by default.' },
};

type Status = { variant: 'success' | 'error' | 'info' | 'warning'; text: string } | null;

function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Consent toggles, data export and account deletion. Only functional when signed in. */
export default function AccountPrivacyPanel() {
  const { status, user, logout } = useAuth();
  const signedIn = status === 'signedIn' && !!user;
  const [consents, setConsents] = useState<Partial<Record<ConsentPurpose, ConsentView>>>({});
  const [message, setMessage] = useState<Status>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'closed' | 'confirm' | 'password'>('closed');
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    const res = await getConsents();
    if (res.ok) {
      setConsents(Object.fromEntries(res.data.consents.map((c) => [c.purpose, c])));
    } else {
      setMessage({ variant: res.code === 'unavailable' ? 'warning' : 'error', text: res.message });
    }
  }, []);

  useEffect(() => {
    if (signedIn) void load();
  }, [signedIn, load]);

  const toggle = async (purpose: ConsentPurpose, granted: boolean) => {
    setMessage(null);
    const res = await setConsent(purpose, granted);
    resetAnalyticsConsentCache();
    if (res.ok) {
      setConsents((prev) => ({ ...prev, [purpose]: res.data.consent }));
      setMessage({ variant: 'success', text: `${PURPOSE_LABELS[purpose].label} ${granted ? 'allowed' : 'turned off'}. Change recorded.` });
    } else {
      setMessage({ variant: 'error', text: `Could not save: ${res.message}` });
    }
  };

  const onExport = async () => {
    setBusy(true);
    setMessage(null);
    const res = await exportMyData();
    setBusy(false);
    if (!res.ok) {
      setMessage({ variant: 'error', text: `Export failed: ${res.message}` });
      return;
    }
    downloadJson(res.data, 'sheguard-data-export.json');
    const note = typeof res.data.note === 'string' ? ` ${res.data.note}` : '';
    setMessage({ variant: 'success', text: `Your data file was downloaded.${note}` });
  };

  const closeDialogs = () => {
    setStep('closed');
    setPassword('');
  };
  const onDelete = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await deleteMyAccount(password);
    setBusy(false);
    if (!res.ok) {
      setMessage({ variant: 'error', text: `Account not deleted: ${res.message}` });
      return;
    }
    setStep('closed');
    setPassword('');
    await logout();
    setMessage({ variant: 'success', text: 'Your account and its server data were deleted. Data stored on this device was not changed.' });
  };

  return (
    <Card title="Account &amp; privacy" data-testid="account-privacy" className="space-y-4">
      {status === 'unavailable' && <Alert variant="warning">{ACCOUNTS_UNAVAILABLE_MESSAGE} Everything stays on this device.</Alert>}
      {!signedIn && status !== 'unavailable' && (
        <Alert variant="info">
          You are not signed in, so everything stays on this device. <Link to="/login" className={`font-semibold underline ${focusRing}`}>Log in</Link> to manage account consents.
        </Alert>
      )}
      <fieldset className="space-y-3" disabled={!signedIn}>
        <legend className="font-semibold">
          Consents {signedIn ? '' : '(local-only: not saved to an account)'}
        </legend>
        {CONSENT_PURPOSES.map((purpose) => {
          const c = consents[purpose];
          const { label, hint } = PURPOSE_LABELS[purpose];
          return (
            <label key={purpose} className="flex items-start gap-3">
              <input
                type="checkbox"
                className={`mt-1 h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
                data-testid={`consent-${purpose}`}
                checked={c?.state === 'granted'}
                onChange={(e) => void toggle(purpose, e.target.checked)}
              />
              <span>
                <span className="font-semibold">{label}</span>
                <span className="block text-sm text-brand-700">{hint}</span>
                {c?.updatedAt && <span className="block text-xs text-brand-700">Last changed {new Date(c.updatedAt).toLocaleString()}</span>}
              </span>
            </label>
          );
        })}
      </fieldset>
      {signedIn && (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" loading={busy} onClick={() => void onExport()} data-testid="download-my-data">
            Download my data
          </Button>
          <Button variant="danger" onClick={() => setStep('confirm')} data-testid="delete-my-account">
            Delete my account
          </Button>
        </div>
      )}
      {message && (
        <div data-testid="account-privacy-status">
          <Alert variant={message.variant}>{message.text}</Alert>
        </div>
      )}
      <Modal open={step === 'confirm'} title="Delete your account?" onClose={closeDialogs}>
        <p className="mb-4">This permanently deletes your account and all data stored for it on the server. It cannot be undone.</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={closeDialogs}>Cancel</Button>
          <Button variant="danger" onClick={() => setStep('password')} data-testid="delete-continue">Continue</Button>
        </div>
      </Modal>
      <Modal open={step === 'password'} title="Confirm with your password" onClose={closeDialogs}>
        <form onSubmit={onDelete} className="space-y-4">
          <FormField label="Password" required>
            <input type="password" autoComplete="current-password" className={controlClass} value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={closeDialogs}>Cancel</Button>
            <Button type="submit" variant="danger" loading={busy} disabled={!password} data-testid="delete-confirm">
              Delete my account permanently
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
