import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bot, MapPin, Phone, Route, Users } from 'lucide-react';
import { useLanguage } from '../i18n';
import { EmptyState, ErrorState, LoadingState, OnlineIndicator } from '../components/common';
import { MoreLinks } from '../components/layout';
import { SmsComposerPanel } from '../components/sms';
import { requestLocation } from '../services/locationService';
import { isTestMode } from '../services/sosService';
import { getAllRecords } from '../store/db';
import type { IncidentReport, Journey, SafePlace, SosRecord, TrustedContact } from '../types';

type LocationStatus = 'granted' | 'denied' | 'prompt' | 'unavailable' | 'unknown';

interface ActivityItem {
  id: string;
  labelKey: string;
  at: string;
}

interface DashboardData {
  contacts: TrustedContact[];
  places: SafePlace[];
  activity: ActivityItem[];
}

const MAX_LISTED = 5;

/** Reads permission state without prompting the user (Req 8.1: ask only after a user action). */
async function readLocationStatus(): Promise<LocationStatus> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return 'unavailable';
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const result = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return result.state;
  } catch {
    return 'unknown';
  }
}

async function loadData(): Promise<DashboardData> {
  const [contacts, places, sos, journeys, incidents] = await Promise.all([
    getAllRecords('contacts') as Promise<TrustedContact[]>,
    getAllRecords('safePlaces') as Promise<SafePlace[]>,
    getAllRecords('sosRecords') as Promise<SosRecord[]>,
    getAllRecords('journeys') as Promise<Journey[]>,
    getAllRecords('incidentReports') as Promise<IncidentReport[]>,
  ]);
  const activity: ActivityItem[] = [
    ...sos.map((s) => ({
      id: `sos-${s.id}`,
      labelKey: s.status === 'test' ? 'dashboard.activity.sosTest' : 'dashboard.activity.sos',
      at: s.createdAt,
    })),
    ...journeys.map((j) => ({
      id: `journey-${j.id}`,
      labelKey: 'dashboard.activity.journey',
      at: j.date,
    })),
    ...incidents.map((i) => ({
      id: `incident-${i.id}`,
      labelKey: 'dashboard.activity.incident',
      at: i.updatedAt,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { contacts, places, activity };
}

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-card bg-white p-5 shadow-card" aria-label={title}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

const linkClass =
  'inline-flex items-center rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-plum-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2';

export default function DashboardPage() {
  const { t, language } = useLanguage();
  const [data, setData] = useState<DashboardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [location, setLocation] = useState<LocationStatus>('unknown');

  useEffect(() => {
    let active = true;
    loadData()
      .then((d) => active && setData(d))
      .catch(() => active && setFailed(true));
    void readLocationStatus().then((s) => active && setLocation(s));
    return () => {
      active = false;
    };
  }, []);

  const [share, setShare] = useState<
    | { phase: 'idle' }
    | { phase: 'locating' }
    | { phase: 'error'; key: string }
    | { phase: 'ready'; message: string }
  >({ phase: 'idle' });
  const [shareIds, setShareIds] = useState<string[]>([]);
  const testMode = isTestMode();

  async function shareLiveLocation() {
    if (testMode) return;
    setShare({ phase: 'locating' });
    const res = await requestLocation();
    if (res.status !== 'ok') {
      const key =
        res.status === 'denied'
          ? 'dashboard.shareDenied'
          : res.status === 'timeout'
            ? 'dashboard.shareTimeout'
            : 'dashboard.shareUnavailable';
      setShare({ phase: 'error', key });
      return;
    }
    setShareIds((data?.contacts ?? []).filter((c) => c.shareSelected).map((c) => c.id));
    setShare({ phase: 'ready', message: `My current location: ${res.lat}, ${res.lng} ${res.mapLink}` });
  }

  const icon = (Icon: typeof Bot) => <Icon aria-hidden="true" className="h-5 w-5 text-brand-600" />;
  const contacts = data?.contacts ?? [];
  const primary = contacts.find((c) => c.isPrimary);
  const dateFmt = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(language === 'ur' ? 'ur-PK' : 'en-GB');
  };

  return (
    <main className="space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{t('page.dashboard')}</h1>
        <p className="text-lg font-semibold">{t('dashboard.welcome')}</p>
        <p className="text-sm text-plum-700">{t('dashboard.welcomeSub')}</p>
      </header>

      {failed && (
        <ErrorState
          onRetry={() => {
            setFailed(false);
            loadData()
              .then(setData)
              .catch(() => setFailed(true));
          }}
        />
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title={t('dashboard.sosTitle')} icon={icon(AlertTriangle)}>
          <p className="text-sm">{t('dashboard.sosText')}</p>
          <Link to="/sos" className={linkClass}>
            {t('dashboard.sosButton')}
          </Link>
        </Card>

        <Card title={t('dashboard.girlAiTitle')} icon={icon(Bot)}>
          <p className="text-sm">{t('dashboard.girlAiText')}</p>
          <Link to="/girl-ai" className={linkClass}>
            {t('dashboard.girlAiButton')}
          </Link>
        </Card>

        <Card title={t('dashboard.contactsTitle')} icon={icon(Users)}>
          {data === null && !failed ? (
            <LoadingState />
          ) : contacts.length === 0 ? (
            <EmptyState
              title={t('contacts.empty')}
              description={t('dashboard.contactsEmptyHint')}
              action={
                <Link to="/contacts" className={linkClass}>
                  {t('dashboard.contactsAdd')}
                </Link>
              }
            />
          ) : (
            <>
              <p className="text-sm">
                {contacts.length} {t('dashboard.contactsCount')}. {t('dashboard.contactsPrimary')}:{' '}
                <strong>{primary ? primary.name : t('dashboard.contactsNone')}</strong>
              </p>
              <Link to="/contacts" className={linkClass}>
                {t('dashboard.contactsManage')}
              </Link>
            </>
          )}
        </Card>

        <Card title={t('dashboard.locationTitle')} icon={icon(MapPin)}>
          <p className="text-sm" data-testid="location-status">
            {t(`dashboard.location.${location}`)}
          </p>
        </Card>

        <Card title={t('dashboard.shareTitle')} icon={icon(MapPin)}>
          <p className="text-sm">{t('dashboard.shareText')}</p>
          {testMode && <p role="status" className="text-sm">{t('dashboard.shareTestMode')}</p>}
          <button
            type="button"
            className={linkClass}
            onClick={() => void shareLiveLocation()}
            disabled={testMode || share.phase === 'locating'}
          >
            {share.phase === 'error' ? t('dashboard.shareRetry') : t('dashboard.shareButton')}
          </button>
          {share.phase === 'locating' && <p role="status">{t('dashboard.shareLocating')}</p>}
          {share.phase === 'error' && <p role="alert">{t(share.key)}</p>}
          {share.phase === 'ready' && (
            <>
              <p className="break-words text-sm" aria-label={t('dashboard.shareMessageLabel')}>{share.message}</p>
              <SmsComposerPanel
                idPrefix="dash"
                message={share.message}
                contacts={contacts}
                selectedIds={shareIds}
                onSelectedChange={setShareIds}
                testMode={testMode}
              />
            </>
          )}
        </Card>
        <Card title={t('dashboard.journeyTitle')} icon={icon(Route)}>
          <p className="text-sm">{t('dashboard.journeyText')}</p>
          <Link to="/journey" className={linkClass}>
            {t('dashboard.journeyButton')}
          </Link>
        </Card>

        <Card title={t('dashboard.servicesTitle')} icon={icon(Phone)}>
          <p className="text-sm">{t('dashboard.servicesText')}</p>
          <Link to="/emergency-services" className={linkClass}>
            {t('dashboard.servicesButton')}
          </Link>
        </Card>

        <Card title={t('dashboard.connectionTitle')} icon={icon(Phone)}>
          <OnlineIndicator />
        </Card>

        <Card title={t('dashboard.tipsTitle')} icon={icon(AlertTriangle)}>
          <ul className="list-disc space-y-1 ps-5 text-sm">
            <li>{t('dashboard.tip1')}</li>
            <li>{t('dashboard.tip2')}</li>
            <li>{t('dashboard.tip3')}</li>
          </ul>
        </Card>

        <Card title={t('dashboard.activityTitle')} icon={icon(Route)}>
          {data === null && !failed ? (
            <LoadingState />
          ) : (data?.activity.length ?? 0) === 0 ? (
            <EmptyState title={t('dashboard.activityEmpty')} description={t('dashboard.activityEmptyHint')} />
          ) : (
            <>
              <ul className="space-y-1 text-sm">
                {data!.activity.slice(0, MAX_LISTED).map((a) => (
                  <li key={a.id}>
                    {t(a.labelKey)} <span className="text-plum-700">({dateFmt(a.at)})</span>
                  </li>
                ))}
              </ul>
              <Link to="/history" className="text-sm font-semibold text-brand-600 underline">
                {t('dashboard.activityViewAll')}
              </Link>
            </>
          )}
        </Card>

        <Card title={t('dashboard.placesTitle')} icon={icon(MapPin)}>
          {data === null && !failed ? (
            <LoadingState />
          ) : (data?.places.length ?? 0) === 0 ? (
            <EmptyState
              title={t('dashboard.placesEmpty')}
              description={t('dashboard.placesEmptyHint')}
              action={
                <Link to="/safe-places" className={linkClass}>
                  {t('dashboard.placesAdd')}
                </Link>
              }
            />
          ) : (
            <>
              <ul className="space-y-1 text-sm">
                {data!.places.slice(0, MAX_LISTED).map((p) => (
                  <li key={p.id}>
                    <strong>{p.name}</strong>
                    {p.address ? ` – ${p.address}` : ''}
                  </li>
                ))}
              </ul>
              <Link to="/safe-places" className="text-sm font-semibold text-brand-600 underline">
                {t('dashboard.placesManage')}
              </Link>
            </>
          )}
        </Card>
      </div>
      <MoreLinks />
    </main>
  );
}
