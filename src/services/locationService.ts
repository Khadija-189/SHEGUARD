import { buildMapLink } from '../utils/mapLink';

export const LOCATION_TIMEOUT_MS = 15000;

export type LocationResult =
  | { status: 'ok'; lat: number; lng: number; accuracy: number; mapLink: string }
  | { status: 'denied' }
  | { status: 'unavailable' }
  | { status: 'timeout' };

export type LocationPermissionState = 'granted' | 'denied' | 'prompt' | 'unknown';

/** True when the browser exposes the Geolocation API. */
export function isGeolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.geolocation;
}

/**
 * Request the current position once. Never rejects.
 *
 * This must only be called from a user-initiated action (button click, etc.),
 * after the UI has explained why location is needed. It starts no tracking.
 */
export function requestLocation(timeoutMs: number = LOCATION_TIMEOUT_MS): Promise<LocationResult> {
  return new Promise<LocationResult>((resolve) => {
    if (!isGeolocationSupported()) {
      resolve({ status: 'unavailable' });
      return;
    }

    let settled = false;
    const finish = (result: LocationResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    // Own timer so the 15s limit holds even if the browser ignores the option.
    const timer = setTimeout(() => finish({ status: 'timeout' }), timeoutMs);

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          finish({
            status: 'ok',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            mapLink: buildMapLink(pos.coords.latitude, pos.coords.longitude),
          }),
        (err) => {
          if (err.code === 1) finish({ status: 'denied' });
          else if (err.code === 3) finish({ status: 'timeout' });
          else finish({ status: 'unavailable' });
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
      );
    } catch {
      finish({ status: 'unavailable' });
    }
  });
}

/** Read the permission state without prompting. Returns 'unknown' if unsupported. */
export async function getPermissionState(): Promise<LocationPermissionState> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions) return 'unknown';
    const status = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}
