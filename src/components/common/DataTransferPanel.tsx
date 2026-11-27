import { useRef, useState, type ChangeEvent } from 'react';
import { Alert, Button, Card, Modal, controlClass } from '../ui';
import { importIntoAccount, type ImportReport } from '../../services/accountService';
import {
  downloadJson,
  exportLocalData,
  importIntoLocal,
  readImportFile,
  type LocalImportReport,
  type ReadFileResult,
} from '../../services/accountTransfer';
import { useAuth } from '../../store/AuthContext';

type Status = { variant: 'success' | 'error' | 'info' | 'warning'; text: string } | null;
type Parsed = Extract<ReadFileResult, { ok: true }>;

const SECTION_LABELS: Record<string, string> = {
  trustedContacts: 'Trusted contacts',
  emergencyEvents: 'SOS events',
  journeys: 'Journeys',
  checkIns: 'Journey check-ins',
  incidents: 'Incident records',
  cycleRecords: 'Cycle records',
  aiMemory: 'Girl AI memory',
  conversations: 'Conversations',
  messages: 'Messages',
  consentRecords: 'Consent records',
  contacts: 'Trusted contacts',
  sosRecords: 'SOS records',
  safePlaces: 'Safe places',
  incidentReports: 'Incident reports',
};
const label = (k: string) => SECTION_LABELS[k] ?? k;

const FILE_ERRORS: Record<Exclude<ReadFileResult, { ok: true }>['reason'], string> = {
  too_large: 'That file is too large (limit 2 MB). Nothing was imported.',
  not_json: 'That file is not valid JSON. Nothing was imported.',
  not_sheguard_export: 'That file is not a SHEGUARD export. Nothing was imported.',
  unsupported_version: 'That export file is from a newer or unknown format version. Nothing was imported.',
  invalid: 'That export file is damaged or has invalid entries. Nothing was imported.',
};

const ADJUSTED_TEXT: Record<string, string> = {
  contacts_unverified: 'Imported contacts start as unverified, so verify them again before relying on them.',
  live_journeys_cancelled: 'Journeys that were planned or active were imported as cancelled, so no check-in alerts can start from an import.',
  delivery_status_reset: 'SOS delivery results are not imported. Imported events show no delivery attempt.',
  event_contact_refs_dropped: 'Some SOS events referred to contacts that are not in the file; those links were dropped.',
  rows_without_text_skipped: 'Some records had no readable text in the file (it was excluded when exported) and were skipped.',
};

function countLine(counts: Record<string, number>): string {
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${n} ${label(k).toLowerCase()}`)
    .join(', ');
}

/**
 * Settings: download your data (device data works signed out) and import an export file into an empty
 * account (signed in) or into this device's empty storage (signed out).
 */
export default function DataTransferPanel() {
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const [message, setMessage] = useState<Status>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const isLocalFile = parsed?.file.source === 'local';
  const blocked = parsed && signedIn && isLocalFile;
  const toAccount = signedIn && !isLocalFile;
  const destination = toAccount ? 'your account' : 'this device';

  const reset = () => {
    setParsed(null);
    setFileName('');
    if (input.current) input.current.value = '';
  };

  const onExport = async () => {
    setBusy(true);
    setMessage(null);
    try {
      downloadJson(await exportLocalData(), 'sheguard-device-export.json');
      setMessage({ variant: 'success', text: 'A file with the data stored on this device was downloaded. PINs are not included.' });
    } catch {
      setMessage({ variant: 'error', text: 'Could not read the data on this device, so no file was created.' });
    } finally {
      setBusy(false);
    }
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setMessage(null);
    setParsed(null);
    if (!f) return;
    setFileName(f.name);
    setBusy(true);
    const res = await readImportFile(f);
    setBusy(false);
    if (!res.ok) {
      setMessage({ variant: 'error', text: FILE_ERRORS[res.reason] });
      return;
    }
    setParsed(res);
  };

  const describeAccountResult = (r: ImportReport) => {
    const done = countLine(r.imported);
    const skipped = Object.keys(r.skipped).length ? ` Skipped: ${countLine(r.skipped)}.` : '';
    const notes = r.adjusted.map((a) => ADJUSTED_TEXT[a]).filter(Boolean).join(' ');
    return `Imported into your account: ${done || 'nothing'}.${skipped}${notes ? ` ${notes}` : ''} Attachment files are not part of exports and were not imported.`;
  };

  const describeLocalResult = (r: LocalImportReport) => {
    const done = countLine(r.imported as Record<string, number>);
    const skipped = countLine(r.notSupportedLocally);
    return `Imported on this device: ${done || 'nothing'}.${skipped ? ` Not stored on this device (account data only): ${skipped}.` : ''}`;
  };

  const onConfirm = async () => {
    if (!parsed) return;
    setConfirming(false);
    setBusy(true);
    setMessage(null);
    if (toAccount) {
      const res = await importIntoAccount(parsed.raw);
      setBusy(false);
      if (res.ok) {
        setMessage({ variant: 'success', text: describeAccountResult(res.data) });
        reset();
        return;
      }
      const text =
        res.code === 'unauthenticated'
          ? 'Your session has ended. Log in again, then retry. Nothing was imported.'
          : `${res.message} Nothing was imported.`;
      setMessage({ variant: res.code === 'unavailable' ? 'warning' : 'error', text });
      return;
    }
    const res = await importIntoLocal(parsed.file);
    setBusy(false);
    if (res.ok) {
      setMessage({ variant: 'success', text: describeLocalResult(res.report) });
      reset();
      return;
    }
    const texts = {
      local_not_empty: 'This device already has saved data. A file can only be imported into empty storage. Nothing was imported.',
      nothing_to_import: 'That file has nothing that can be stored on this device. Nothing was imported.',
      failed: 'Could not write to this device\u2019s storage. Nothing was imported.',
    } as const;
    setMessage({ variant: 'error', text: texts[res.reason] });
  };

  return (
    <Card title="Export &amp; import" data-testid="data-transfer" className="space-y-4">
      <p>
        Download a copy of the data stored on this device, or restore a SHEGUARD export file. Import only works into an
        empty {signedIn ? 'account' : 'device'}. Files contain personal data, so keep them somewhere safe.
      </p>
      <div>
        <Button variant="secondary" loading={busy && !parsed} onClick={() => void onExport()} data-testid="export-device-data">
          Download this device&rsquo;s data
        </Button>
        {signedIn && <p className="mt-2 text-sm text-brand-700">Account data is downloaded from &ldquo;Account &amp; privacy&rdquo;.</p>}
      </div>

      <div className="space-y-2">
        <label htmlFor="import-file" className="block font-semibold">
          Import a SHEGUARD export file
        </label>
        <input
          id="import-file"
          ref={input}
          type="file"
          accept="application/json,.json"
          className={controlClass}
          onChange={(e) => void onPick(e)}
          data-testid="import-file"
        />
      </div>

      {parsed && (
        <div className="space-y-3" data-testid="import-preview">
          <p className="font-semibold">
            {fileName}: {parsed.file.source === 'local' ? 'device export' : 'account export'} from {new Date(parsed.file.exportedAt).toLocaleString()}
          </p>
          <ul className="list-disc ps-5">
            {parsed.counts.map((c) => (
              <li key={c.section}>
                {label(c.section)}: {c.count}
              </li>
            ))}
          </ul>
          {parsed.file.encryptedFields === 'excluded' && (
            <Alert variant="warning">This file was exported without its private text fields, so records that need them will be skipped.</Alert>
          )}
          {blocked ? (
            <Alert variant="warning">
              This file comes from a device, so it cannot be imported into an account here. Sign out and import it on this device;
              you can then move device data into your account when you sign in.
            </Alert>
          ) : (
            <Button onClick={() => setConfirming(true)} loading={busy} data-testid="import-start">
              Import into {destination}
            </Button>
          )}
          <Button variant="secondary" onClick={reset}>
            Choose a different file
          </Button>
        </div>
      )}

      {message && (
        <div data-testid="data-transfer-status">
          <Alert variant={message.variant}>{message.text}</Alert>
        </div>
      )}

      <Modal open={confirming} title={`Import into ${destination}?`} onClose={() => setConfirming(false)}>
        <p className="mb-2">
          This adds the records listed above to {destination}. It only works if {destination} is empty, and it is all or nothing.
        </p>
        {toAccount && <p className="mb-2">The file&rsquo;s contents are re-encrypted on the server. Attachment files are not included in exports.</p>}
        <p className="mb-4">There is no one-click undo.</p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
          <Button onClick={() => void onConfirm()} data-testid="import-confirm">
            Yes, import
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
