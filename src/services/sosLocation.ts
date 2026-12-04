import { getItem, removeItem, setItem } from '../store/localStorage';
import { buildMapLink } from '../utils/mapLink';
import { isGeolocationSupported, requestLocation } from './locationService';
import type { SosLocation } from '../types';

const LAST_KEY = 'sheguard.lastLocation';
/** How long the SOS waits for a fresh GPS fix before it falls back to the last known position. */
export const FRESH_FIX_TIMEOUT_MS = 6000;
/** A remembered position older than this is not used. */
export const LAST_KNOWN_MAX_AGE_MS = 6 * 60 * 60 * 1000;

interface Remembered extends SosLocation {
  at: number;
}

/** Remembers the latest position on this device only (LocalStorage) so an SOS without signal still has one. */
export function rememberLocation(loc: SosLocation): void {
  setItem(LAST_KEY, { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, mapLink: loc.mapLink, at: Date.now() } satisfies Remembered);
}
export function forgetLocation(): void {
  removeItem(LAST_KEY);
}

export function lastKnownLocation(now = Date.now()): SosLocation | null {
  const r = getItem<Partial<Remembered> | null>(LAST_KEY, null);
  if (!r || typeof r.lat !== 'number' || typeof r.lng !== 'number' || typeof r.at !== 'number') return null;
  if (now - r.at > LAST_KNOWN_MAX_AGE_MS) return null;
  const accuracy = typeof r.accuracy === 'number' ? r.accuracy : 100;
  return { lat: r.lat, lng: r.lng, accuracy, mapLink: buildMapLink(r.lat, r.lng) };
}

/**
 * Position for an SOS: a fresh GPS fix (GPS works without internet), or the last known one when the fix
 * does not arrive in time. Null when location is unavailable or denied.
 */
export async function captureLocation(timeoutMs = FRESH_FIX_TIMEOUT_MS): Promise<SosLocation | null> {
  const fresh = await requestLocation(timeoutMs);
  if (fresh.status === 'ok') {
    const loc = { lat: fresh.lat, lng: fresh.lng, accuracy: fresh.accuracy, mapLink: fresh.mapLink };
    rememberLocation(loc);
    return loc;
  }
  if (fresh.status === 'denied') return null;
  return lastKnownLocation();
}

export const LIVE_INTERVAL_MS = 30_000;
export const LIVE_MAX_MS = 60 * 60 * 1000;

export interface LiveTrackingOptions {
  /** Sends one update; resolves false when the server says to stop (event ended or location not allowed). */
  send: (pos: { lat: number; lng: number; accuracy: number }) => Promise<boolean | void>;
  intervalMs?: number;
  maxMs?: number;
}

/**
 * Watches the position while an alert is active and reports the newest fix at most every `intervalMs`.
 * Stops by itself after `maxMs`. Browsers pause this when the page is in the background; the caller says so.
 * Returns a stop function.
 */
export function startLiveTracking(options: LiveTrackingOptions): () => void {
  if (!isGeolocationSupported()) return () => undefined;
  const intervalMs = options.intervalMs ?? LIVE_INTERVAL_MS;
  const maxMs = options.maxMs ?? LIVE_MAX_MS;
  type Pos = { lat: number; lng: number; accuracy: number };
  let latest: Pos | null = null;
  let lastSent: Pos | null = null;
  let stopped = false;
  const watchId = navigator.geolocation.watchPosition(
    (p) => {
      latest = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
      rememberLocation({ ...latest, mapLink: buildMapLink(latest.lat, latest.lng) });
    },
    () => undefined,
    { enableHighAccuracy: true, maximumAge: 5000 },
  );
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    clearTimeout(limit);
    navigator.geolocation.clearWatch(watchId);
  };
  const timer = setInterval(() => {
    if (!latest || latest === lastSent) return;
    const pos = latest;
    lastSent = pos;
    void Promise.resolve(options.send(pos)).then(
      (keepGoing) => {
        if (keepGoing === false) stop();
      },
      () => undefined,
    );
  }, intervalMs);
  const limit = setTimeout(stop, maxMs);
  return stop;
}
