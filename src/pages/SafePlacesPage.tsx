import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../components/common';
import {
  createSafePlace,
  deleteSafePlace,
  getSafePlaceLink,
  listSafePlaces,
  updateSafePlace,
  type SafePlaceFieldErrors,
  type SafePlaceInput,
} from '../services/safePlacesService';
import type { SafePlace } from '../types';

function parseCoord(value: string): number | undefined {
  const v = value.trim();
  return v === '' ? undefined : Number(v);
}

function SafePlaceForm({
  place,
  onSubmit,
  onCancel,
}: {
  place: SafePlace | null;
  onSubmit: (input: SafePlaceInput) => Promise<SafePlaceFieldErrors | undefined>;
  onCancel?: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [errors, setErrors] = useState<SafePlaceFieldErrors>({});

  useEffect(() => {
    setName(place?.name ?? '');
    setAddress(place?.address ?? '');
    setLat(place?.lat !== undefined ? String(place.lat) : '');
    setLng(place?.lng !== undefined ? String(place.lng) : '');
    setErrors({});
  }, [place]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const result = await onSubmit({ name, address, lat: parseCoord(lat), lng: parseCoord(lng) });
    if (result && Object.keys(result).length > 0) {
      setErrors(result);
      return;
    }
    setErrors({});
    if (!place) {
      setName('');
      setAddress('');
      setLat('');
      setLng('');
    }
  }

  const input = 'mt-1 w-full rounded-lg border border-brand-700 p-2';
  const field = (
    key: 'name' | 'address' | 'lat' | 'lng',
    label: string,
    value: string,
    set: (v: string) => void,
    error?: string,
  ) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="font-medium">{label}</label>
      <input
        id={`${id}-${key}`}
        value={value}
        onChange={(e) => set(e.target.value)}
        inputMode={key === 'lat' || key === 'lng' ? 'decimal' : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-${key}-err` : undefined}
        className={input}
      />
      {error && (
        <p id={`${id}-${key}-err`} role="alert" className="mt-1 text-sm text-accent-700">
          {t(`places.error.${error}`)}
        </p>
      )}
    </div>
  );

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3 rounded-card bg-white p-4 shadow-card">
      <h2 className="text-lg font-semibold">{place ? t('places.edit') : t('places.add')}</h2>
      {field('name', t('places.name'), name, setName, errors.name)}
      {field('address', t('places.address'), address, setAddress)}
      <div className="grid gap-3 sm:grid-cols-2">
        {field('lat', t('places.lat'), lat, setLat, errors.lat)}
        {field('lng', t('places.lng'), lng, setLng, errors.lng)}
      </div>
      <div className="flex gap-2">
        <button type="submit" className="rounded-full bg-brand-700 px-4 py-2 text-white">{t('common.save')}</button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}

export default function SafePlacesPage() {
  const { t } = useLanguage();
  const [places, setPlaces] = useState<SafePlace[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<SafePlace | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SafePlace | null>(null);

  const refresh = useCallback(async () => {
    try {
      setPlaces(await listSafePlaces());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleSubmit(input: SafePlaceInput) {
    try {
      const result = editing ? await updateSafePlace(editing.id, input) : await createSafePlace(input);
      if (!result.ok) return result.errors;
      setEditing(null);
      await refresh();
    } catch {
      setFailed(true);
    }
    return undefined;
  }

  async function confirmDelete(target: SafePlace) {
    try {
      if (editing?.id === target.id) setEditing(null);
      await deleteSafePlace(target.id);
      await refresh();
    } catch {
      setFailed(true);
    }
  }

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">{t('page.safePlaces')}</h1>
      <p className="text-sm text-plum-700">{t('places.localNote')}</p>
      <SafePlaceForm place={editing} onSubmit={handleSubmit} onCancel={editing ? () => setEditing(null) : undefined} />
      {failed ? (
        <ErrorState onRetry={() => void refresh()} />
      ) : places === null ? (
        <LoadingState />
      ) : places.length === 0 ? (
        <EmptyState title={t('places.empty')} description={t('places.emptyHint')} />
      ) : (
        <ul className="space-y-3">
          {places.map((p) => (
            <li key={p.id} className="space-y-1 rounded-card bg-white p-4 shadow-card">
              <h2 className="font-semibold">{p.name}</h2>
              {p.address && <p className="text-sm">{p.address}</p>}
              <a
                href={getSafePlaceLink(p)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-brand-700 underline"
              >
                {p.lat !== undefined && p.lng !== undefined ? t('places.openMap') : t('places.searchMap')}
              </a>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => setEditing(p)} className="rounded-full border border-brand-700 px-3 py-1 text-brand-700">
                  {t('common.edit')}
                </button>
                <button type="button" onClick={() => setPendingDelete(p)} className="rounded-full border border-accent-700 px-3 py-1 text-accent-700">
                  {t('common.delete')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('places.deleteTitle')}
        message={pendingDelete ? `${pendingDelete.name}. ${t('places.deleteMessage')}` : undefined}
        confirmLabel={t('common.delete')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) void confirmDelete(target);
        }}
      />
    </main>
  );
}
