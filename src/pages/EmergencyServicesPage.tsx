import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { ErrorState, LoadingState } from '../components/common';
import ServiceEntryCard from '../components/services/ServiceEntryCard';
import {
  groupByCategory,
  listRegions,
  listServiceEntries,
  SERVICE_CATEGORIES,
} from '../services/resourceAdminService';
import type { ServiceEntry } from '../types';

export default function EmergencyServicesPage() {
  const { t } = useLanguage();
  const [region, setRegion] = useState('');
  const [regions, setRegions] = useState<string[]>([]);
  const [entries, setEntries] = useState<ServiceEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [rs, es] = await Promise.all([listRegions(), listServiceEntries(region || undefined)]);
      setRegions(rs);
      setEntries(es);
    } catch {
      setFailed(true);
    }
  }, [region]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = entries ? groupByCategory(entries) : null;

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">{t('page.emergencyServices')}</h1>
      <p>{t('services.intro')}</p>
      <p role="note" className="rounded-card border border-accent-600 bg-white p-3 text-sm">
        {t('services.dialerNotice')}
      </p>

      <div>
        <label htmlFor="service-region" className="mr-2 font-semibold">
          {t('services.regionLabel')}
        </label>
        <select
          id="service-region"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="rounded-lg border border-plum-700 bg-white px-3 py-2"
        >
          <option value="">{t('services.allRegions')}</option>
          {regions.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      {failed && <ErrorState message={t('services.loadError')} onRetry={() => void load()} />}
      {!failed && !groups && <LoadingState />}
      {groups &&
        SERVICE_CATEGORIES.map((cat) => (
          <section key={cat} aria-labelledby={`cat-${cat}`} className="space-y-2">
            <h2 id={`cat-${cat}`} className="text-xl font-semibold">
              {t(`services.category.${cat}`)}
            </h2>
            {groups[cat].length === 0 ? (
              <p className="text-sm text-plum-700">{t('services.noEntries')}</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {groups[cat].map((e) => (
                  <ServiceEntryCard key={e.id} entry={e} />
                ))}
              </ul>
            )}
          </section>
        ))}
      <p className="text-sm">
        <Link to="/resources-admin" className="underline">
          Manage entries (Resource Admin, local-only)
        </Link>
      </p>
    </main>
  );
}
