import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bot, MapPin, Phone, Route, Users } from 'lucide-react';
import { useLanguage } from '../i18n';
import { EmptyState, ErrorState, LoadingState, OnlineIndicator } from '../components/common';
import { Card as UiCard, HeroOrbs, focusRing } from '../components/ui';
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

function Card({ title, icon, children, tone }: { title: string; icon: ReactNode; children: ReactNode; tone?: 'sos' }) {
  const sos = tone === 'sos';
  return (
    <UiCard
      className={`space-y-3 p-5 ${sos ? 'border-0 bg-gradient-to-br from-[#b91c1c] via-[#9f1239] to-[#580828] text-white md:col-span-2 xl:col-span-1' : 'card-hover'}`}
      aria-label={title}
    >
      <h2 className="flex items-center gap-3 font-display text-lg font-semibold">
        <span className={sos ? 'icon-tile !bg-white/20 !text-white' : 'icon-tile'}>{icon}</span>
        {title}
      </h2>
      {children}
    </UiCard>
  );
}

const sosLinkClass = `inline-flex min-h-[48px] items-center rounded-full bg-[#fffdfc] px-6 py-2 text-base font-bold text-red-800 shadow-lift hover:brightness-95 ${focusRing}`;
const linkClass =
  `inline-flex min-h-[44px] items-center rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 ${focusRing}`;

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

  const icon = (Icon: typeof Bot) => <Icon aria-hidden="true" className="h-5 w-5" />;
  const contacts = data?.contacts ?? [];
  const primary = contacts.find((c) => c.isPrimary);
  const dateFmt = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(language === 'ur' ? 'ur-PK' : 'en-GB');
  };

  return (
    <main className="space-y-4">
      <header className="bg-hero relative overflow-hidden rounded-[1.75rem] p-6 text-white shadow-lift sm:p-8">
        <HeroOrbs className="pointer-events-none absolute -right-16 -top-20 h-72 w-72" />
        <div className="relative space-y-1">
          <h1 className="text-sm font-semibold uppercase tracking-wide text-[#f1c4b0] [font-family:var(--font-sans)]">{t('page.dashboard')}</h1>
          <p className="font-display text-2xl font-bold sm:text-3xl">{t('dashboard.welcome')}</p>
          <p className="text-sm text-brand-50">{t('dashboard.welcomeSub')}</p>
        </div>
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
        <Card title={t('dashboard.sosTitle')} icon={icon(AlertTriangle)} tone="sos">
          <p className="text-sm text-white/90">{t('dashboard.sosText')}</p>
          <Link to="/sos" className={`${sosLinkClass}`}>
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
          <ul className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 text-sm" tabIndex={0} aria-label={t('dashboard.tipsTitle')}>
            {['dashboard.tip1', 'dashboard.tip2', 'dashboard.tip3'].map((k) => (
              <li key={k} className="min-w-[80%] shrink-0 snap-start rounded-2xl bg-blush-100 p-4 text-brand-800 sm:min-w-[60%]">
                {t(k)}
              </li>
            ))}
          </ul>
        </Card>

        <Card title={t('dashboard.activityTitle')} icon={icon(Route)}>
          {data === null && !failed ? (
            <LoadingState />
          ) : (data?.activity.length ?? 0) === 0 ? (
            <EmptyState title={t('dashboard.activityEmpty')} description={t('dashboard.activityEmptyHint')} />
          ) : (
            <>
              <ul className="space-y-3 border-s-2 border-gold-500/50 ps-4 text-sm">
                {data!.activity.slice(0, MAX_LISTED).map((a) => (
                  <li key={a.id} className="relative before:absolute before:-start-[1.4rem] before:top-1.5 before:h-2.5 before:w-2.5 before:rounded-full before:bg-gold-500">
                    {t(a.labelKey)} <span className="text-brand-700">({dateFmt(a.at)})</span>
                  </li>
                ))}
              </ul>
              <Link to="/history" className="text-sm font-semibold text-brand-700 underline">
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
              <Link to="/safe-places" className="text-sm font-semibold text-brand-700 underline">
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
