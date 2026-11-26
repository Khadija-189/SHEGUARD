import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../components/common';
import {
  createIncident,
  deleteIncident,
  generateIncidentText,
  listIncidents,
  structureIncidentWithAi,
  updateIncident,
  type IncidentFieldErrors,
  type IncidentInput,
  type IncidentSaveMode,
} from '../services/incidentService';
import type { IncidentReport } from '../types';

const EMPTY: IncidentInput = { title: '', description: '', occurredAt: '', location: '', notes: '' };

function downloadText(report: IncidentReport) {
  const blob = new Blob([generateIncidentText(report)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `incident-report-${report.id}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function IncidentForm({
  report,
  onSave,
  onCancel,
}: {
  report: IncidentReport | null;
  onSave: (input: IncidentInput, mode: IncidentSaveMode) => Promise<IncidentFieldErrors | undefined>;
  onCancel?: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  const [values, setValues] = useState<IncidentInput>(EMPTY);
  const [errors, setErrors] = useState<IncidentFieldErrors>({});
  const [consent, setConsent] = useState(false);
  const [aiStatus, setAiStatus] = useState<'idle' | 'working' | 'consent_required' | 'unavailable'>('idle');
  const [suggestion, setSuggestion] = useState<string | null>(null);

  useEffect(() => {
    setValues(
      report
        ? {
            title: report.title,
            description: report.description,
            occurredAt: report.occurredAt,
            location: report.location,
            notes: report.notes,
          }
        : EMPTY,
    );
    setErrors({});
    setConsent(false);
    setAiStatus('idle');
    setSuggestion(null);
  }, [report]);

  const set = (key: keyof IncidentInput) => (v: string) => setValues((prev) => ({ ...prev, [key]: v }));

  async function submit(mode: IncidentSaveMode) {
    const result = await onSave(values, mode);
    if (result && Object.keys(result).length > 0) {
      setErrors(result);
      return;
    }
    setErrors({});
    if (!report) {
      setValues(EMPTY);
      setConsent(false);
      setSuggestion(null);
    }
  }

  async function runAi() {
    setSuggestion(null);
    setAiStatus('working');
    const result = await structureIncidentWithAi(values, consent);
    if (result.ok) {
      setSuggestion(result.structured);
      setAiStatus('idle');
    } else {
      setAiStatus(result.reason);
    }
  }

  const inputCls = 'mt-1 w-full rounded-lg border border-brand-700 p-2';
  const err = (key: 'title' | 'description') =>
    errors[key] ? (
      <p id={`${id}-${key}-err`} role="alert" className="mt-1 text-sm text-accent-700">
        {t(`incident.error.${errors[key]}`)}
      </p>
    ) : null;

  return (
    <form
      onSubmit={(e: FormEvent) => e.preventDefault()}
      noValidate
      className="space-y-3 rounded-card bg-white p-4 shadow-card"
    >
      <h2 className="text-lg font-semibold">{report ? t('incident.edit') : t('incident.new')}</h2>
      <div>
        <label htmlFor={`${id}-title`} className="font-medium">{t('incident.title')}</label>
        <input
          id={`${id}-title`}
          value={values.title}
          onChange={(e) => set('title')(e.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${id}-title-err` : undefined}
          className={inputCls}
        />
        {err('title')}
      </div>
      <div>
        <label htmlFor={`${id}-description`} className="font-medium">{t('incident.description')}</label>
        <textarea
          id={`${id}-description`}
          rows={4}
          value={values.description}
          onChange={(e) => set('description')(e.target.value)}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? `${id}-description-err` : undefined}
          className={inputCls}
        />
        {err('description')}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-occurredAt`} className="font-medium">{t('incident.occurredAt')}</label>
          <input
            id={`${id}-occurredAt`}
            type="datetime-local"
            value={values.occurredAt}
            onChange={(e) => set('occurredAt')(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor={`${id}-location`} className="font-medium">{t('incident.location')}</label>
          <input
            id={`${id}-location`}
            value={values.location}
            onChange={(e) => set('location')(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-notes`} className="font-medium">{t('incident.notes')}</label>
        <textarea
          id={`${id}-notes`}
          rows={3}
          value={values.notes}
          onChange={(e) => set('notes')(e.target.value)}
          className={inputCls}
        />
      </div>

      <fieldset className="space-y-2 rounded-lg border border-plum-700/30 p-3">
        <legend className="px-1 text-sm font-medium">{t('incident.ai.heading')}</legend>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
          <span>{t('incident.ai.consent')}</span>
        </label>
        <button
          type="button"
          onClick={() => void runAi()}
          disabled={aiStatus === 'working'}
          className="rounded-full border border-brand-700 px-3 py-1 text-brand-700"
        >
          {aiStatus === 'working' ? t('incident.ai.working') : t('incident.ai.run')}
        </button>
        {(aiStatus === 'consent_required' || aiStatus === 'unavailable') && (
          <p role="alert" className="text-sm text-accent-700">{t(`incident.ai.${aiStatus}`)}</p>
        )}
        {suggestion !== null && (
          <div className="space-y-1">
            <h3 className="text-sm font-semibold">{t('incident.ai.suggestion')}</h3>
            <pre data-testid="ai-suggestion" className="whitespace-pre-wrap rounded-lg bg-plum-50 p-2 text-sm">{suggestion}</pre>
            <button
              type="button"
              onClick={() => setSuggestion(null)}
              className="rounded-full border border-brand-700 px-3 py-1 text-sm text-brand-700"
            >
              {t('incident.ai.dismiss')}
            </button>
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void submit('draft')} className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">
          {t('incident.saveDraft')}
        </button>
        <button type="button" onClick={() => void submit('final')} className="rounded-full bg-brand-700 px-4 py-2 text-white">
          {t('incident.saveFinal')}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}

export default function IncidentDocumentationPage() {
  const { t } = useLanguage();
  const [reports, setReports] = useState<IncidentReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<IncidentReport | null>(null);
  const [pendingDelete, setPendingDelete] = useState<IncidentReport | null>(null);
  const [printing, setPrinting] = useState<IncidentReport | null>(null);

  const refresh = useCallback(async () => {
    try {
      setReports(await listIncidents());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!printing) return;
    if (typeof window.print === 'function') {
      try {
        window.print();
      } catch {
        /* printing unavailable; the on-device view remains */
      }
    }
    setPrinting(null);
  }, [printing]);

  async function handleSave(input: IncidentInput, mode: IncidentSaveMode) {
    try {
      const result = editing ? await updateIncident(editing.id, input, mode) : await createIncident(input, mode);
      if (!result.ok) return result.errors;
      setEditing(null);
      await refresh();
    } catch {
      setFailed(true);
    }
    return undefined;
  }

  async function confirmDelete(target: IncidentReport) {
    try {
      if (editing?.id === target.id) setEditing(null);
      await deleteIncident(target.id);
      await refresh();
    } catch {
      setFailed(true);
    }
  }

  return (
    <main className="space-y-4">
      <div className="space-y-4 print:hidden">
        <h1 className="text-2xl font-bold">{t('page.incident')}</h1>
        <p className="text-sm text-plum-700">{t('incident.localNote')}</p>
        <IncidentForm report={editing} onSave={handleSave} onCancel={editing ? () => setEditing(null) : undefined} />
        {failed ? (
          <ErrorState onRetry={() => void refresh()} />
        ) : reports === null ? (
          <LoadingState />
        ) : reports.length === 0 ? (
          <EmptyState title={t('incident.empty')} description={t('incident.emptyHint')} />
        ) : (
          <ul className="space-y-3">
            {reports.map((r) => (
              <li key={r.id} data-testid="incident-item" className="space-y-1 rounded-card bg-white p-4 shadow-card">
                <h2 className="font-semibold">
                  {r.title} <span className="text-sm font-normal text-plum-700">({t(`incident.${r.state}`)})</span>
                </h2>
                {r.occurredAt && <p className="text-sm">{r.occurredAt}</p>}
                {r.location && <p className="text-sm">{r.location}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button type="button" onClick={() => setEditing(r)} className="rounded-full border border-brand-700 px-3 py-1 text-brand-700">
                    {t('common.edit')}
                  </button>
                  <button type="button" onClick={() => downloadText(r)} className="rounded-full border border-brand-700 px-3 py-1 text-brand-700">
                    {t('incident.export')}
                  </button>
                  <button type="button" onClick={() => setPrinting(r)} className="rounded-full border border-brand-700 px-3 py-1 text-brand-700">
                    {t('incident.print')}
                  </button>
                  <button type="button" onClick={() => setPendingDelete(r)} className="rounded-full border border-accent-700 px-3 py-1 text-accent-700">
                    {t('common.delete')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {printing && (
        <pre data-testid="print-view" className="hidden whitespace-pre-wrap print:block">
          {generateIncidentText(printing)}
        </pre>
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('incident.deleteTitle')}
        message={pendingDelete ? `${pendingDelete.title}. ${t('incident.deleteMessage')}` : undefined}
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
