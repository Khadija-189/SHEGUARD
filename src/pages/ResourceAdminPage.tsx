import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { useAuth } from '../store/AuthContext';
import { getResourcesSummary, type ResourcesSummary } from '../services/adminService';
import { Alert, Button, Card, FormField, PageHeader, controlClass, focusRing } from '../components/ui';
import {
  addServiceEntry,
  deleteServiceEntry,
  exportServiceEntries,
  importServiceEntries,
  listServiceEntries,
  ResourceValidationError,
  SERVICE_CATEGORIES,
  updateServiceEntry,
  verifyServiceEntry,
  type ServiceEntryField,
} from '../services/resourceAdminService';
import type { ServiceCategory, ServiceEntry } from '../types';

interface FormState {
  category: ServiceCategory | '';
  name: string;
  number: string;
  description: string;
  region: string;
}

const EMPTY: FormState = { category: '', name: '', number: '', description: '', region: '' };

export default function ResourceAdminPage() {
  const { t } = useLanguage();
  const { status: authStatus, user } = useAuth();
  const isAdmin = authStatus === 'signedIn' && user?.role === 'admin';
  const [server, setServer] = useState<ResourcesSummary | null>(null);
  const [serverError, setServerError] = useState(false);
  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    void getResourcesSummary().then((r) => {
      if (!live) return;
      if (r.ok) setServer(r.data);
      else setServerError(true);
    });
    return () => {
      live = false;
    };
  }, [isAdmin]);
  const [entries, setEntries] = useState<ServiceEntry[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ServiceEntryField, string>>>({});
  const [importError, setImportError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setEntries(await listServiceEntries());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const reset = () => {
    setForm(EMPTY);
    setEditingId(null);
    setFieldErrors({});
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    try {
      const data = { ...form, category: form.category as ServiceCategory };
      if (editingId) await updateServiceEntry(editingId, data);
      else await addServiceEntry(data);
      reset();
      setStatus(editingId ? 'Entry updated and set to unverified.' : 'Entry added as unverified.');
      await load();
    } catch (err) {
      if (err instanceof ResourceValidationError) setFieldErrors(err.errors);
      else setStatus('Could not save the entry.');
    }
  };

  const startEdit = (entry: ServiceEntry) => {
    setEditingId(entry.id);
    setFieldErrors({});
    setForm({
      category: entry.category,
      name: entry.name,
      number: entry.number,
      description: entry.description,
      region: entry.region,
    });
  };

  const onDelete = async (entry: ServiceEntry) => {
    if (!window.confirm(`Delete "${entry.name}"?`)) return;
    await deleteServiceEntry(entry.id);
    if (editingId === entry.id) reset();
    await load();
  };

  const onVerify = async (entry: ServiceEntry) => {
    await verifyServiceEntry(entry.id);
    await load();
  };

  const onExport = async () => {
    const json = await exportServiceEntries();
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sheguard-resources.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatus('Exported entries to sheguard-resources.json.');
  };

  const onImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    setStatus(null);
    try {
      const imported = await importServiceEntries(await file.text());
      setStatus(`Imported ${imported.length} entries. Existing entries were replaced.`);
      reset();
      await load();
    } catch (err) {
      setImportError(
        `Import rejected, existing entries were not changed. ${err instanceof Error ? err.message : 'Unknown error.'}`,
      );
    }
  };

  return (
    <main className="space-y-4" data-testid="resource-admin-page">
      <PageHeader title="Resource Admin" />
      <div role="note">
        <Alert variant="warning">
          Local-only admin tool. There is no authentication: anyone using this device can change these entries, and
          changes stay on this device. A shared organization admin dashboard is planned for the future.
        </Alert>
      </div>
      {isAdmin && (
        <Card title="Server directory" className="space-y-1" data-testid="server-directory">
          {server ? (
            <>
              <p>
                Server entries: {server.counts.total} (verified {server.counts.verified}, unverified {server.counts.unverified}).
                Manage them through the server API (/api/resources).
              </p>
              <ul className="text-sm">
                {server.resources.slice(0, 50).map((r) => (
                  <li key={r.id}>{r.name} · {r.category} · {r.verificationStatus}</li>
                ))}
              </ul>
            </>
          ) : serverError ? (
            <p>The server directory is unavailable. Only the on-device list below is shown.</p>
          ) : (
            <p>Loading server directory…</p>
          )}
          <p className="text-sm font-semibold">Everything below edits the on-device list only; it does not change the server directory.</p>
        </Card>
      )}
      <p>
        <Link to="/emergency-services" className={`font-semibold text-brand-700 underline ${focusRing}`}>
          {t('page.emergencyServices')}
        </Link>
      </p>
      <form onSubmit={(e) => void onSubmit(e)} noValidate aria-label="Resource entry form">
        <Card title={editingId ? 'Edit entry' : 'Add entry'} className="space-y-3">
          <FormField label="Category" error={fieldErrors.category}>
            <select
              id="ra-category"
              className={controlClass}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory | '' })}
            >
              <option value="">Select a category</option>
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`services.category.${c}`)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Name" error={fieldErrors.name}>
            <input id="ra-name" className={controlClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Phone number">
            <input id="ra-number" className={controlClass} value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
          </FormField>
          <FormField label="Region">
            <input id="ra-region" className={controlClass} value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} />
          </FormField>
          <FormField label="Description">
            <textarea
              id="ra-description"
              className={controlClass}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </FormField>
          <p className="text-sm">Saving an entry sets it to unverified until you mark it verified.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{editingId ? 'Save changes' : 'Add entry'}</Button>
            {editingId && (
              <Button variant="secondary" onClick={reset}>
                Cancel
              </Button>
            )}
          </div>
        </Card>
      </form>
      <Card aria-labelledby="ra-io" className="space-y-3">
        <h2 id="ra-io" className="text-lg font-bold">
          Export and import
        </h2>
        <div>
          <Button variant="secondary" onClick={() => void onExport()}>
            Export JSON
          </Button>
        </div>
        <FormField label="Import JSON (replaces all entries)">
          <input
            id="ra-import"
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            data-testid="resource-import-input"
            className={`${controlClass} text-sm`}
            onChange={(e) => void onImport(e)}
          />
        </FormField>
        {importError && (
          <div data-testid="resource-import-error">
            <Alert variant="error">{importError}</Alert>
          </div>
        )}
      </Card>
      {status && <Alert variant="success">{status}</Alert>}
      {loadError && <Alert variant="error">Could not load entries.</Alert>}
      <Card aria-labelledby="ra-list" className="space-y-2">
        <h2 id="ra-list" className="text-lg font-bold">
          Entries ({entries.length})
        </h2>
        {entries.length === 0 ? (
          <p className="text-sm">No entries yet.</p>
        ) : (
          <ul className="space-y-2">
            {entries.map((en) => (
              <li key={en.id} className="rounded-lg border border-brand-700 bg-white p-3">
                <p className="break-words font-semibold">{en.name}</p>
                <p className="break-words text-sm">
                  {t(`services.category.${en.category}`)}
                  {en.region ? ` · ${en.region}` : ''}
                  {en.number ? ` · ${en.number}` : ''}
                </p>
                <p className="text-sm">
                  {en.verificationStatus === 'verified'
                    ? `Verified${en.lastVerifiedAt ? ` on ${en.lastVerifiedAt.slice(0, 10)}` : ''}`
                    : 'Unverified'}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => startEdit(en)}>
                    Edit
                  </Button>
                  <Button variant="secondary" onClick={() => void onVerify(en)}>
                    Mark verified
                  </Button>
                  <Button variant="danger" onClick={() => void onDelete(en)}>
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}
