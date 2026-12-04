import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Battery, MapPin, Phone } from 'lucide-react';
import { Alert, LoadingState, focusRing } from '../components/ui';
import BrandLogo from '../components/layout/BrandLogo';
import { NoIndexSeo } from '../seo';
import { apiGet } from '../services/apiClient';

export const ALERT_REFRESH_MS = 20_000;

interface AlertView {
  name: string;
  status: 'active' | 'safe' | 'ended';
  startedAt: string;
  updatedAt: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  mapUrl: string | null;
  battery: number | null;
  phone: string | null;
  expiresAt: string;
}

type Load = { kind: 'loading' } | { kind: 'gone' } | { kind: 'offline' } | { kind: 'ok'; alert: AlertView };

const STATUS_TEXT: Record<AlertView['status'], string> = {
  active: 'SOS is active',
  safe: 'She is safe now. The alert was cancelled.',
  ended: 'This alert has ended (no update for over an hour)',
};

function clock(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * Public, noindex live page a guardian opens from an SOS notification (/alert/<token>). The token belongs to
 * one guardian-visible event and expires after 24 hours. The location is shown as text with a Google Maps
 * link: no map tiles are loaded from other sites.
 */
export default function AlertPage() {
  const { token = '' } = useParams();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  const refresh = useCallback(async () => {
    const res = await apiGet<AlertView>(`/api/alerts/${encodeURIComponent(token)}`);
    if (res.ok) setLoad({ kind: 'ok', alert: res.data });
    else if (res.error.kind === 'not_found') setLoad({ kind: 'gone' });
    else setLoad((cur) => (cur.kind === 'ok' ? cur : { kind: 'offline' }));
  }, [token]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), ALERT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const a = load.kind === 'ok' ? load.alert : null;
  return (
    <div className="min-h-screen bg-ivory-50 text-brand-900">
      <NoIndexSeo title="SOS alert · SHEGUARD" />
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-8">
        <Link to="/" className={`flex w-fit items-center gap-2.5 rounded-full font-display text-xl font-bold text-brand-800 ${focusRing}`}>
          <BrandLogo size={40} />
          <span>SHEGUARD</span>
        </Link>
        {load.kind === 'loading' && <LoadingState />}
        {load.kind === 'gone' && (
          <div className="space-y-3 rounded-[1.5rem] border border-brand-900/5 bg-white p-6 shadow-lift" data-testid="alert-gone">
            <h1 className="text-2xl font-bold text-brand-800">This alert link is not available</h1>
            <p>The link may have expired (links last 24 hours) or is not valid. If you think someone needs help, call her, or call Police 15 or Rescue 1122.</p>
          </div>
        )}
        {load.kind === 'offline' && <Alert variant="warning">We could not reach SHEGUARD. Check your connection. This page tries again every 20 seconds.</Alert>}
        {a && (
          <div className="space-y-4 rounded-[1.5rem] border border-brand-900/5 bg-white p-6 text-brand-800 shadow-lift" data-testid="alert-view">
            <h1 className="text-2xl font-bold" data-testid="alert-name">{a.name}</h1>
            <Alert variant={a.status === 'active' ? 'error' : a.status === 'safe' ? 'success' : 'info'}>
              <span data-testid="alert-status" data-status={a.status}>{STATUS_TEXT[a.status]}</span>
            </Alert>
            <p className="text-sm" data-testid="alert-updated">Last update: {clock(a.updatedAt)} (started {clock(a.startedAt)})</p>
            {a.lat !== null && a.lng !== null ? (
              <div className="space-y-2">
                <p className="flex items-start gap-2">
                  <MapPin className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span data-testid="alert-coords">{a.lat.toFixed(5)}, {a.lng.toFixed(5)}{a.accuracy !== null ? ` (±${Math.round(a.accuracy)} m)` : ''}</span>
                </p>
                {a.mapUrl && (
                  <a href={a.mapUrl} target="_blank" rel="noopener noreferrer" className={`flex min-h-[48px] items-center justify-center rounded-full bg-brand-700 px-5 font-bold text-white hover:bg-brand-800 ${focusRing}`}>
                    Open in Google Maps
                  </a>
                )}
              </div>
            ) : (
              <p>Her location is not available. Please call her.</p>
            )}
            {a.battery !== null && (
              <p className="flex items-center gap-2 text-sm" data-testid="alert-battery">
                <Battery className="h-4 w-4" aria-hidden="true" /> Battery {a.battery}%
              </p>
            )}
            {a.phone && (
              <a href={`tel:${a.phone}`} className={`flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-brand-700 px-5 font-bold text-brand-700 hover:bg-blush-100 ${focusRing}`}>
                <Phone className="h-4 w-4" aria-hidden="true" /> Call her
              </a>
            )}
            <div className="flex gap-3">
              <a href="tel:15" className={`flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-red-800 font-bold text-white ${focusRing}`}>Police 15</a>
              <a href="tel:1122" className={`flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-red-800 font-bold text-white ${focusRing}`}>Rescue 1122</a>
            </div>
            <p className="text-xs">This page refreshes every 20 seconds. Her phone sends updates only while SHEGUARD is open on it.</p>
          </div>
        )}
      </main>
    </div>
  );
}
