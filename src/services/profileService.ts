import { getItem, removeItem, setItem } from '../store/localStorage';
import { apiPatch } from './apiClient';

/**
 * The signed-in account's name and phone, cached in LocalStorage so an SOS pressed without a connection
 * still carries the account name. The cache only means "this device was signed in"; it grants nothing.
 */
const KEY = 'sheguard.profile';
export const DISPLAY_NAME_MAX = 60;

export interface CachedProfile {
  userId: string;
  displayName: string;
  phone: string;
}

export function getCachedProfile(): CachedProfile | null {
  const p = getItem<Partial<CachedProfile> | null>(KEY, null);
  return p && typeof p.userId === 'string'
    ? { userId: p.userId, displayName: typeof p.displayName === 'string' ? p.displayName : '', phone: typeof p.phone === 'string' ? p.phone : '' }
    : null;
}

export function cacheProfile(profile: CachedProfile | null): void {
  if (profile) setItem(KEY, profile);
  else removeItem(KEY);
}

/** Account display name, or '' when none is saved. */
export function accountName(): string {
  return getCachedProfile()?.displayName.trim().slice(0, DISPLAY_NAME_MAX) ?? '';
}

/** True when this device was signed in to an account the last time it could reach the server. */
export function wasSignedIn(): boolean {
  return getCachedProfile() !== null;
}

export type ProfileResult = { ok: true; displayName: string; phone: string } | { ok: false; code: string };

/** Saves the name used in SOS alerts and the optional phone number guardians may call. */
export async function saveProfile(patch: { displayName?: string; phone?: string }): Promise<ProfileResult> {
  const res = await apiPatch<{ displayName?: string | null; phone?: string | null }>('/api/users/profile', patch);
  if (!res.ok) return { ok: false, code: res.error.fields?.phone ? 'invalid_phone' : res.error.fields?.displayName ? 'invalid_name' : res.error.code };
  const displayName = res.data.displayName ?? '';
  const phone = res.data.phone ?? '';
  const cur = getCachedProfile();
  if (cur) cacheProfile({ ...cur, displayName, phone });
  return { ok: true, displayName, phone };
}
