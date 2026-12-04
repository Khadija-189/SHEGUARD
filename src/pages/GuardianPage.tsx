import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BellRing, MapPin, ShieldCheck } from 'lucide-react';
import { Alert, Button, HeroOrbs, LoadingState, focusRing } from '../components/ui';
import BrandLogo from '../components/layout/BrandLogo';
import { NoIndexSeo } from '../seo';
import {
  detectPushSupport,
  disableGuardianAlerts,
  enableGuardianAlerts,
  fetchInvite,
  showTestAlert,
  storedUnsubscribe,
  type EnableResult,
  type InviteInfo,
  type PushSupport,
} from '../services/guardianService';

const REASONS: Record<string, string> = {
  unknown: 'This invite link is not valid. Ask her to send a new one.',
  expired: 'This invite link has expired. Ask her to send a new one.',
  used: 'This invite link was already used. Ask her to send a new one if you need to set it up on another phone.',
  revoked: 'This invite was cancelled. Ask her to send a new one.',
  network: 'We could not reach SHEGUARD. Check your connection and try again.',
};

const ERRORS: Record<Exclude<EnableResult, { ok: true }>['code'], string> = {
  denied: 'Notifications are blocked for this site. Allow them in your browser settings, then try again.',
  unsupported: 'This browser cannot receive alerts.',
  not_configured: 'Alerts are not switched on for SHEGUARD yet. Please try again later.',
  invite_invalid: 'This invite could not be used. Ask her to send a new one.',
  subscribe_failed: 'Your browser could not turn on alerts. Private or incognito windows cannot receive alerts: open this link in a normal Chrome, Edge or Firefox window.',
  network: 'We could not reach SHEGUARD. Check your connection and try again.',
};

/** Public, noindex page a trusted person opens from an invite link to receive SOS alerts. No account needed. */
export default function GuardianPage() {
  const { token = '' } = useParams();
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [support, setSupport] = useState<PushSupport>(() => detectPushSupport());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(() => storedUnsubscribe(token) !== null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    let live = true;
    void fetchInvite(token).then((i) => live && setInvite(i));
    return () => {
      live = false;
    };
  }, [token]);

  const owner = invite?.valid && invite.ownerName ? invite.ownerName : 'Your friend';

  async function turnOn() {
    setBusy(true);
    setError(null);
    const r = await enableGuardianAlerts(token, '');
    setBusy(false);
    setSupport(detectPushSupport());
    if (r.ok) setEnabled(true);
    else setError(ERRORS[r.code]);
  }
  async function turnOff() {
    setBusy(true);
    const ok = await disableGuardianAlerts(token);
    setBusy(false);
    if (ok) {
      setEnabled(false);
      setStopped(true);
    } else setError('We could not stop alerts. You can also block notifications for this site in your browser settings.');
  }
  async function sendTest() {
    setTestMsg((await showTestAlert()) ? 'A test alert was shown on this phone. Nothing was sent to anyone.' : 'We could not show a test alert. Check that notifications are allowed.');
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-ivory-50 text-brand-900">
      <NoIndexSeo title="SOS alerts · SHEGUARD" />
      <HeroOrbs className="pointer-events-none absolute -right-24 -top-24 h-[28rem] w-[28rem] opacity-60" />
      <main className="relative mx-auto flex max-w-md flex-col gap-4 px-4 py-10">
        <Link to="/" className={`flex w-fit items-center gap-2.5 rounded-full font-display text-xl font-bold text-brand-800 ${focusRing}`}>
          <BrandLogo size={44} />
          <span>SHEGUARD</span>
        </Link>
        {invite === null ? (
          <LoadingState />
        ) : (
          <div className="space-y-4 rounded-[1.5rem] border border-brand-900/5 bg-white p-6 text-brand-800 shadow-lift sm:p-8">
            {!invite.valid && !enabled ? (
              <>
                <h1 className="text-2xl font-bold text-brand-800">This invite can't be used</h1>
                <Alert variant="warning">{REASONS[invite.reason] ?? REASONS.unknown}</Alert>
              </>
            ) : (
              <>
                <h1 className="text-3xl font-bold text-brand-800">{owner} trusts you to help her stay safe</h1>
                <p className="text-brand-700">
                  If {owner} ever presses SOS in SHEGUARD, this phone will get an alert with her location. Nothing else is shared, and you do
                  not need an account.
                </p>
                <ul className="space-y-2 text-sm text-brand-700">
                  <li className="flex items-start gap-2">
                    <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> An alert only when she presses SOS. No tracking otherwise.
                  </li>
                  <li className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Tap the alert to see her live location while the alert is active.
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> You can stop alerts here at any time.
                  </li>
                </ul>

                {enabled ? (
                  <div className="space-y-3">
                    <Alert variant="success">SOS alerts are on for this phone. You will be notified if {owner} presses SOS.</Alert>
                    <Button variant="secondary" onClick={() => void sendTest()}>Send a test alert</Button>
                    {testMsg && <p role="status" className="text-sm">{testMsg}</p>}
                    <Button variant="ghost" loading={busy} onClick={() => void turnOff()}>Stop alerts on this phone</Button>
                  </div>
                ) : stopped ? (
                  <Alert variant="info">Alerts are off. This invite link cannot be used again; ask her for a new one to turn them back on.</Alert>
                ) : support === 'ios_install' ? (
                  <Alert variant="info">
                    On iPhone, alerts work after you add SHEGUARD to your Home Screen: tap Share, then Add to Home Screen, then open SHEGUARD from
                    your Home Screen and open this link again. Needs iOS 16.4 or newer.
                  </Alert>
                ) : support === 'unsupported' ? (
                  <Alert variant="warning">This browser cannot receive alerts. Open this link in Chrome, Edge or Firefox on your phone or computer.</Alert>
                ) : (
                  <div className="space-y-3">
                    {support === 'denied' && (
                      <Alert variant="warning">Notifications are blocked for this site. Allow them in your browser settings, then try again.</Alert>
                    )}
                    <Button className="w-full" loading={busy} onClick={() => void turnOn()}>Turn on SOS alerts</Button>
                    <Button variant="secondary" className="w-full" onClick={() => void sendTest()}>Send a test alert</Button>
                    {testMsg && <p role="status" className="text-sm">{testMsg}</p>}
                  </div>
                )}
                {error && <Alert variant="error">{error}</Alert>}
              </>
            )}
          </div>
        )}
        <p className="text-center text-xs text-brand-700">SHEGUARD does not replace emergency services. In danger, call 15 or 1122.</p>
      </main>
    </div>
  );
}
