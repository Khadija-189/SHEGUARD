export interface SyncQueueRecord {
  id: string;
  entityType: 'contact' | 'sos' | 'journey' | 'incident' | 'consent' | 'safePlace' | 'resource';
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  createdAt: string;
  status: 'pending' | 'synced' | 'error';
  lastError?: string;
  /** Small non-sensitive payload for records that have no local store (consent changes). */
  payload?: Record<string, unknown>;
  /** Number of transient failures (network/5xx/429) so far; drives backoff. */
  attempts?: number;
  /** ISO time before which the record is not retried automatically. */
  nextAttemptAt?: string;
}

/** Local id -> server id mapping, so later updates/deletes address the right server record. */
export interface SyncIdMapRecord {
  /** `${entityType}:${localId}` */
  key: string;
  entityType: SyncQueueRecord['entityType'];
  localId: string;
  serverId: string;
  /** Journey progress already acknowledged by the server. */
  checkInsSent?: number;
  completed?: boolean;
  updatedAt: string;
}
