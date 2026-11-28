import { apiDelete, apiGet, apiPatch, apiPost, type ApiClientResult } from './apiClient';
import { trackEvent } from './analyticsService';
import { getConsents, setConsent } from './accountService';
import type { ConsentPurpose } from './accountService';
import type { ConsultSuggestion, CycleEstimate, CycleFlow, CycleSymptom } from '../shared/cycle';

export type { ConsultSuggestion, CycleEstimate, CycleFlow, CycleSymptom };

/** A cycle record as returned by /api/cycle. Symptoms and notes are decrypted by the server for the owner only. */
export interface CycleRecord {
  id: string;
  periodStart: string;
  periodEnd: string | null;
  symptoms: string[];
  flow: string | null;
  notes: string | null;
}

export interface CycleRecordInput {
  periodStart: string;
  periodEnd?: string | null;
  symptoms?: CycleSymptom[];
  flow?: CycleFlow | null;
  notes?: string | null;
}

export const CYCLE_SHARING_PURPOSE: ConsentPurpose = 'cycle_sharing_with_ai';

export const listCycle = (): Promise<ApiClientResult<{ records: CycleRecord[]; suggestion: ConsultSuggestion }>> =>
  apiGet('/api/cycle');

export async function createCycle(
  input: CycleRecordInput,
): Promise<ApiClientResult<{ record: CycleRecord; suggestion: ConsultSuggestion }>> {
  const res = await apiPost<{ record: CycleRecord; suggestion: ConsultSuggestion }>('/api/cycle', input);
  if (res.ok) trackEvent('cycle_record_added');
  return res;
}
export const updateCycle = (
  id: string,
  input: Partial<CycleRecordInput>,
): Promise<ApiClientResult<{ record: CycleRecord; suggestion: ConsultSuggestion }>> =>
  apiPatch(`/api/cycle/${encodeURIComponent(id)}`, input);

export const deleteCycle = (id: string): Promise<ApiClientResult<void>> => apiDelete(`/api/cycle/${encodeURIComponent(id)}`);

export const deleteAllCycle = (): Promise<ApiClientResult<{ ok: true; deleted: number }>> => apiDelete('/api/cycle');

export const getCycleEstimate = (): Promise<ApiClientResult<{ estimate: CycleEstimate; suggestion: ConsultSuggestion }>> =>
  apiGet('/api/cycle/estimate');

/** Whether the user has granted sharing a minimal cycle summary with Girl AI. Off unless the newest consent says granted. */
export async function isSharingWithGirlAi(): Promise<boolean> {
  const res = await getConsents();
  return res.ok && res.data.consents.some((c) => c.purpose === CYCLE_SHARING_PURPOSE && c.state === 'granted');
}

export async function setSharingWithGirlAi(granted: boolean): Promise<boolean> {
  const res = await setConsent(CYCLE_SHARING_PURPOSE, granted);
  return res.ok;
}

/** Plain-language names for the documented symptom list. */
export const SYMPTOM_LABELS: Record<CycleSymptom, string> = {
  cramps: 'Cramps',
  headache: 'Headache',
  fatigue: 'Fatigue',
  mood_changes: 'Mood changes',
  bloating: 'Bloating',
  nausea: 'Nausea',
  back_pain: 'Back pain',
  breast_tenderness: 'Breast tenderness',
  spotting: 'Spotting',
  severe_pain: 'Severe pain',
  very_heavy_bleeding: 'Very heavy bleeding',
  passing_large_clots: 'Passing large clots',
  fainting: 'Fainting',
  fever: 'Fever',
  bleeding_between_periods: 'Bleeding between periods',
};

export const FLOW_LABELS: Record<CycleFlow, string> = {
  spotting: 'Spotting',
  light: 'Light',
  medium: 'Medium',
  heavy: 'Heavy',
  very_heavy: 'Very heavy',
};
