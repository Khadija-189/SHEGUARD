import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, FormField, LoadingState, PageHeader, controlClass, focusRing } from '../components/ui';
import { useAuth } from '../store/AuthContext';
import {
  CYCLE_FLOWS,
  CYCLE_NOTES_MAX,
  CYCLE_SYMPTOMS,
  CONCERNING_SYMPTOMS,
  ESTIMATE_DISCLAIMER,
  ESTIMATE_LABEL,
  validateCycleDates,
  type ConsultSuggestion,
  type CycleEstimate,
  type CycleFlow,
  type CycleSymptom,
} from '../shared/cycle';
import {
  FLOW_LABELS,
  SYMPTOM_LABELS,
  createCycle,
  deleteAllCycle,
  deleteCycle,
  getCycleEstimate,
  isSharingWithGirlAi,
  listCycle,
  setSharingWithGirlAi,
  updateCycle,
  type CycleRecord,
} from '../services/cycleService';

const FIELD_MESSAGES: Record<string, string> = {
  required: 'Choose a start date.',
  invalid_date: 'Enter a real date.',
  date_in_future: 'This date is in the future. Use today or an earlier date.',
  end_before_start: 'The end date cannot be earlier than the start date.',
  period_too_long: 'That period is longer than a month. Check the dates.',
  too_long: 'That is too long.',
};
const fieldMessage = (code?: string) => (code ? (FIELD_MESSAGES[code] ?? 'Please check this field.') : undefined);
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

interface FormState {
  periodStart: string;
  periodEnd: string;
  symptoms: CycleSymptom[];
  flow: CycleFlow | '';
  notes: string;
}
const EMPTY_FORM: FormState = { periodStart: '', periodEnd: '', symptoms: [], flow: '', notes: '' };

function SuggestionNotice({ suggestion }: { suggestion: ConsultSuggestion | null }) {
  if (!suggestion?.suggest) return null;
  return (
    <Alert variant="warning" title="Consider speaking to a healthcare professional">
      Some of what you recorded is worth discussing with a qualified health professional. This is not a diagnosis. If you feel very unwell, seek medical care or call your local emergency number.
    </Alert>
  );
}

function EstimateCard({ estimate }: { estimate: CycleEstimate | null }) {
  return (
    <Card title="Estimate" aria-label="Period estimate" data-testid="estimate-card">
      <p className="text-sm font-semibold text-brand-800" data-testid="estimate-label">{ESTIMATE_LABEL}</p>
      {estimate === null ? (
        <LoadingState />
      ) : estimate.status === 'insufficient_data' ? (
        <p className="mt-2 text-sm" data-testid="estimate-insufficient">
          Add at least {estimate.recordsNeeded} periods to see an estimate. You have {estimate.recordCount}.
        </p>
      ) : (
        <div className="mt-2 space-y-1 text-sm">
          <p>
            Your next period may start around <strong>{estimate.nextPeriod.estimated}</strong>, most likely between{' '}
            <strong>{estimate.nextPeriod.earliest}</strong> and <strong>{estimate.nextPeriod.latest}</strong>.
          </p>
          <p>
            Average cycle: about {estimate.averageCycleLengthDays} days (usual variation about {estimate.variabilityDays} days, from{' '}
            {estimate.shortestCycleDays} to {estimate.longestCycleDays}).
          </p>
        </div>
      )}
      <p className="mt-2 text-xs text-brand-700">{ESTIMATE_DISCLAIMER}</p>
    </Card>
  );
}

function SharingCard() {
  const [shared, setShared] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void isSharingWithGirlAi().then((v) => active && setShared(v));
    return () => {
      active = false;
    };
  }, []);
  async function toggle(next: boolean) {
    setError(false);
    const ok = await setSharingWithGirlAi(next);
    if (ok) setShared(next);
    else setError(true);
  }
  return (
    <Card title="Share with Girl AI" data-testid="sharing-card">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className={`mt-0.5 h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
          data-testid="cycle-sharing-toggle"
          checked={shared === true}
          disabled={shared === null}
          onChange={(e) => void toggle(e.target.checked)}
        />
        <span>Let Girl AI see a short summary of my cycle (off by default)</span>
      </label>
      <p className="mt-2 text-xs text-brand-700">
        If on, Girl AI sees only your last period start date, your average cycle length and the estimated window for your next period.
        It never sees your symptoms, flow or notes. It also needs “Girl AI memory” to be on in Settings. You can turn this off at any time.
      </p>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-800">Could not save this choice. Try again.</p>}
    </Card>
  );
}

function RecordForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  initial: FormState;
  onSubmit: (f: FormState) => Promise<Record<string, string> | null>;
  onCancel?: () => void;
  submitLabel: string;
}) {
  const [form, setForm] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!form.periodStart) local.periodStart = 'required';
    else {
      const d = validateCycleDates(form.periodStart, form.periodEnd || null, todayLocal());
      if (d.startDate) local.periodStart = d.startDate;
      if (d.endDate) local.periodEnd = d.endDate;
    }
    if (form.notes.length > CYCLE_NOTES_MAX) local.notes = 'too_long';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    const remote = await onSubmit(form);
    setBusy(false);
    if (remote) setErrors(remote);
    else if (!onCancel) setForm(EMPTY_FORM);
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3" aria-label="Cycle record form" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Period start date" required error={fieldMessage(errors.periodStart)}>
          <input type="date" className={controlClass} value={form.periodStart} max={todayLocal()} onChange={(e) => set('periodStart', e.target.value)} />
        </FormField>
        <FormField label="Period end date (optional)" error={fieldMessage(errors.periodEnd)}>
          <input type="date" className={controlClass} value={form.periodEnd} max={todayLocal()} onChange={(e) => set('periodEnd', e.target.value)} />
        </FormField>
      </div>
      <FormField label="Flow (optional)">
        <select className={controlClass} value={form.flow} onChange={(e) => set('flow', e.target.value as CycleFlow | '')}>
          <option value="">Not recorded</option>
          {CYCLE_FLOWS.map((f) => (
            <option key={f} value={f}>{FLOW_LABELS[f]}</option>
          ))}
        </select>
      </FormField>
      <fieldset className="space-y-1">
        <legend className="font-semibold text-brand-800">Symptoms (optional)</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {CYCLE_SYMPTOMS.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className={`h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`}
                checked={form.symptoms.includes(s)}
                onChange={(e) => set('symptoms', e.target.checked ? [...form.symptoms, s] : form.symptoms.filter((x) => x !== s))}
              />
              {SYMPTOM_LABELS[s]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField label="Notes (optional)" hint="Private. Encrypted on the server." error={fieldMessage(errors.notes)}>
        <textarea className={controlClass} rows={3} maxLength={CYCLE_NOTES_MAX} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>{submitLabel}</Button>
        {onCancel && <Button variant="secondary" onClick={onCancel}>Cancel</Button>}
      </div>
    </form>
  );
}

export default function CyclePage() {
  const { status } = useAuth();
  const [records, setRecords] = useState<CycleRecord[] | null>(null);
  const [suggestion, setSuggestion] = useState<ConsultSuggestion | null>(null);
  const [estimate, setEstimate] = useState<CycleEstimate | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const [list, est] = await Promise.all([listCycle(), getCycleEstimate()]);
    if (!list.ok) {
      setFailed(true);
      return;
    }
    setRecords(list.data.records);
    setSuggestion(list.data.suggestion);
    setEstimate(est.ok ? est.data.estimate : null);
  }, []);

  useEffect(() => {
    if (status === 'signedIn') void load();
  }, [status, load]);

  const toForm = (r: CycleRecord): FormState => ({
    periodStart: r.periodStart,
    periodEnd: r.periodEnd ?? '',
    symptoms: r.symptoms.filter((s): s is CycleSymptom => (CYCLE_SYMPTOMS as readonly string[]).includes(s)),
    flow: (CYCLE_FLOWS as readonly string[]).includes(r.flow ?? '') ? (r.flow as CycleFlow) : '',
    notes: r.notes ?? '',
  });

  async function save(id: string | null, f: FormState): Promise<Record<string, string> | null> {
    const body = {
      periodStart: f.periodStart,
      periodEnd: f.periodEnd || null,
      symptoms: f.symptoms,
      flow: f.flow || null,
      notes: f.notes.trim() || null,
    };
    const res = id ? await updateCycle(id, body) : await createCycle(body);
    if (!res.ok) return res.error.fields ?? { periodStart: 'invalid_date' };
    setEditing(null);
    await load();
    return null;
  }

  async function remove(id: string) {
    const res = await deleteCycle(id);
    if (res.ok) await load();
  }

  async function removeAll() {
    const res = await deleteAllCycle();
    setConfirmAll(false);
    if (res.ok) await load();
  }

  return (
    <main className="space-y-4">
      <PageHeader title="Cycle tracker" description="Record your periods and see an approximate estimate from your own history." />
      <Alert variant="info" title="Not medical advice">
        {ESTIMATE_DISCLAIMER} The tracker never diagnoses and never suggests medication.
      </Alert>

      {status === 'loading' && <LoadingState />}

      {(status === 'signedOut' || status === 'unavailable') && (
        <Alert variant="warning" title="Sign in to use the cycle tracker">
          {status === 'unavailable'
            ? 'Accounts are not available on this server, so the cycle tracker cannot be used. Nothing is saved on this device.'
            : 'Cycle records are health data, so they are saved only in your signed-in account, encrypted on the server. Nothing is saved on this device.'}{' '}
          {status === 'signedOut' && (
            <Link to="/login" className={`font-semibold underline ${focusRing}`}>Sign in</Link>
          )}
        </Alert>
      )}

      {status === 'signedIn' && (
        <>
          {failed && <ErrorState action={<Button onClick={() => void load()}>Try again</Button>} />}
          <SuggestionNotice suggestion={suggestion} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Add a period">
              <RecordForm initial={EMPTY_FORM} submitLabel="Save period" onSubmit={(f) => save(null, f)} />
            </Card>
            <div className="space-y-4">
              <EstimateCard estimate={estimate} />
              <SharingCard />
            </div>
          </div>

          <Card title="History" data-testid="cycle-history">
            {records === null && !failed ? (
              <LoadingState />
            ) : records && records.length === 0 ? (
              <EmptyState title="No periods recorded yet" description="Add your first period above." />
            ) : (
              <ul className="space-y-3">
                {records?.map((r) => (
                  <li key={r.id} className="rounded-lg border border-brand-100 p-3" data-testid="cycle-record">
                    {editing === r.id ? (
                      <RecordForm initial={toForm(r)} submitLabel="Save changes" onCancel={() => setEditing(null)} onSubmit={(f) => save(r.id, f)} />
                    ) : (
                      <div className="space-y-1 text-sm">
                        <p className="font-semibold">
                          {r.periodStart}
                          {r.periodEnd ? ` to ${r.periodEnd}` : ''}
                          {r.flow && (CYCLE_FLOWS as readonly string[]).includes(r.flow) ? ` · ${FLOW_LABELS[r.flow as CycleFlow]} flow` : ''}
                        </p>
                        {r.symptoms.length > 0 && (
                          <p className="flex flex-wrap gap-1">
                            {r.symptoms.map((s) => (
                              <Badge key={s} variant={(CONCERNING_SYMPTOMS as readonly string[]).includes(s) ? 'warning' : 'neutral'}>
                                {SYMPTOM_LABELS[s as CycleSymptom] ?? s}
                              </Badge>
                            ))}
                          </p>
                        )}
                        {r.notes && <p className="whitespace-pre-wrap text-brand-700">{r.notes}</p>}
                        <div className="flex gap-2 pt-1">
                          <Button variant="secondary" onClick={() => setEditing(r.id)} aria-label={`Edit period starting ${r.periodStart}`}>Edit</Button>
                          <Button variant="danger" onClick={() => void remove(r.id)} aria-label={`Delete period starting ${r.periodStart}`}>Delete</Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {records && records.length > 0 && (
            <Card title="Delete all cycle data">
              {confirmAll ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm">This permanently deletes every cycle record in your account.</p>
                  <Button variant="danger" onClick={() => void removeAll()}>Yes, delete everything</Button>
                  <Button variant="secondary" onClick={() => setConfirmAll(false)}>Cancel</Button>
                </div>
              ) : (
                <Button variant="danger" onClick={() => setConfirmAll(true)}>Delete all cycle records</Button>
              )}
            </Card>
          )}
        </>
      )}
    </main>
  );
}
