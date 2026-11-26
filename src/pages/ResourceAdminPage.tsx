import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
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

  const inputCls = 'w-full rounded-lg border border-plum-700 bg-white px-3 py-2';
  const btnCls = 'rounded-lg border border-plum-700 bg-white px-3 py-2';

  return (
    <main className="space-y-4" data-testid="resource-admin-page">
      <h1 className="text-2xl font-bold">Resource Admin</h1>
      <p role="note" className="rounded-card border border-accent-600 bg-white p-3 text-sm">
        Local-only admin tool. There is no authentication: anyone using this device can change these entries, and
        changes stay on this device. A shared organization admin dashboard is planned for the future.
      </p>
      <p>
        <Link to="/emergency-services" className="underline">
          {t('page.emergencyServices')}
        </Link>
      </p>

      <form onSubmit={(e) => void onSubmit(e)} className="space-y-3" noValidate aria-label="Resource entry form">
        <h2 className="text-xl font-semibold">{editingId ? 'Edit entry' : 'Add entry'}</h2>
        <div>
          <label htmlFor="ra-category">Category</label>
          <select
            id="ra-category"
            className={inputCls}
            value={form.category}
            aria-invalid={!!fieldErrors.category}
            onChange={(e) => setForm({ ...form, category: e.target.value as ServiceCategory | '' })}
          >
            <option value="">Select a category</option>
            {SERVICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`services.category.${c}`)}
              </option>
            ))}
          </select>
          {fieldErrors.category && (
            <p role="alert" className="text-sm text-red-700">
              {fieldErrors.category}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="ra-name">Name</label>
          <input
            id="ra-name"
            className={inputCls}
            value={form.name}
            aria-invalid={!!fieldErrors.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          {fieldErrors.name && (
            <p role="alert" className="text-sm text-red-700">
              {fieldErrors.name}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="ra-number">Phone number</label>
          <input
            id="ra-number"
            className={inputCls}
            value={form.number}
            onChange={(e) => setForm({ ...form, number: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="ra-region">Region</label>
          <input
            id="ra-region"
            className={inputCls}
            value={form.region}
            onChange={(e) => setForm({ ...form, region: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="ra-description">Description</label>
          <textarea
            id="ra-description"
            className={inputCls}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        <p className="text-sm">Saving an entry sets it to unverified until you mark it verified.</p>
        <div className="flex gap-2">
          <button type="submit" className={btnCls}>
            {editingId ? 'Save changes' : 'Add entry'}
          </button>
          {editingId && (
            <button type="button" className={btnCls} onClick={reset}>
              Cancel
            </button>
          )}
        </div>
      </form>

      <section aria-labelledby="ra-io" className="space-y-2">
        <h2 id="ra-io" className="text-xl font-semibold">
          Export and import
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnCls} onClick={() => void onExport()}>
            Export JSON
          </button>
          <label htmlFor="ra-import" className="font-semibold">
            Import JSON (replaces all entries)
          </label>
          <input
            id="ra-import"
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            data-testid="resource-import-input"
            onChange={(e) => void onImport(e)}
          />
        </div>
        {importError && (
          <p role="alert" data-testid="resource-import-error" className="text-sm text-red-700">
            {importError}
          </p>
        )}
      </section>

      {status && (
        <p role="status" className="text-sm">
          {status}
        </p>
      )}
      {loadError && <p role="alert">Could not load entries.</p>}

      <section aria-labelledby="ra-list" className="space-y-2">
        <h2 id="ra-list" className="text-xl font-semibold">
          Entries ({entries.length})
        </h2>
        {entries.length === 0 ? (
          <p className="text-sm">No entries yet.</p>
        ) : (
          <ul className="space-y-2">
            {entries.map((en) => (
              <li key={en.id} className="rounded-card border border-plum-700 bg-white p-3">
                <p className="font-semibold">{en.name}</p>
                <p className="text-sm">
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
                  <button type="button" className={btnCls} onClick={() => startEdit(en)}>
                    Edit
                  </button>
                  <button type="button" className={btnCls} onClick={() => void onVerify(en)}>
                    Mark verified
                  </button>
                  <button type="button" className={btnCls} onClick={() => void onDelete(en)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
