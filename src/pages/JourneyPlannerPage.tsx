import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ErrorState } from '../components/common';
import { listContacts } from '../services/contactsService';
import {
  createJourney,
  endJourney,
  generateChecklist,
  getAiSuggestions,
  recordCheckIn,
  startReminders,
  type JourneyFieldErrors,
} from '../services/journeyService';
import type { Journey, TrustedContact } from '../types';

function todayIso(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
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

  const input = 'mt-1 w-full rounded-lg border border-brand-700 p-2';
  const err = (key: keyof JourneyFieldErrors) =>
    errors[key] && (
      <p id={`${id}-${key}-err`} role="alert" className="mt-1 text-sm text-accent-700">
        {t(`journey.error.${errors[key]}`)}
      </p>
    );
  const aria = (key: keyof JourneyFieldErrors) => ({
    'aria-invalid': errors[key] ? true : undefined,
    'aria-describedby': errors[key] ? `${id}-${key}-err` : undefined,
  });
  const contactName = contacts.find((c) => c.id === journey?.emergencyContactId)?.name;

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">{t('page.journey')}</h1>
      <p className="text-sm text-plum-700">{t('journey.localNote')}</p>

      <form onSubmit={handleSubmit} noValidate className="space-y-3 rounded-card bg-white p-4 shadow-card">
        <h2 className="text-lg font-semibold">{t('journey.formTitle')}</h2>
        <div>
          <label htmlFor={`${id}-start`} className="font-medium">{t('journey.start')}</label>
          <input id={`${id}-start`} value={start} onChange={(e) => setStart(e.target.value)} className={input} {...aria('start')} />
          {err('start')}
        </div>
        <div>
          <label htmlFor={`${id}-dest`} className="font-medium">{t('journey.destination')}</label>
          <input id={`${id}-dest`} value={destination} onChange={(e) => setDestination(e.target.value)} className={input} {...aria('destination')} />
          {err('destination')}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor={`${id}-date`} className="font-medium">{t('journey.date')}</label>
            <input id={`${id}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor={`${id}-dep`} className="font-medium">{t('journey.departure')}</label>
            <input id={`${id}-dep`} type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor={`${id}-arr`} className="font-medium">{t('journey.arrival')}</label>
            <input id={`${id}-arr`} type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} className={input} {...aria('arrivalTime')} />
            {err('arrivalTime')}
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-contact`} className="font-medium">{t('journey.contact')}</label>
          <select id={`${id}-contact`} value={contactId} onChange={(e) => setContactId(e.target.value)} className={input}>
            <option value="">{t('journey.noContact')}</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-notes`} className="font-medium">{t('journey.notes')}</label>
          <textarea id={`${id}-notes`} value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={input} />
        </div>

        <section aria-labelledby={`${id}-buddy`} data-testid="journey-buddy" className="space-y-2 rounded-lg border border-dashed border-brand-700 p-3">
          <h3 id={`${id}-buddy`} className="font-semibold">{t('journey.buddyTitle')}</h3>
          <p className="inline-block rounded-full bg-brand-700 px-2 py-0.5 text-xs text-white">{t('journey.buddyBadge')}</p>
          <p className="text-sm">{t('journey.buddyText')}</p>
          <label htmlFor={`${id}-buddyName`} className="font-medium">{t('journey.buddyName')}</label>
          <input id={`${id}-buddyName`} value={buddyName} onChange={(e) => setBuddyName(e.target.value)} className={input} />
        </section>

        <button type="submit" className="rounded-full bg-brand-700 px-4 py-2 text-white">{t('journey.submit')}</button>
      </form>

      {failed && <ErrorState message={t('journey.error.load')} />}

      {journey && (
        <>
          <section aria-labelledby={`${id}-details`} data-testid="journey-details" className="space-y-1 rounded-card bg-white p-4 shadow-card">
            <h2 id={`${id}-details`} className="text-lg font-semibold">{t('journey.detailsTitle')}</h2>
            <p>{journey.start} → {journey.destination}</p>
            <p className="text-sm">{journey.date}, {journey.departureTime}–{journey.arrivalTime}</p>
            {contactName && <p className="text-sm">{t('journey.contact')}: {contactName}</p>}
            {journey.notes && <p className="text-sm">{journey.notes}</p>}
            {journey.buddyName && <p className="text-sm">{t('journey.buddyName')}: {journey.buddyName}</p>}
            <p className="text-sm" data-testid="journey-status">{t(`journey.status.${journey.status}`)}</p>
            <p className="text-sm">
              {t('journey.checkIns')}: {journey.checkIns.length === 0 ? t('journey.noCheckIns') : journey.checkIns.length}
            </p>
          </section>

          <section aria-labelledby={`${id}-checklist`} data-testid="journey-checklist" className="rounded-card bg-white p-4 shadow-card">
            <h2 id={`${id}-checklist`} className="text-lg font-semibold">{t('journey.checklistTitle')}</h2>
            <ul className="list-disc space-y-1 ps-5">
              {generateChecklist(journey).map((item) => (
                <li key={item.id}>{item.text}</li>
              ))}
            </ul>
          </section>

          <section className="space-y-2 rounded-card bg-white p-4 shadow-card">
            {active ? (
              <>
                <p className="text-sm">{t('journey.reminderNote')}</p>
                {reminderDue && (
                  <p role="alert" data-testid="journey-reminder" className="rounded-lg bg-accent-700 p-2 text-white">
                    {t('journey.reminder')}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void markSafe()} className="rounded-full bg-brand-700 px-4 py-2 text-white">
                    {t('journey.markSafe')}
                  </button>
                  <button type="button" onClick={() => void end()} className="rounded-full border border-accent-700 px-4 py-2 text-accent-700">
                    {t('journey.end')}
                  </button>
                  <button type="button" onClick={() => void askAi()} disabled={ai === 'loading'} className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">
                    {t('journey.aiButton')}
                  </button>
                </div>
              </>
            ) : (
              <p role="status">{t('journey.ended')}</p>
            )}
            {ai === 'loading' && <p role="status">{t('journey.aiLoading')}</p>}
            {ai === 'unavailable' && <p role="status" data-testid="journey-ai-unavailable">{t('journey.aiUnavailable')}</p>}
            {typeof ai === 'object' && (
              <div data-testid="journey-ai-result">
                <p className="whitespace-pre-wrap text-sm">{ai.text}</p>
                <p className="text-xs">{t('journey.aiNote')}</p>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
