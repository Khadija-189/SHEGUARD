import { apiDelete, apiGet, apiPatch, apiPost, type ApiClientResult } from './apiClient';
import { getConsents, setConsent } from './accountService';

export type MemoryCategory = 'preference' | 'routine' | 'people' | 'interest' | 'health' | 'cycle' | 'other';
export const MEMORY_CATEGORIES: readonly MemoryCategory[] = ['preference', 'routine', 'people', 'interest', 'health', 'cycle', 'other'];
export const MEMORY_TEXT_MAX = 300;

export const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: 'Preference',
  routine: 'Routine',
  people: 'People',
  interest: 'Interest',
  health: 'Health (sensitive)',
  cycle: 'Cycle (sensitive)',
  other: 'Other',
};

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  text: string;
  sensitive: boolean;
  status: 'approved' | 'proposed';
  approvedAt: string | null;
  createdAt: string;
}

export interface MemoryList {
  items: MemoryItem[];
  proposals: MemoryItem[];
}

export const listMemory = (): Promise<ApiClientResult<MemoryList>> => apiGet('/api/memory');
export const proposeMemory = (category: MemoryCategory, text: string): Promise<ApiClientResult<{ item: MemoryItem }>> =>
  apiPost('/api/memory/proposals', { category, text });
export const approveMemory = (id: string, confirmSensitive = false): Promise<ApiClientResult<{ item: MemoryItem }>> =>
  apiPost(`/api/memory/${encodeURIComponent(id)}/approve`, confirmSensitive ? { confirmSensitive: true } : {});
export const rejectMemory = (id: string): Promise<ApiClientResult<{ ok: true }>> =>
  apiPost(`/api/memory/${encodeURIComponent(id)}/reject`, {});
export const editMemory = (id: string, text: string): Promise<ApiClientResult<{ item: MemoryItem }>> =>
  apiPatch(`/api/memory/${encodeURIComponent(id)}`, { text });
export const deleteMemory = (id: string): Promise<ApiClientResult<{ ok: true }>> => apiDelete(`/api/memory/${encodeURIComponent(id)}`);
export const deleteAllMemory = (): Promise<ApiClientResult<{ ok: true; deleted: number }>> => apiDelete('/api/memory');

/** True only when the signed-in user's newest ai_memory consent is granted. */
export async function hasMemoryConsent(): Promise<boolean> {
  const res = await getConsents();
  return res.ok && res.data.consents.some((c) => c.purpose === 'ai_memory' && c.state === 'granted');
}
export async function setMemoryConsent(granted: boolean): Promise<boolean> {
  return (await setConsent('ai_memory', granted)).ok;
}

const REMEMBER_RE = /^\s*(?:please\s+)?remember\s+(?:that\s+)?(.+)$/is;
const HEALTH_RE = /\b(period|cycle|pregnan\w*|medic\w*|pill|allerg\w*|diagnos\w*|therapy|depress\w*|anxiety|doctor|pain)\b/i;

/**
 * Detects "remember that ..." and returns the text to propose, or null. This only ever feeds a PROPOSAL:
 * nothing is remembered until the user approves it in the memory panel.
 */
export function parseRememberRequest(message: string): { text: string; category: MemoryCategory } | null {
  const m = REMEMBER_RE.exec(message);
  if (!m) return null;
  const text = m[1]!.trim().replace(/[.!\s]+$/, '').slice(0, MEMORY_TEXT_MAX);
  if (text.length === 0) return null;
  return { text, category: HEALTH_RE.test(text) ? 'health' : 'other' };
}
