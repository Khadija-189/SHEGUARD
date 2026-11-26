import type {
  IncidentReport,
  Journey,
  PinRecord,
  SafePlace,
  ServiceEntry,
  SosRecord,
  SyncQueueRecord,
  TrustedContact,
} from '../types';

export const DB_NAME = 'sheguard';
export const DB_VERSION = 1;

/** Object store names mapped to their record types. */
export interface StoreRecords {
  contacts: TrustedContact;
  sosRecords: SosRecord;
  serviceEntries: ServiceEntry;
  journeys: Journey;
  safePlaces: SafePlace;
  incidentReports: IncidentReport;
  pins: PinRecord;
  syncQueue: SyncQueueRecord;
}

export type StoreName = keyof StoreRecords;

export const STORE_NAMES: readonly StoreName[] = [
  'contacts',
  'sosRecords',
  'serviceEntries',
  'journeys',
  'safePlaces',
  'incidentReports',
  'pins',
  'syncQueue',
];

/** Key path per store. Pins are keyed by `kind` ('normal' | 'duress'). */
export const KEY_PATHS: Record<StoreName, string> = {
  contacts: 'id',
  sosRecords: 'id',
  serviceEntries: 'id',
  journeys: 'id',
  safePlaces: 'id',
  incidentReports: 'id',
  pins: 'kind',
  syncQueue: 'id',
};

/** Secondary indexes: store -> [indexName, keyPath]. */
export const INDEXES: Partial<Record<StoreName, ReadonlyArray<readonly [string, string]>>> = {
  contacts: [['isPrimary', 'isPrimary']],
  syncQueue: [['status', 'status']],
};
