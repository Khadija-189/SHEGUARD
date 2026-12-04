import { useEffect, useState } from 'react';

export type ServiceState = 'configured' | 'not_configured' | 'unreachable';
export type ServiceName =
  | 'database'
  | 'llm'
  | 'vision'
  | 'notification'
  | 'push'
  | 'sms'
  | 'email'
  | 'storage'
  | 'routing';

export interface HealthReport {
  configured: boolean;
  services: Record<ServiceName, ServiceState>;
  /** Check_In_Job scheduler secret (CRON_SECRET) is set. */
  scheduler: ServiceState;
  version: string;
  time: string;
}

const SERVICE_NAMES: ServiceName[] = [
  'database', 'llm', 'vision', 'notification', 'push', 'sms', 'email', 'storage', 'routing',
];

/** Returns null when the API is unreachable or the response is malformed. */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthReport | null> {
  try {
    const res = await fetch('/api/health', { signal });
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<HealthReport>;
    const services = {} as Record<ServiceName, ServiceState>;
    for (const name of SERVICE_NAMES) {
      const v = body.services?.[name];
      services[name] = v === 'configured' || v === 'unreachable' ? v : 'not_configured';
    }
    return {
      configured: body.configured === true,
      services,
      scheduler: body.scheduler === 'configured' ? 'configured' : 'not_configured',
      version: typeof body.version === 'string' ? body.version : '',
      time: typeof body.time === 'string' ? body.time : '',
    };
  } catch {
    return null;
  }
}

/** Hook for status badges; `report` is null while loading or when the API is unreachable. */
export function useHealth(): { report: HealthReport | null; loading: boolean } {
  const [state, setState] = useState<{ report: HealthReport | null; loading: boolean }>({
    report: null,
    loading: true,
  });
  useEffect(() => {
    const ctrl = new AbortController();
    void fetchHealth(ctrl.signal).then((report) => {
      if (!ctrl.signal.aborted) setState({ report, loading: false });
    });
    return () => ctrl.abort();
  }, []);
  return state;
}
