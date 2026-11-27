import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, ErrorState } from '../components/common';
import { Button, Card, EmptyState, FormField, LoadingState, PageHeader, controlClass, focusRing } from '../components/ui';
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

  const field = (
    key: 'name' | 'address' | 'lat' | 'lng',
    label: string,
    value: string,
    set: (v: string) => void,
    error?: string,
  ) => (
    <FormField label={label} error={error ? t(`places.error.${error}`) : undefined}>
      <input
        value={value}
        onChange={(e) => set(e.target.value)}
        inputMode={key === 'lat' || key === 'lng' ? 'decimal' : undefined}
        className={controlClass}
      />
    </FormField>
  );
  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card title={place ? t('places.edit') : t('places.add')} className="space-y-3">
        {field('name', t('places.name'), name, setName, errors.name)}
        {field('address', t('places.address'), address, setAddress)}
        <div className="grid gap-3 sm:grid-cols-2">
          {field('lat', t('places.lat'), lat, setLat, errors.lat)}
          {field('lng', t('places.lng'), lng, setLng, errors.lng)}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t('common.save')}</Button>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          )}
        </div>
      </Card>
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
      <PageHeader title={t('page.safePlaces')} description={t('places.localNote')} />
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
            <li key={p.id}>
              <Card as="div" className="space-y-1">
              <h2 className="break-words text-lg font-bold">{p.name}</h2>
              {p.address && <p className="break-words text-sm">{p.address}</p>}
              <a
                href={getSafePlaceLink(p)}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-block text-sm font-semibold text-brand-700 underline ${focusRing}`}
              >
                {p.lat !== undefined && p.lng !== undefined ? t('places.openMap') : t('places.searchMap')}
              </a>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" onClick={() => setEditing(p)}>
                  {t('common.edit')}
                </Button>
                <Button variant="danger" onClick={() => setPendingDelete(p)}>
                  {t('common.delete')}
                </Button>
              </div>
              </Card>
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
