export type RoutingProfile = 'foot' | 'car';
export interface Coordinates {
  lat: number;
  lng: number;
}
export type RouteEstimate =
  | { status: 'ok'; distanceMeters: number; durationSeconds: number }
  | { status: 'not_configured' | 'failed' | 'no_route' };

/** Parses "lat,lng" text. Returns null when malformed or out of range. */
export function parseLatLng(text: string): Coordinates | null {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

export function formatDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Asks the backend for a route estimate. Coordinates are sent in the body and not stored. */
export async function fetchRouteEstimate(
  from: Coordinates,
  to: Coordinates,
  profile: RoutingProfile = 'foot',
  signal?: AbortSignal,
): Promise<RouteEstimate> {
  try {
    const res = await fetch('/api/routing/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, profile }),
      signal,
    });
    if (!res.ok) return { status: 'failed' };
    const b = (await res.json()) as Partial<{ status: string; distanceMeters: number; durationSeconds: number }>;
    if (b.status === 'ok' && typeof b.distanceMeters === 'number' && typeof b.durationSeconds === 'number') {
      return { status: 'ok', distanceMeters: b.distanceMeters, durationSeconds: b.durationSeconds };
    }
    if (b.status === 'not_configured' || b.status === 'no_route') return { status: b.status };
    return { status: 'failed' };
  } catch {
    return { status: 'failed' };
  }
}
