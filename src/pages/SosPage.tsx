import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader, focusRing } from '../components/ui';
import { SmsComposerPanel } from '../components/sms';
import { SosButton, SosCountdown, TestModeBanner } from '../components/sos';
import EmergencyCallBar from '../components/sos/EmergencyCallBar';
import { useAuth } from '../store/AuthContext';
import { useHealth } from '../services/healthService';
import { isSmsCapableDevice } from '../services/smsService';
import {
  OUTBOX_EVENT,
  cancelAlert,
  dispatchSos,
  openSmsFor,
  safeMessage,
  sosContacts,
  startLiveLocation,
  stopLiveLocation,
  type SosDispatch,
} from '../services/sosAlertService';
import { getOutbox } from '../services/sosOutbox';
import { isTestMode, runSosFlow, updateSosRecipients, type SosFlowHandle, type SosReady, type SosState } from '../services/sosService';
import type { TrustedContact } from '../types';

const linkBtn = `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 font-semibold ${focusRing}`;
const bigBtn = `flex min-h-[56px] w-full items-center justify-center rounded-full bg-brand-700 px-6 py-3 text-lg font-bold text-white hover:bg-brand-800 ${focusRing}`;
const safeBtn = `flex min-h-[64px] w-full items-center justify-center rounded-full bg-emerald-700 px-6 py-4 text-xl font-bold text-white hover:bg-emerald-800 ${focusRing}`;

type SafeState = 'none' | 'sent' | 'queued' | 'local';

function isIos(): boolean {
  return typeof navigator !== 'undefined' && /iPad|iPhone|iPod/i.test(navigator.userAgent);
}

export default function SosPage() {
  const { t } = useLanguage();
  const [state, setState] = useState<SosState>('idle');
  const [remaining, setRemaining] = useState(0);
  const [ready, setReady] = useState<SosReady | null>(null);
  const [dispatch, setDispatch] = useState<SosDispatch | null>(null);
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [cancelled, setCancelled] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [testMode, setTestMode] = useState(isTestMode());
  const [safe, setSafe] = useState<SafeState>('none');
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const { status: authStatus } = useAuth();
  const { report: health } = useHealth();
  const flow = useRef<SosFlowHandle | null>(null);
  const live = useRef({ sms: false, signedIn: false });
  live.current = { sms: health?.services.sms === 'configured', signedIn: authStatus === 'signedIn' };

  useEffect(() => () => flow.current?.cancel(), []);

  // A saved alert that was sent in the background (or after reconnecting) updates this screen.
  useEffect(() => {
    const onOutbox = () => {
      const id = dispatch?.record.id;
      if (!id || dispatch.delivery !== 'queued') return;
      void getOutbox(id).then((e) => {
        if (e?.done) {
          setDispatch((cur) =>
            cur ? { ...cur, delivery: 'sent', guardiansSent: e.guardiansSent ?? 0, guardiansFailed: e.guardiansFailed ?? 0, eventId: e.eventId ?? null } : cur,
          );
        }
      });
    };
    window.addEventListener(OUTBOX_EVENT, onOutbox);
    return () => window.removeEventListener(OUTBOX_EVENT, onOutbox);
  }, [dispatch]);

  function start() {
    setCancelled(false);
    setSaveFailed(false);
    setReady(null);
    setDispatch(null);
    setSafe('none');
    setCopied(null);
    setTestMode(isTestMode());
    const handle = runSosFlow({ onStateChange: setState, onTick: setRemaining });
    flow.current = handle;
    void handle.done.then(async (outcome) => {
      if (outcome.cancelled) {
        setCancelled(true);
        setState('idle');
        return;
      }
      const list = await sosContacts();
      const ids = outcome.ready.defaultRecipientIds;
      setContacts(list);
      setSelected(ids);
      setReady(outcome.ready);
      try {
        const result = await dispatchSos(outcome.ready, ids, { signedIn: live.current.signedIn, smsProviderConfigured: live.current.sms });
        setDispatch(result);
        if (!outcome.ready.isTest) {
          startLiveLocation(result.record.id, outcome.ready.location);
          // Offline, no guardians or signed out: open the SMS app straight away, the user only taps Send.
          openSmsFor(list, result.smsContactIds, outcome.ready.message);
        }
      } catch {
        setSaveFailed(true);
      }
      setState('prepared');
    });
  }

  async function imSafe() {
    if (!dispatch) return;
    stopLiveLocation();
    const res: { serverNotified: boolean; neverSent?: boolean } = await cancelAlert(dispatch.record.id).catch(() => ({ serverNotified: false }));
    setSafe(dispatch.delivery === 'local' || res.neverSent ? 'local' : res.serverNotified ? 'sent' : 'queued');
    // Phones also get the follow-up as a prefilled SMS to the contacts that were texted.
    openSmsFor(contacts, dispatch.smsContactIds, safeMessage());
  }

  async function copyMessage() {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(ready.message);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
  }

  const showResult = state === 'prepared' && ready !== null;
  const smsCapable = isSmsCapableDevice();
  const delivery = dispatch?.delivery;
  const real = delivery === 'sent' || delivery === 'queued' || delivery === 'local';
  const needsSms = real && (dispatch?.smsContactIds.length ?? 0) > 0;

  return (
    <main className="space-y-4">
      <PageHeader title={t('page.sos')} />
      <EmergencyCallBar />
      {testMode && <TestModeBanner />}
      {(state === 'idle' || state === 'confirming') && (
        <section className="flex flex-col items-center gap-5 rounded-[2rem] bg-gradient-to-b from-[#fbeceb] to-[#f6ddd8] px-4 py-10 dark:from-[#3a1d29] dark:to-[#25121b]">
          <p className="max-w-md text-center text-brand-800">{t('sos.intro')}</p>
          {cancelled && <Alert variant="info">{t('sos.cancelled')}</Alert>}
          <SosButton onConfirmed={start} />
        </section>
      )}
      {state === 'counting' && <SosCountdown remainingSeconds={remaining} onCancel={() => flow.current?.cancel()} />}
      {state === 'locating' && <LoadingState title={t('sos.locating')} />}
      {showResult && ready && (
        <section className="space-y-4">
          {ready.isTest && <Alert variant="success">{t('sos.testResult')}</Alert>}
          {delivery === 'sent' && safe === 'none' && (
            <div data-testid="sos-sent">
              <Alert variant="success">{t('sos.sent')}</Alert>
              <p className="mt-2 text-sm" data-testid="sos-guardian-count">
                {dispatch && dispatch.guardiansSent > 0 ? t('sos.guardians.count').replace('{n}', String(dispatch.guardiansSent)) : t('sos.guardians.none')}
              </p>
            </div>
          )}
          {delivery === 'queued' && safe === 'none' && (
            <div className="space-y-2" data-testid="sos-queued">
              <Alert variant="warning">{t('sos.queued')}</Alert>
              <p className="text-sm">{isIos() ? t('sos.queuedIos') : t('sos.queuedOther')}</p>
            </div>
          )}
          {delivery === 'local' && safe === 'none' && <Alert variant="info">{t('sos.guardians.signIn')}</Alert>}
          {!ready.location && !ready.isTest && <Alert variant="warning">{t('sos.locationUnavailable')}</Alert>}
          {real && safe === 'none' && ready.location && <p className="text-sm">{t('sos.live')}</p>}
          {real && safe === 'none' && (
            <button type="button" className={safeBtn} data-testid="sos-safe" onClick={() => void imSafe()}>
              {t('sos.imSafe')}
            </button>
          )}
          {safe !== 'none' && (
            <div data-testid="sos-safe-done">
              <Alert variant="success">{safe === 'sent' ? t('sos.safeDone') : safe === 'queued' ? t('sos.safeQueued') : t('sos.safeLocal')}</Alert>
            </div>
          )}
          <Card title={t('sos.messageLabel')}>
            <p className="break-words" data-testid="sos-message">{ready.message}</p>
          </Card>
          {saveFailed && <Alert variant="error">{t('sos.saveError')}</Alert>}
          {needsSms && smsCapable && safe === 'none' && (
            <div className="space-y-2">
              <Alert variant="info">{t('sos.smsHonest')}</Alert>
              <button type="button" className={bigBtn} data-testid="sos-send-sms-now" onClick={() => openSmsFor(contacts, dispatch?.smsContactIds ?? [], ready.message)}>
                {t('sos.sendSmsNow')}
              </button>
            </div>
          )}
          {needsSms && !smsCapable && safe === 'none' && (
            <div className="space-y-2">
              <Alert variant="warning">{t('sos.desktopNote')}</Alert>
              <Button onClick={() => void copyMessage()}>{t('sos.copyMessage')}</Button>
              {copied === 'ok' && <p role="status">{t('sos.copied')}</p>}
              {copied === 'failed' && <p role="alert">{t('sos.copyFailed')}</p>}
            </div>
          )}
          {contacts.length === 0 ? (
            <EmptyState
              title={t('sos.noContactsTitle')}
              description={t('sos.noContactsText')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/contacts" className={`${linkBtn} bg-brand-700 text-white hover:bg-brand-800`}>{t('sos.addContact')}</Link>
                  <Link to="/emergency-services" className={`${linkBtn} border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100`}>{t('sos.emergencyServices')}</Link>
                </div>
              }
            />
          ) : (
            <SmsComposerPanel
              idPrefix="sos"
              message={ready.message}
              contacts={contacts}
              selectedIds={selected}
              onSelectedChange={setSelected}
              testMode={ready.isTest}
              onSmsPrepared={(ids) => {
                if (dispatch) void updateSosRecipients(dispatch.record.id, ids).catch(() => setSaveFailed(true));
              }}
            />
          )}
          <Button
            variant="secondary"
            onClick={() => {
              setReady(null);
              setDispatch(null);
              setState('idle');
            }}
          >
            {t('sos.startAgain')}
          </Button>
        </section>
      )}
    </main>
  );
}
