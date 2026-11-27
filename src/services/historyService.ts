import { deleteRecord, getAllRecords } from '../store/db';
import type { SyncQueueRecord } from '../types';
import { displayStatus, listQueue, removeEntityFromQueue, type SyncDisplayStatus, type SyncEntityType } from './syncService';

/** Safety_History aggregation (Req 21). Reads only from the Local_Store and Sync_Queue. */
export type HistoryKind = 'journey' | 'checkIn' | 'sos' | 'incident';

export interface HistoryEntry {
  /** Unique within the list. */
  key: string;
  kind: HistoryKind;
  /** Local_Store record id (the journey id for check-ins). */
  entityId: string;
  entityType: SyncEntityType;
  /** ISO timestamp used for ordering. */
  timestamp: string;
  title: string;
  detail?: string;
  /** SOS only: 'test' or 'prepared'. Never "sent". */
  sosStatus?: 'test' | 'prepared';
  sync: SyncDisplayStatus;
  /** Check-ins are removed by deleting their journey. */
  deletable: boolean;
}

/** Sync label for an entity from its queue records. Never "synced" unless every record is acknowledged. */
export function syncStateFor(
  queue: SyncQueueRecord[],
  entityType: SyncEntityType,
  entityId: string,
  syncAvailable?: boolean,
): SyncDisplayStatus {
  const own = queue.filter((r) => r.entityType === entityType && r.entityId === entityId);
  if (own.length === 0) return 'local-only';
  const states = own.map((r) => displayStatus(r, syncAvailable));
  if (states.includes('error')) return 'error';
  if (states.includes('pending')) return 'pending';
  if (states.includes('local-only')) return 'local-only';
  return 'synced';
}

export async function listHistory(syncAvailable?: boolean): Promise<HistoryEntry[]> {
  const [journeys, sos, incidents, queue] = await Promise.all([
    getAllRecords('journeys'),
    getAllRecords('sosRecords'),
    getAllRecords('incidentReports'),
    listQueue(),
  ]);
  const entries: HistoryEntry[] = [];
  for (const j of journeys) {
    const sync = syncStateFor(queue, 'journey', j.id, syncAvailable);
    const route = `${j.start} → ${j.destination}`;
    entries.push({
      key: `journey:${j.id}`,
      kind: 'journey',
      entityId: j.id,
      entityType: 'journey',
      timestamp: `${j.date}T${j.departureTime || '00:00'}`,
      title: route,
      detail: j.status,
      sync,
      deletable: true,
    });
    (j.checkIns ?? []).forEach((c, i) =>
      entries.push({
        key: `checkIn:${j.id}:${i}`,
        kind: 'checkIn',
        entityId: j.id,
        entityType: 'journey',
        timestamp: c.timestamp,
        title: route,
        sync,
        deletable: false,
      }),
    );
  }
  for (const s of sos) {
    entries.push({
      key: `sos:${s.id}`,
      kind: 'sos',
      entityId: s.id,
      entityType: 'sos',
      timestamp: s.createdAt,
      title: s.status,
      sosStatus: s.status,
      sync: syncStateFor(queue, 'sos', s.id, syncAvailable),
      deletable: true,
    });
  }
  for (const r of incidents) {
    entries.push({
      key: `incident:${r.id}`,
      kind: 'incident',
      entityId: r.id,
      entityType: 'incident',
      timestamp: r.createdAt,
      title: r.title,
      detail: r.state,
      sync: syncStateFor(queue, 'incident', r.id, syncAvailable),
      deletable: true,
    });
  }
  return entries.sort((a, b) => parseTime(b.timestamp) - parseTime(a.timestamp));
}

function parseTime(iso: string): number {
  const n = Date.parse(iso);
  return Number.isNaN(n) ? 0 : n;
}

/** Remove an entry from the Local_Store and the Sync_Queue. Callers must confirm first (Req 21.3). */
export async function deleteHistoryEntry(entry: Pick<HistoryEntry, 'kind' | 'entityId' | 'entityType'>): Promise<void> {
  const store = { journey: 'journeys', checkIn: 'journeys', sos: 'sosRecords', incident: 'incidentReports' } as const;
  await deleteRecord(store[entry.kind], entry.entityId);
  await removeEntityFromQueue(entry.entityType, entry.entityId);
}
