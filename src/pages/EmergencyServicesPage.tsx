import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { ErrorState } from '../components/common';
import { Alert, FormField, LoadingState, PageHeader, controlClass, focusRing } from '../components/ui';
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
      <PageHeader title={t('page.emergencyServices')} description={t('services.intro')} />
      <div role="note">
        <Alert variant="warning">{t('services.dialerNotice')}</Alert>
      </div>
      <div className="max-w-sm">
        <FormField label={t('services.regionLabel')}>
          <select id="service-region" value={region} onChange={(e) => setRegion(e.target.value)} className={controlClass}>
            <option value="">{t('services.allRegions')}</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      {failed && <ErrorState message={t('services.loadError')} onRetry={() => void load()} />}
      {!failed && !groups && <LoadingState />}
      {groups &&
        SERVICE_CATEGORIES.map((cat) => (
          <section key={cat} aria-labelledby={`cat-${cat}`} className="space-y-2">
            <h2 id={`cat-${cat}`} className="text-xl font-bold text-brand-800">
              {t(`services.category.${cat}`)}
            </h2>
            {groups[cat].length === 0 ? (
              <p className="text-sm text-brand-700">{t('services.noEntries')}</p>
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
        <Link to="/resources-admin" className={`underline ${focusRing}`}>
          Manage entries (Resource Admin, local-only)
        </Link>
      </p>
    </main>
  );
}
