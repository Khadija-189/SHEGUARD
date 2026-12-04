import { useEffect, useRef, useState } from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';

function useOnSosScreen(): boolean {
  return useLocation().pathname.startsWith('/sos');
}
const useNever = () => false;
import { Alert, Button, Modal } from '../ui';
import { useAuth } from '../../store/AuthContext';
import {
  confirmImport,
  deferImport,
  keepLocalOnly,
  shouldPromptImport,
  type LocalDataCounts,
} from '../../services/importLocalService';

/** Asks, once per account, whether to import on-device data. Never imports without the Import button. */
export default function ImportLocalDataPrompt() {
  const { status, user } = useAuth();
  const [counts, setCounts] = useState<LocalDataCounts | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // "Not now" hides the prompt for this page session only.
  const dismissed = useRef(new Set<string>());
  const userId = status === 'signedIn' ? user?.id : undefined;
  // Never cover the SOS screen with a dialog: the call buttons and "I'm safe" must stay reachable.
  const onSos = (useInRouterContext() ? useOnSosScreen : useNever)();

  useEffect(() => {
    setCounts(null);
    if (!userId || dismissed.current.has(userId)) return;
    let cancelled = false;
    void shouldPromptImport(userId)
      .then((c) => {
        if (!cancelled) setCounts(c);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId || !counts || onSos) return null;

  const notNow = () => {
    deferImport(userId);
    dismissed.current.add(userId);
    setCounts(null);
  };
  const local = () => {
    keepLocalOnly(userId);
    setCounts(null);
  };
  const doImport = async () => {
    setBusy(true);
    setError(false);
    const res = await confirmImport(userId).catch(() => ({ ok: false, enqueued: 0 }));
    setBusy(false);
    if (res.ok) setCounts(null);
    else setError(true);
  };

  const rows: Array<[string, number]> = [
    ['Trusted contacts', counts.contacts],
    ['SOS records', counts.sos],
    ['Journeys', counts.journeys],
    ['Incident reports', counts.incidents],
  ];

  return (
    <Modal
      open
      title="Import data from this device?"
      onClose={notNow}
      footer={
        <>
          <Button variant="secondary" onClick={local} disabled={busy}>
            Keep local only
          </Button>
          <Button variant="secondary" onClick={notNow} disabled={busy}>
            Not now
          </Button>
          <Button onClick={() => void doImport()} disabled={busy}>
            {busy ? 'Importing…' : 'Import'}
          </Button>
        </>
      }
    >
      <p className="text-sm">
        This device has saved data that is not in your account yet. Nothing is uploaded unless you choose Import.
      </p>
      <ul data-testid="import-counts" className="mt-3 list-disc pl-5 text-sm">
        {rows
          .filter(([, n]) => n > 0)
          .map(([label, n]) => (
            <li key={label}>
              {label}: {n}
            </li>
          ))}
      </ul>
      <p className="mt-3 text-xs">
        SOS test runs are never imported{counts.safePlaces > 0 ? '. Safe places stay on this device' : ''}. Imported records show as
        pending until the server confirms them; errors can be retried in the sync panel. Locations are included only if they were
        captured with the original record.
      </p>
      {error && (
        <div className="mt-3">
          <Alert variant="error">Import could not be queued. Nothing was lost; try again.</Alert>
        </div>
      )}
    </Modal>
  );
}
