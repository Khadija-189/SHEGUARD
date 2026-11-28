/**
 * Routing provider: distance and duration estimates from an OSRM-compatible server.
 * Env: ROUTING_BASE_URL (e.g. a self-hosted OSRM). Coordinates are never logged or stored.
 * The result is a route estimate only; it says nothing about safety.
 */
export interface LatLng {
  lat: number;
  lng: number;
}
export type RoutingProfile = 'foot' | 'car';
export interface RouteRequest {
  from: LatLng;
  to: LatLng;
  profile: RoutingProfile;
}
export type RouteResult =
  | { status: 'ok'; distanceMeters: number; durationSeconds: number; geometry?: unknown }
  | { status: 'not_configured' | 'failed' | 'no_route' };
export interface RoutingProvider {
  readonly configured: boolean;
  route(req: RouteRequest): Promise<RouteResult>;
}

export class NullRoutingProvider implements RoutingProvider {
  readonly configured = false;
  async route(_req: RouteRequest): Promise<RouteResult> {
    return { status: 'not_configured' };
  }
}

export interface OsrmOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class OsrmProvider implements RoutingProvider {
  readonly configured = true;
  private readonly opts: OsrmOptions;
  constructor(opts: OsrmOptions) {
    this.opts = opts;
  }
  async route(req: RouteRequest): Promise<RouteResult> {
    const { fetchImpl = fetch, timeoutMs = 10_000 } = this.opts;
    const base = this.opts.baseUrl.replace(/\/+$/, '');
    const profile = req.profile === 'car' ? 'driving' : 'foot';
    const coords = `${req.from.lng},${req.from.lat};${req.to.lng},${req.to.lat}`;
    const url = `${base}/route/v1/${profile}/${coords}?overview=false`;
    try {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      const data = (await res.json().catch(() => null)) as {
        code?: string;
        routes?: { distance?: unknown; duration?: unknown; geometry?: unknown }[];
      } | null;
      if (data?.code === 'NoRoute') return { status: 'no_route' };
      if (!res.ok || data?.code !== 'Ok') return { status: 'failed' };
      const r = data.routes?.[0];
      if (!r) return { status: 'no_route' };
      if (typeof r.distance !== 'number' || typeof r.duration !== 'number') return { status: 'failed' };
      return {
        status: 'ok',
        distanceMeters: r.distance,
        durationSeconds: r.duration,
        ...(r.geometry !== undefined ? { geometry: r.geometry } : {}),
      };
    } catch {
      return { status: 'failed' };
    }
  }
}

export function createRoutingProvider(env: NodeJS.ProcessEnv = process.env): RoutingProvider {
  const baseUrl = env.ROUTING_BASE_URL?.trim();
  if (!baseUrl) return new NullRoutingProvider();
  return new OsrmProvider({ baseUrl });
}
