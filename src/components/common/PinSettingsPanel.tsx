import { useEffect, useState, type FormEvent } from 'react';
import {
  hasPins,
  recordDuressDemo,
  setPins,
  verify,
  type PinFieldError,
  type PinFieldErrors,
} from '../../services/pinService';

const ERROR_TEXT: Record<PinFieldError, string> = {
  pin_format: 'Use 4 to 8 digits (numbers only).',
  pins_must_differ: 'The discreet PIN must be different from the normal PIN.',
};

type TestView =
  | { kind: 'none' }
  | { kind: 'normal' }
  | { kind: 'invalid' }
  | { kind: 'duress'; recorded: boolean };

/**
 * PIN setup and a safe "Test PIN" flow (Req 17). The test flow is a
 * demonstration only: it never locks the app, never sends anything and never
 * claims an alert was delivered.
 */
export default function PinSettingsPanel() {
  const [normalPin, setNormalPin] = useState('');
  const [duressPin, setDuressPin] = useState('');
  const [errors, setErrors] = useState<PinFieldErrors>({});
  const [saved, setSaved] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [testPin, setTestPin] = useState('');
  const [view, setView] = useState<TestView>({ kind: 'none' });

  useEffect(() => {
    void hasPins().then(setConfigured).catch(() => setConfigured(false));
  }, [saved]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const result = await setPins(normalPin, duressPin);
    if (result.ok) {
      setErrors({});
      setNormalPin('');
      setDuressPin('');
      setSaved(true);
    } else {
      setErrors(result.errors);
    }
  }

  async function onTest(e: FormEvent) {
    e.preventDefault();
    const outcome = await verify(testPin);
    setTestPin('');
    if (outcome === 'duress') {
      let recorded = true;
      try {
        await recordDuressDemo();
      } catch {
        recorded = false;
      }
      setView({ kind: 'duress', recorded });
    } else {
      setView({ kind: outcome });
    }
  }

  const digitsOnly = (v: string) => v.replace(/\D/g, '').slice(0, 8);

  return (
    <section className="mt-6 rounded-2xl border border-purple-200 p-4" data-testid="pin-panel">
      <h2 className="text-lg font-semibold">PINs (optional)</h2>
      <p className="mt-1 text-sm">
        Set a normal PIN and a discreet PIN, each 4 to 8 digits and different from each other. They
        are stored on this device only as salted hashes. Setting PINs does not lock the app. The
        discreet PIN only demonstrates a workflow: it shows a normal-looking screen and saves a
        test-style record on this device. It does not send or deliver any alert.
      </p>

      <form onSubmit={onSave} className="mt-3 space-y-2" data-testid="pin-setup-form">
        <label className="block text-sm">
          Normal PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            data-testid="pin-normal"
            className="mt-1 block w-full rounded border p-2"
            value={normalPin}
            onChange={(e) => setNormalPin(digitsOnly(e.target.value))}
          />
        </label>
        {errors.normalPin && (
          <p role="alert" data-testid="pin-normal-error" className="text-sm text-red-700">
            {ERROR_TEXT[errors.normalPin]}
          </p>
        )}
        <label className="block text-sm">
          Discreet PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            data-testid="pin-duress"
            className="mt-1 block w-full rounded border p-2"
            value={duressPin}
            onChange={(e) => setDuressPin(digitsOnly(e.target.value))}
          />
        </label>
        {errors.duressPin && (
          <p role="alert" data-testid="pin-duress-error" className="text-sm text-red-700">
            {ERROR_TEXT[errors.duressPin]}
          </p>
        )}
        <button type="submit" data-testid="pin-save" className="rounded bg-purple-700 px-3 py-2 text-white">
          Save PINs
        </button>
        {saved && (
          <p role="status" data-testid="pin-saved" className="text-sm">
            PINs saved on this device.
          </p>
        )}
      </form>

      <div className="mt-4 rounded-xl bg-purple-50 p-3" data-testid="pin-test">
        <h3 className="font-semibold">Test PIN (practice only)</h3>
        <p className="text-sm">
          This is a test. Nothing is sent and the app is not locked. Enter a PIN to see what it would do.
        </p>
        {!configured ? (
          <p className="mt-2 text-sm" data-testid="pin-test-unset">
            Save both PINs first to try the test.
          </p>
        ) : (
          <form onSubmit={onTest} className="mt-2 flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              aria-label="PIN to test"
              data-testid="pin-test-input"
              className="block w-full rounded border p-2"
              value={testPin}
              onChange={(e) => setTestPin(digitsOnly(e.target.value))}
            />
            <button type="submit" data-testid="pin-test-run" className="rounded border px-3 py-2">
              Test PIN
            </button>
          </form>
        )}

        {view.kind === 'normal' && (
          <p role="status" data-testid="pin-result-normal" className="mt-2 text-sm">
            Test result: this is the normal PIN. In an unlock flow the app would open normally.
          </p>
        )}
        {view.kind === 'invalid' && (
          <p role="status" data-testid="pin-result-invalid" className="mt-2 text-sm">
            Test result: this PIN does not match either saved PIN.
          </p>
        )}
        {view.kind === 'duress' && (
          <div role="status" data-testid="pin-result-duress" className="mt-2 space-y-2 text-sm">
            <p>
              Test result: this is the discreet PIN. This is what would happen: a normal-looking screen
              is shown (below) and a test-style record is saved on this device only. No alert was sent
              or delivered.
            </p>
            <div data-testid="pin-neutral-view" className="rounded border bg-white p-3">
              <p className="font-medium">Home</p>
              <p>Welcome back. Nothing new to show.</p>
            </div>
            <p data-testid="pin-duress-recorded">
              {view.recorded
                ? 'A test record was saved locally (see Safety History, marked as test).'
                : 'The local test record could not be saved.'}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
