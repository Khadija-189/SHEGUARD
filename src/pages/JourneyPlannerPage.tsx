import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ErrorState } from '../components/common';
import { Alert, Badge, Button, Card, FormField, PageHeader, controlClass } from '../components/ui';
import { listContacts } from '../services/contactsService';
import {
  createJourney,
  endJourney,
  fetchCheckInJobStatus,
  formatRelativeTime,
  type CheckInJobStatus,
  generateChecklist,
  getAiSuggestions,
  recordCheckIn,
  startReminders,
  type JourneyFieldErrors,
} from '../services/journeyService';
import { useHealth } from '../services/healthService';
import { requestLocation } from '../services/locationService';
import {
  fetchRouteEstimate,
  formatDistance,
  formatDuration,
  parseLatLng,
  type RouteEstimate,
} from '../services/routingService';
import type { Journey, TrustedContact } from '../types';

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type RouteState = 'idle' | 'loading' | 'invalid' | 'locationFailed' | RouteEstimate;

function RoutePreview() {
  const { t } = useLanguage();
  const { report } = useHealth();
  const [startText, setStartText] = useState('');
  const [destText, setDestText] = useState('');
  const [state, setState] = useState<RouteState>('idle');

  if (report?.services.routing !== 'configured') {
    return (
      <Card className="space-y-1" data-testid="route-preview">
        <h2 className="text-lg font-bold">{t('journey.route.title')}</h2>
        <p className="text-sm" data-testid="route-not-configured">{t('journey.route.notConfigured')}</p>
      </Card>
    );
  }

  async function useLocation() {
    const r = await requestLocation();
    if (r.status === 'ok') {
      setStartText(`${r.lat},${r.lng}`);
      setState('idle');
    } else {
      setState('locationFailed');
    }
  }

  async function submit() {
    const from = parseLatLng(startText);
    const to = parseLatLng(destText);
    if (!from || !to) {
      setState('invalid');
      return;
    }
    setState('loading');
    setState(await fetchRouteEstimate(from, to, 'foot'));
  }

  const result = typeof state === 'object' ? state : null;
  return (
    <Card className="space-y-3" data-testid="route-preview">
      <h2 className="text-lg font-bold">{t('journey.route.title')}</h2>
      <FormField label={t('journey.route.startCoords')}>
        <input value={startText} onChange={(e) => setStartText(e.target.value)} className={controlClass} />
      </FormField>
      <p className="text-xs">{t('journey.route.locationConsent')}</p>
      <Button type="button" variant="secondary" onClick={() => void useLocation()}>
        {t('journey.route.useLocation')}
      </Button>
      <FormField label={t('journey.route.destCoords')}>
        <input value={destText} onChange={(e) => setDestText(e.target.value)} className={controlClass} />
      </FormField>
      <Button type="button" onClick={() => void submit()} disabled={state === 'loading'}>
        {t('journey.route.get')}
      </Button>
      {state === 'loading' && <p role="status">{t('journey.route.loading')}</p>}
      {state === 'invalid' && <Alert variant="error">{t('journey.route.invalid')}</Alert>}
      {state === 'locationFailed' && <Alert variant="info">{t('journey.route.locationFailed')}</Alert>}
      {result?.status === 'no_route' && <Alert variant="info">{t('journey.route.noRoute')}</Alert>}
      {(result?.status === 'failed' || result?.status === 'not_configured') && (
        <Alert variant="info">{t('journey.route.failed')}</Alert>
      )}
      {result?.status === 'ok' && (
        <div data-testid="route-result" className="space-y-1">
          <p>{t('journey.route.distance')}: {formatDistance(result.distanceMeters)}</p>
          <p>{t('journey.route.duration')}: {formatDuration(result.durationSeconds)}</p>
          <p className="text-xs">{t('journey.route.label')}</p>
        </div>
      )}
    </Card>
  );
}

function MissedCheckInStatus() {
  const { t, language } = useLanguage();
  const { report } = useHealth();
  const [status, setStatus] = useState<CheckInJobStatus | null>(null);
  useEffect(() => {
    let live = true;
    void fetchCheckInJobStatus().then((s) => live && setStatus(s));
    return () => {
      live = false;
    };
  }, []);
  // null: signed out or server journeys unavailable, so there is nothing server-side to describe.
  if (!status || !report) return null;
  const ready = report.scheduler === 'configured' && report.services.notification === 'configured';
  return (
    <Card className="space-y-1" data-testid="missed-checkin-status">
      {!ready ? (
        <p className="text-sm" data-testid="missed-awaiting">{t('journey.missed.awaiting')}</p>
      ) : (
        <>
          <p className="text-sm" data-testid="missed-last-run">
            {status.lastRunAt
              ? `${t('journey.missed.lastChecked')} ${formatRelativeTime(status.lastRunAt, Date.now(), language)}`
              : t('journey.missed.never')}
          </p>
          <p className="text-xs">{t('journey.missed.hobbyNote')}</p>
        </>
      )}
      <p className="text-xs">{t('journey.reminderNote')}</p>
    </Card>
  );
}
export default function JourneyPlannerPage() {
  const { t } = useLanguage();
  const id = useId();
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [start, setStart] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState(todayIso());
  const [departureTime, setDepartureTime] = useState('09:00');
  const [arrivalTime, setArrivalTime] = useState('10:00');
  const [contactId, setContactId] = useState('');
  const [notes, setNotes] = useState('');
  const [buddyName, setBuddyName] = useState('');
  const [errors, setErrors] = useState<JourneyFieldErrors>({});
  const [journey, setJourney] = useState<Journey | null>(null);
  const [failed, setFailed] = useState(false);
  const [reminderDue, setReminderDue] = useState(false);
  const [ai, setAi] = useState<'idle' | 'loading' | 'unavailable' | { text: string }>('idle');
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    listContacts().then(setContacts).catch(() => setContacts([]));
  }, []);

  const active = journey?.status === 'active';
  useEffect(() => {
    if (!active) return;
    const stop = startReminders(() => setReminderDue(true));
    stopRef.current = stop;
    return () => {
      stop();
      stopRef.current = null;
    };
  }, [active, journey?.id]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const result = await createJourney({
        start, destination, date, departureTime, arrivalTime,
        emergencyContactId: contactId || undefined,
        notes,
        buddyName,
      });
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      setErrors({});
      setFailed(false);
      setReminderDue(false);
      setAi('idle');
      setJourney(result.journey);
    } catch {
      setFailed(true);
    }
  }

  async function markSafe() {
    if (!journey) return;
    try {
      setJourney(await recordCheckIn(journey.id));
      setReminderDue(false);
    } catch {
      setFailed(true);
    }
  }

  async function end() {
    if (!journey) return;
    stopRef.current?.();
    setReminderDue(false);
    try {
      setJourney(await endJourney(journey.id));
    } catch {
      setFailed(true);
    }
  }

  async function askAi() {
    if (!journey) return;
    setAi('loading');
    const r = await getAiSuggestions(journey);
    setAi(r.ok ? { text: r.suggestion } : 'unavailable');
  }

  const err = (key: keyof JourneyFieldErrors) => (errors[key] ? t(`journey.error.${errors[key]}`) : undefined);
  const contactName = contacts.find((c) => c.id === journey?.emergencyContactId)?.name;
  return (
    <main className="space-y-4">
      <PageHeader title={t('page.journey')} description={t('journey.localNote')} />
      <form onSubmit={handleSubmit} noValidate>
        <Card title={t('journey.formTitle')} className="space-y-3">
          <FormField label={t('journey.start')} error={err('start')}>
            <input value={start} onChange={(e) => setStart(e.target.value)} className={controlClass} />
          </FormField>
          <FormField label={t('journey.destination')} error={err('destination')}>
            <input value={destination} onChange={(e) => setDestination(e.target.value)} className={controlClass} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label={t('journey.date')}>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={controlClass} />
            </FormField>
            <FormField label={t('journey.departure')}>
              <input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className={controlClass} />
            </FormField>
            <FormField label={t('journey.arrival')} error={err('arrivalTime')}>
              <input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} className={controlClass} />
            </FormField>
          </div>
          <FormField label={t('journey.contact')}>
            <select value={contactId} onChange={(e) => setContactId(e.target.value)} className={controlClass}>
              <option value="">{t('journey.noContact')}</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label={t('journey.notes')}>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={controlClass} />
          </FormField>
          <section aria-labelledby={`${id}-buddy`} data-testid="journey-buddy" className="space-y-2 rounded-lg border border-dashed border-brand-700 p-3">
            <h3 id={`${id}-buddy`} className="font-semibold">{t('journey.buddyTitle')}</h3>
            <Badge>{t('journey.buddyBadge')}</Badge>
            <p className="text-sm">{t('journey.buddyText')}</p>
            <FormField label={t('journey.buddyName')}>
              <input value={buddyName} onChange={(e) => setBuddyName(e.target.value)} className={controlClass} />
            </FormField>
          </section>
          <Button type="submit">{t('journey.submit')}</Button>
        </Card>
      </form>
      <RoutePreview />
      <MissedCheckInStatus />
      {failed && <ErrorState message={t('journey.error.load')} />}
      {journey && (
        <>
          <Card aria-labelledby={`${id}-details`} data-testid="journey-details" className="space-y-1">
            <h2 id={`${id}-details`} className="text-lg font-bold">{t('journey.detailsTitle')}</h2>
            <p className="break-words">{journey.start} → {journey.destination}</p>
            <p className="text-sm">{journey.date}, {journey.departureTime}–{journey.arrivalTime}</p>
            {contactName && <p className="text-sm">{t('journey.contact')}: {contactName}</p>}
            {journey.notes && <p className="break-words text-sm">{journey.notes}</p>}
            {journey.buddyName && <p className="text-sm">{t('journey.buddyName')}: {journey.buddyName}</p>}
            <p className="text-sm" data-testid="journey-status">{t(`journey.status.${journey.status}`)}</p>
            <p className="text-sm">
              {t('journey.checkIns')}: {journey.checkIns.length === 0 ? t('journey.noCheckIns') : journey.checkIns.length}
            </p>
          </Card>
          <Card aria-labelledby={`${id}-checklist`} data-testid="journey-checklist">
            <h2 id={`${id}-checklist`} className="mb-2 text-lg font-bold">{t('journey.checklistTitle')}</h2>
            <ul className="list-disc space-y-1 ps-5">
              {generateChecklist(journey).map((item) => (
                <li key={item.id}>{item.text}</li>
              ))}
            </ul>
          </Card>
          <Card className="space-y-2">
            {active ? (
              <>
                <p className="text-sm">{t('journey.reminderNote')}</p>
                {reminderDue && (
                  <div data-testid="journey-reminder">
                    <Alert variant="error">{t('journey.reminder')}</Alert>
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void markSafe()}>{t('journey.markSafe')}</Button>
                  <Button variant="danger" onClick={() => void end()}>{t('journey.end')}</Button>
                  <Button variant="secondary" onClick={() => void askAi()} disabled={ai === 'loading'}>
                    {t('journey.aiButton')}
                  </Button>
                </div>
              </>
            ) : (
              <p role="status">{t('journey.ended')}</p>
            )}
            {ai === 'loading' && <p role="status">{t('journey.aiLoading')}</p>}
            {ai === 'unavailable' && (
              <div data-testid="journey-ai-unavailable">
                <Alert variant="info">{t('journey.aiUnavailable')}</Alert>
              </div>
            )}
            {typeof ai === 'object' && (
              <div data-testid="journey-ai-result">
                <p className="whitespace-pre-wrap text-sm">{ai.text}</p>
                <p className="text-xs">{t('journey.aiNote')}</p>
              </div>
            )}
          </Card>
        </>
      )}
    </main>
  );
}
