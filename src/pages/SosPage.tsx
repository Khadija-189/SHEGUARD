import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../i18n';
import { EmptyState } from '../components/common';
import { SmsComposerPanel } from '../components/sms';
import { SosButton, SosCountdown, TestModeBanner } from '../components/sos';
import { listContacts } from '../services/contactsService';
import { finalizeSos, isTestMode, runSosFlow, updateSosRecipients, type SosFlowHandle, type SosReady, type SosState } from '../services/sosService';
import type { TrustedContact } from '../types';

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
  const recordId = useRef<string | null>(null);
  const flow = useRef<SosFlowHandle | null>(null);

  useEffect(() => () => flow.current?.cancel(), []);

  function start() {
    setCancelled(false);
    setSaveFailed(false);
    setReady(null);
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


  const showResult = state === 'prepared' && ready !== null;

  return (
    <main className="space-y-4">
      <h1 className="text-2xl font-bold">{t('page.sos')}</h1>
      {testMode && <TestModeBanner />}

      {(state === 'idle' || state === 'confirming') && (
        <section className="flex flex-col items-center gap-3">
          <p className="text-center">{t('sos.intro')}</p>
          {cancelled && <p role="status">{t('sos.cancelled')}</p>}
          <SosButton onConfirmed={start} />
        </section>
      )}

      {state === 'counting' && <SosCountdown remainingSeconds={remaining} onCancel={() => flow.current?.cancel()} />}

      {state === 'locating' && <p role="status">{t('sos.locating')}</p>}

      {showResult && ready && (
        <section className="space-y-4">
          <p role="status" className="rounded-card bg-white p-4 font-semibold shadow-card">
            {ready.isTest ? t('sos.testResult') : t('sos.preparedStatus')}
          </p>
          {!ready.location && <p>{t('sos.locationUnavailable')}</p>}
          <div className="rounded-card bg-white p-4 shadow-card">
            <h2 className="font-semibold">{t('sos.messageLabel')}</h2>
            <p className="mt-1 break-words">{ready.message}</p>
          </div>
          {saveFailed && <p role="alert">{t('sos.saveError')}</p>}
          {contacts.length === 0 ? (
            <EmptyState
              title={t('sos.noContactsTitle')}
              description={t('sos.noContactsText')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link to="/contacts" className="rounded-full bg-brand-700 px-4 py-2 text-white">{t('sos.addContact')}</Link>
                  <Link to="/emergency-services" className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">{t('sos.emergencyServices')}</Link>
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
          <button
            type="button"
            onClick={() => {
              setReady(null);
              setState('idle');
            }}
            className="rounded-full border border-brand-700 px-4 py-2 text-brand-700"
          >
            {t('sos.startAgain')}
          </button>
        </section>
      )}
    </main>
  );
}
