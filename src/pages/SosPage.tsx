import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { Alert, Button, Card, EmptyState, LoadingState, PageHeader, focusRing } from '../components/ui';
import { SmsComposerPanel } from '../components/sms';
import { SosButton, SosCountdown, TestModeBanner } from '../components/sos';
import { useAuth } from '../store/AuthContext';
import { useHealth } from '../services/healthService';
import { listContacts } from '../services/contactsService';
import { finalizeSos, isTestMode, runSosFlow, sendSosViaProvider, updateSosRecipients, type ProviderSendOutcome, type SosFlowHandle, type SosReady, type SosState } from '../services/sosService';
import type { TrustedContact } from '../types';

const linkBtn = `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 font-semibold ${focusRing}`;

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
  const { status: authStatus } = useAuth();
  const { report: health } = useHealth();
  const [provider, setProvider] = useState<{ sending: boolean; outcome: ProviderSendOutcome | null }>({ sending: false, outcome: null });
  const recordId = useRef<string | null>(null);
  const flow = useRef<SosFlowHandle | null>(null);

  useEffect(() => () => flow.current?.cancel(), []);

  function start() {
    setCancelled(false);
    setSaveFailed(false);
    setReady(null);
    setProvider({ sending: false, outcome: null });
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
      setContacts(list);
      setSelected(outcome.ready.defaultRecipientIds);
      setReady(outcome.ready);
      try {
        const rec = await finalizeSos(outcome.ready, outcome.ready.defaultRecipientIds);
        recordId.current = rec.id;
        setState('prepared');
      } catch {
        setSaveFailed(true);
        setState('prepared');
      }
    });
  }


  const canProviderSend =
    health?.services.notification === 'configured' && authStatus === 'signedIn' && ready !== null && !ready.isTest && contacts.length > 0;
  async function sendViaProvider() {
    if (!recordId.current) return;
    setProvider({ sending: true, outcome: null });
    const outcome = await sendSosViaProvider(recordId.current);
    setProvider({ sending: false, outcome });
  }
  const showResult = state === 'prepared' && ready !== null;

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
          <Alert variant="success">{ready.isTest ? t('sos.testResult') : t('sos.preparedStatus')}</Alert>
          {!ready.location && <Alert variant="warning">{t('sos.locationUnavailable')}</Alert>}
          <Card title={t('sos.messageLabel')}>
            <p className="break-words">{ready.message}</p>
          </Card>
          {saveFailed && <Alert variant="error">{t('sos.saveError')}</Alert>}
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
          {canProviderSend && (
            <Card title={t('sos.providerSend')}>
              <p className="mb-2 text-sm">{t('sos.providerHint')}</p>
              <Button onClick={() => void sendViaProvider()} disabled={provider.sending || saveFailed}>
                {provider.sending ? t('sos.providerSending') : t('sos.providerSend')}
              </Button>
              {provider.outcome?.ok && (
                <div className="mt-2 space-y-1" role="status">
                  {provider.outcome.sent > 0 && <Alert variant="info">{t('sos.providerSent')}</Alert>}
                  {provider.outcome.failed > 0 && (
                    <Alert variant="error">{t('sos.providerFailed').replace('{count}', String(provider.outcome.failed))}</Alert>
                  )}
                  {provider.outcome.skipped > 0 && (
                    <Alert variant="warning">{t('sos.providerSkipped').replace('{count}', String(provider.outcome.skipped))}</Alert>
                  )}
                </div>
              )}
              {provider.outcome && !provider.outcome.ok && (
                <Alert variant="error">{t('sos.providerError').replace('{code}', provider.outcome.code)}</Alert>
              )}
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
