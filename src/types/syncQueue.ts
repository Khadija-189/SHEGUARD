export interface SyncQueueRecord {
  id: string;
  entityType: 'contact' | 'sos' | 'journey' | 'incident' | 'safePlace' | 'resource';
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  createdAt: string;
  status: 'pending' | 'synced' | 'error';
  lastError?: string;
}
