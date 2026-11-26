import { getItem, setItem } from '../store/localStorage';
import { ensureSeeded, listServiceEntries } from './resourceAdminService';
import type { ServiceEntry } from '../types';

const CHECKLIST_KEY = 'sheguard.offlineChecklist';
const DOWNLOAD_KEY = 'sheguard.offlineDownload';

/** Ids of checklist items (text comes from i18n `offline.checklist.<id>`). */
export const CHECKLIST_ITEM_IDS = ['contacts', 'battery', 'routes', 'numbers', 'location'] as const;
export type ChecklistItemId = (typeof CHECKLIST_ITEM_IDS)[number];

export const EMERGENCY_INSTRUCTION_IDS = ['move', 'call', 'share', 'document'] as const;
export const SAFETY_TIP_IDS = ['aware', 'charged', 'trust', 'offline'] as const;

export interface OfflineDownloadInfo {
  downloadedAt: string;
  serviceCount: number;
}

/** Persisted checklist state (Local_Store / LocalStorage). */
export function getChecklist(): Record<string, boolean> {
  return getItem<Record<string, boolean>>(CHECKLIST_KEY, {});
}

export function setChecklistItem(id: string, checked: boolean): Record<string, boolean> {
  const next = { ...getChecklist(), [id]: checked };
  setItem(CHECKLIST_KEY, next);
  return next;
}

export function getDownloadInfo(): OfflineDownloadInfo | null {
  return getItem<OfflineDownloadInfo | null>(DOWNLOAD_KEY, null);
}

/**
 * "Download resources for offline use" (Req 14.3): stores the Services_Directory
 * in the Local_Store and records the download date. Safety information is
 * bundled with the app and cached by the Service_Worker.
 */
export async function downloadOfflineResources(now: Date = new Date()): Promise<OfflineDownloadInfo> {
  await ensureSeeded();
  const entries = await listServiceEntries();
  const info: OfflineDownloadInfo = { downloadedAt: now.toISOString(), serviceCount: entries.length };
  if (!setItem(DOWNLOAD_KEY, info)) throw new Error('Could not save download information');
  return info;
}

export async function listSavedResources(): Promise<ServiceEntry[]> {
  return listServiceEntries();
}
