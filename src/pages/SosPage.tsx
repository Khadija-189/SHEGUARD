import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader, focusRing } from '../components/ui';
import { SmsComposerPanel } from '../components/sms';
import { SosButton, SosCountdown, TestModeBanner } from '../components/sos';
import { useAuth } from '../store/AuthContext';
import { useHealth } from '../services/healthService';
import { listContacts } from '../services/contactsService';
import { buildSmsLink, isSmsCapableDevice, openSms } from '../services/smsService';
import {
  completeSos,
  fetchDeliveredContacts,
  isTestMode,
  planSosDelivery,
  runSosFlow,
  sendSosViaProvider,
  updateSosRecipients,
  type ContactSendResult,
  type ContactSendStatus,
  type GuardianSendResult,
  type SosDeliveryPlan,
  type SosFlowHandle,
  type SosReady,
  type SosState,
} from '../services/sosService';
import type { TrustedContact } from '../types';
const linkBtn = `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 font-semibold ${focusRing}`;
const bigBtn = `flex min-h-[56px] w-full items-center justify-center rounded-full bg-brand-700 px-6 py-3 text-lg font-bold text-white hover:bg-brand-800 ${focusRing}`;
const DELIVERY_POLL_MS = 5000;
const DELIVERY_POLL_MAX = 8;
type AutoState =
  | { phase: 'off' }
  | { phase: 'sending' }
  | { phase: 'done'; results: ContactSendResult[] }
  | { phase: 'error'; code: string };
export default function SosPage() {
  const { t } = useLanguage();
  const [state, setState] = useState<SosState>('idle');
  const [remaining, setRemaining] = useState(0);
  const [ready, setReady] = useState<SosReady | null>(null);
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [cancelled, setCancelled] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [testMode, setTestMode] = useState(isTestMode());
  const [plan, setPlan] = useState<SosDeliveryPlan>('none');
  const [auto, setAuto] = useState<AutoState>({ phase: 'off' });
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const [guardianResults, setGuardianResults] = useState<GuardianSendResult[]>([]);
  const { status: authStatus } = useAuth();
  const { report: health } = useHealth();
  const recordId = useRef<string | null>(null);
  const flow = useRef<SosFlowHandle | null>(null);
  const live = useRef({ configured: false, sms: false, signedIn: false });
  // `configured`: any automatic channel (SMS or Web Push guardian alerts); `sms`: the SMS provider only.
  live.current = {
    configured: health?.services.notification === 'configured',
    sms: health?.services.sms === 'configured',
    signedIn: authStatus === 'signedIn',
  };
  useEffect(() => () => flow.current?.cancel(), []);
  const awaitingDelivery = auto.phase === 'done' && auto.results.some((r) => r.status === 'sent_to_provider');
  // Provider-confirmed deliveries arrive later via webhook; poll a few times and show only what the server confirms.
  useEffect(() => {
    if (!awaitingDelivery || !recordId.current) return;
    const id = recordId.current;
    let stopped = false;
    let n = 0;
    const timer = setInterval(() => {
      n += 1;
      if (n > DELIVERY_POLL_MAX) {
        clearInterval(timer);
        return;
      }
      void fetchDeliveredContacts(id).then((delivered) => {
        if (stopped || delivered.length === 0) return;
        setAuto((cur) =>
          cur.phase === 'done'
            ? { phase: 'done', results: cur.results.map((r) => (delivered.includes(r.contactId) && r.status === 'sent_to_provider' ? { ...r, status: 'delivered' } : r)) }
            : cur,
        );
      });
    }, DELIVERY_POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [awaitingDelivery]);
  function openPhoneSms(list: TrustedContact[], ids: string[], message: string) {
    const chosen = list.filter((c) => ids.includes(c.id));
    if (chosen.length === 0) return;
    openSms(buildSmsLink(chosen.map((c) => c.phone), message));
    if (recordId.current) void updateSosRecipients(recordId.current, chosen.map((c) => c.id)).catch(() => undefined);
  }
  function start() {
    setCancelled(false);
    setSaveFailed(false);
    setReady(null);
    setAuto({ phase: 'off' });
    setGuardianResults([]);
    setCopied(null);
    setPlan('none');
    recordId.current = null;
    setTestMode(isTestMode());
    const handle = runSosFlow({ onStateChange: setState, onTick: setRemaining });
    flow.current = handle;
    void handle.done.then(async (outcome) => {
      if (outcome.cancelled) {
        setCancelled(true);
        setState('idle');
        return;
      }
      const list = await listContacts().catch(() => []);
      const ids = outcome.ready.defaultRecipientIds;
      const thisPlan = planSosDelivery({
        isTest: outcome.ready.isTest,
        providerConfigured: live.current.sms,
        signedIn: live.current.signedIn,
        recipientCount: ids.length,
        smsCapable: isSmsCapableDevice(),
      });
      setContacts(list);
      setSelected(ids);
      setReady(outcome.ready);
      setPlan(thisPlan);
      try {
        const done = await completeSos(outcome.ready, ids, {
          providerConfigured: live.current.configured,
          signedIn: live.current.signedIn,
          guardianAlerts: true,
          notify: async (id) => {
            recordId.current = id;
            setAuto({ phase: 'sending' });
            setState('prepared');
            const r = await sendSosViaProvider(id);
            setAuto(r.ok ? { phase: 'done', results: r.contacts } : { phase: 'error', code: r.code });
            setGuardianResults(r.ok ? (r.guardians ?? []) : []);
            if (!r.ok && thisPlan === 'provider' && isSmsCapableDevice()) openPhoneSms(list, ids, outcome.ready.message);
            return r;
          },
        });
        recordId.current = done.record.id;
        if (thisPlan === 'phone_sms') openPhoneSms(list, ids, outcome.ready.message);
      } catch {
        setSaveFailed(true);
        if (thisPlan === 'phone_sms') openPhoneSms(list, ids, outcome.ready.message);
      }
      setState('prepared');
    });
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
  const nameOf = (id: string) => contacts.find((c) => c.id === id)?.name ?? id;
  const statusLabel = (s: ContactSendStatus) => t(`sos.result.${s}`);
  const providerFlow = plan === 'provider';
  const guardianFlow = showResult && ready && !ready.isTest && live.current.configured && live.current.signedIn;
  const guardianSignInNote = showResult && ready && !ready.isTest && live.current.configured && !live.current.signedIn;
  const showBackup = showResult && ready && !ready.isTest;
  return (
    <main className="space-y-4">
      <PageHeader title={t('page.sos')} />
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
          <Alert variant="success">{ready.isTest ? t('sos.testResult') : providerFlow ? t('sos.autoHeading') : t('sos.preparedStatus')}</Alert>
          {!ready.location && <Alert variant="warning">{t('sos.locationUnavailable')}</Alert>}
          <Card title={t('sos.messageLabel')}>
            <p className="break-words" data-testid="sos-message">{ready.message}</p>
          </Card>
          {saveFailed && <Alert variant="error">{t('sos.saveError')}</Alert>}
          {providerFlow && (
            <Card title={t('sos.autoHeading')}>
              {auto.phase === 'sending' && <p role="status">{t('sos.autoSending')}</p>}
              {auto.phase === 'error' && <Alert variant="error">{t('sos.autoFailed').replace('{code}', auto.code)}</Alert>}
              {(auto.phase === 'sending' || auto.phase === 'done') && (
                <ul className="mt-2 space-y-1" data-testid="sos-auto-results">
                  {selected.map((id) => {
                    const r = auto.phase === 'done' ? auto.results.find((x) => x.contactId === id) : undefined;
                    return (
                      <li key={id} className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold">{nameOf(id)}</span>
                        <span>{r ? statusLabel(r.status) : auto.phase === 'sending' ? t('sos.result.pending') : t('sos.result.skipped_other')}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {auto.phase === 'done' && auto.results.some((r) => r.status.startsWith('skipped')) && (
                <p className="mt-2 text-sm">{t('sos.verifyHint')}</p>
              )}
            </Card>
          )}
          {guardianFlow && (
            <Card title={t('sos.guardians.heading')}>
              {auto.phase === 'sending' && <p role="status">{t('sos.autoSending')}</p>}
              {auto.phase === 'error' && <Alert variant="error">{t('sos.autoFailed').replace('{code}', auto.code)}</Alert>}
              {auto.phase === 'done' && guardianResults.length === 0 && <p data-testid="sos-guardian-none">{t('sos.guardians.none')}</p>}
              {guardianResults.length > 0 && (
                <ul className="mt-2 space-y-1" data-testid="sos-guardian-results">
                  {guardianResults.map((g, i) => (
                    <li key={`${g.label}-${i}`}>
                      {t(g.status === 'sent_to_provider' ? 'sos.guardians.sent' : 'sos.guardians.failed').replace('{name}', g.label)}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {guardianSignInNote && <Alert variant="info">{t('sos.guardians.signIn')}</Alert>}
          {plan === 'phone_sms' && (
            <div className="space-y-2">
              <Alert variant="info">{t('sos.fallbackNote')}</Alert>
              <button type="button" className={bigBtn} data-testid="sos-send-sms-now" onClick={() => openPhoneSms(contacts, selected, ready.message)}>
                {t('sos.sendSmsNow')}
              </button>
            </div>
          )}
          {plan === 'desktop' && (
            <div className="space-y-2">
              <Alert variant="warning">{t('sos.desktopNote')}</Alert>
              <Alert variant="info">{t('sos.fallbackNote')}</Alert>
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
                if (recordId.current) void updateSosRecipients(recordId.current, ids).catch(() => setSaveFailed(true));
              }}
            />
          )}
          {showBackup && (
            <Card title={t('sos.backupHeading')}>
              <div className="flex flex-wrap gap-2">
                <a href="tel:15" className={`${linkBtn} border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100`}>{t('sos.callPolice')}</a>
                <a href="tel:1122" className={`${linkBtn} border border-brand-700 bg-ivory-50 text-brand-700 hover:bg-blush-100`}>{t('sos.callRescue')}</a>
              </div>
              {!providerFlow && <p className="mt-2 text-sm">{t('sos.neverSent')}</p>}
            </Card>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              setReady(null);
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
