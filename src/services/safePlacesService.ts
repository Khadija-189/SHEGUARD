import { getDb, getRecord, deleteRecord } from '../store/db';
import type { SafePlace } from '../types';
import { enqueue } from './syncService';
import { isValidLatitude, isValidLongitude, isValidName, limitText } from '../utils/validation';
import { buildAddressSearchLink, buildMapLink } from '../utils/mapLink';

export const MAX_NAME_LENGTH = 100;
export const MAX_ADDRESS_LENGTH = 300;

export interface SafePlaceInput {
  name: string;
  address: string;
  /** Omit or leave undefined/null when not supplied. NaN counts as supplied-but-invalid. */
  lat?: number | null;
  lng?: number | null;
}

export type SafePlaceField = 'name' | 'lat' | 'lng';
export type SafePlaceFieldErrors = Partial<
  Record<SafePlaceField, 'name_required' | 'lat_invalid' | 'lng_invalid'>
>;
export type SafePlaceResult =
  | { ok: true; place: SafePlace }
  | { ok: false; errors: SafePlaceFieldErrors };

const supplied = (v: number | null | undefined): v is number => v !== undefined && v !== null;

/** Accept iff name is non-empty and any supplied lat/lng is in range (Req 18.2). */
export function validateSafePlace(input: SafePlaceInput): SafePlaceFieldErrors {
  const errors: SafePlaceFieldErrors = {};
  if (!isValidName(input.name)) errors.name = 'name_required';
  if (supplied(input.lat) && !isValidLatitude(input.lat)) errors.lat = 'lat_invalid';
  if (supplied(input.lng) && !isValidLongitude(input.lng)) errors.lng = 'lng_invalid';
  return errors;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `sp_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function build(id: string, input: SafePlaceInput): SafePlace {
  const place: SafePlace = {
    id,
    name: limitText(input.name.trim(), MAX_NAME_LENGTH),
    address: limitText(input.address.trim(), MAX_ADDRESS_LENGTH),
  };
  if (supplied(input.lat)) place.lat = input.lat;
  if (supplied(input.lng)) place.lng = input.lng;
  return place;
}

/** Create a Safe_Place after validation (Req 18.1, 18.2). */
export async function createSafePlace(input: SafePlaceInput): Promise<SafePlaceResult> {
  const errors = validateSafePlace(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const place = build(newId(), input);
  const db = await getDb();
  await db.put('safePlaces', place);
  await enqueue('safePlace', place.id, 'create');
  return { ok: true, place };
}

/** Update an existing Safe_Place (Req 18.3). */
export async function updateSafePlace(id: string, input: SafePlaceInput): Promise<SafePlaceResult> {
  const errors = validateSafePlace(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const existing = await getRecord('safePlaces', id);
  if (!existing) throw new Error('Safe place not found');
  const place = build(id, input);
  const db = await getDb();
  await db.put('safePlaces', place);
  await enqueue('safePlace', id, 'update');
  return { ok: true, place };
}

/** Remove a Safe_Place (Req 18.3). Confirmation is the UI's responsibility. */
export async function deleteSafePlace(id: string): Promise<void> {
  await deleteRecord('safePlaces', id);
  await enqueue('safePlace', id, 'delete');
}

/** All saved places, sorted by name. */
export async function listSafePlaces(): Promise<SafePlace[]> {
  const db = await getDb();
  const all = (await db.getAll('safePlaces')) as SafePlace[];
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

/** Map_Link with coordinates, else an address-based search link (Req 18.4). */
export function getSafePlaceLink(place: SafePlace): string {
  if (typeof place.lat === 'number' && typeof place.lng === 'number') {
    return buildMapLink(place.lat, place.lng);
  }
  return buildAddressSearchLink(place.address.trim() || place.name);
}
