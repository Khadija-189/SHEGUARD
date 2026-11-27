import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, ErrorState } from '../components/common';
import { Alert, Button, Card, EmptyState, FormField, LoadingState, PageHeader, controlClass, focusRing } from '../components/ui';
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

  const err = (key: 'title' | 'description') => (errors[key] ? t(`incident.error.${errors[key]}`) : undefined);
  return (
    <form onSubmit={(e: FormEvent) => e.preventDefault()} noValidate>
      <Card title={report ? t('incident.edit') : t('incident.new')} className="space-y-3">
        <FormField label={t('incident.title')} error={err('title')}>
          <input value={values.title} onChange={(e) => set('title')(e.target.value)} className={controlClass} />
        </FormField>
        <FormField label={t('incident.description')} error={err('description')}>
          <textarea rows={4} value={values.description} onChange={(e) => set('description')(e.target.value)} className={controlClass} />
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label={t('incident.occurredAt')}>
            <input type="datetime-local" value={values.occurredAt} onChange={(e) => set('occurredAt')(e.target.value)} className={controlClass} />
          </FormField>
          <FormField label={t('incident.location')}>
            <input value={values.location} onChange={(e) => set('location')(e.target.value)} className={controlClass} />
          </FormField>
        </div>
        <FormField label={t('incident.notes')}>
          <textarea rows={3} value={values.notes} onChange={(e) => set('notes')(e.target.value)} className={controlClass} />
        </FormField>
        <fieldset className="space-y-2 rounded-lg border border-brand-700/30 p-3">
          <legend className="px-1 text-sm font-semibold">{t('incident.ai.heading')}</legend>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className={`mt-1 h-5 w-5 shrink-0 accent-brand-700 ${focusRing}`} />
            <span>{t('incident.ai.consent')}</span>
          </label>
          <Button variant="secondary" onClick={() => void runAi()} disabled={aiStatus === 'working'}>
            {aiStatus === 'working' ? t('incident.ai.working') : t('incident.ai.run')}
          </Button>
          {(aiStatus === 'consent_required' || aiStatus === 'unavailable') && (
            <Alert variant="warning">{t(`incident.ai.${aiStatus}`)}</Alert>
          )}
          {suggestion !== null && (
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">{t('incident.ai.suggestion')}</h3>
              <pre data-testid="ai-suggestion" className="whitespace-pre-wrap break-words rounded-lg bg-blush-100 p-2 text-sm">{suggestion}</pre>
              <Button variant="secondary" onClick={() => setSuggestion(null)}>
                {t('incident.ai.dismiss')}
              </Button>
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void submit('draft')}>
            {t('incident.saveDraft')}
          </Button>
          <Button onClick={() => void submit('final')}>{t('incident.saveFinal')}</Button>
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
        <PageHeader title={t('page.incident')} description={t('incident.localNote')} />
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
              <li key={r.id} data-testid="incident-item">
                <Card as="div" className="space-y-1">
                <h2 className="break-words text-lg font-bold">
                  {r.title} <span className="text-sm font-normal text-brand-700">({t(`incident.${r.state}`)})</span>
                </h2>
                {r.occurredAt && <p className="break-words text-sm">{r.occurredAt}</p>}
                {r.location && <p className="break-words text-sm">{r.location}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="secondary" onClick={() => setEditing(r)}>{t('common.edit')}</Button>
                  <Button variant="secondary" onClick={() => downloadText(r)}>{t('incident.export')}</Button>
                  <Button variant="secondary" onClick={() => setPrinting(r)}>{t('incident.print')}</Button>
                  <Button variant="danger" onClick={() => setPendingDelete(r)}>{t('common.delete')}</Button>
                </div>
                </Card>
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
