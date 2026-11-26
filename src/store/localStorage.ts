import { DEFAULT_SETTINGS, type Settings } from '../types';

/** All LocalStorage keys used by the app, namespaced to avoid collisions. */
export const LS_KEYS = {
  settings: 'sheguard.settings',
} as const;

export function getItem<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** Returns false if the value could not be stored (quota, private mode). */
export function setItem<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Removes every SHEGUARD key from LocalStorage. */
export function clearAppLocalStorage(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('sheguard.')) keys.push(k);
    }
    keys.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

export function getSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...getItem<Partial<Settings>>(LS_KEYS.settings, {}) };
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  setItem(LS_KEYS.settings, next);
  return next;
}
