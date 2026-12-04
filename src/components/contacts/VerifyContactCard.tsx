import { useState } from 'react';
import { useLanguage } from '../../i18n';
import { confirmContactVerification, requestContactVerification } from '../../services/contactVerificationService';
import type { TrustedContact } from '../../types';
import { Alert, Button, Card, FormField, controlClass } from '../ui';
interface Props {
  contact: TrustedContact;
  onClose: () => void;
}
/** Prompts the user to verify a contact's number with a texted code so SHEGUARD can alert them automatically. */
export default function VerifyContactCard({ contact, onClose }: Props) {
  const { t } = useLanguage();
  const [step, setStep] = useState<'prompt' | 'code' | 'done'>('prompt');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send() {
    setBusy(true);
    setError(null);
    const r = await requestContactVerification(contact.id);
    setBusy(false);
    if (r.ok) setStep('code');
    else setError(r.code);
  }
  async function confirm() {
    setBusy(true);
    setError(null);
    const r = await confirmContactVerification(contact.id, code);
    setBusy(false);
    if (r.ok) setStep('done');
    else setError(r.code);
  }
  return (
    <Card title={`${t('contacts.verifyTitle')} – ${contact.name}`} className="space-y-3">
      {step === 'prompt' && (
        <>
          <p>{t('contacts.verifyPrompt')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void send()} disabled={busy}>{t('contacts.verifySend')}</Button>
            <Button variant="secondary" onClick={onClose}>{t('contacts.verifyLater')}</Button>
          </div>
        </>
      )}
      {step === 'code' && (
        <>
          <p>{t('contacts.verifyCodeSent')}</p>
          <FormField label={t('contacts.verifyCode')}>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              className={`${controlClass} max-w-[10rem]`}
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void confirm()} disabled={busy || code.length !== 6}>{t('contacts.verifyConfirm')}</Button>
            <Button variant="secondary" onClick={onClose}>{t('contacts.verifyLater')}</Button>
          </div>
        </>
      )}
      {step === 'done' && (
        <>
          <Alert variant="success">{t('contacts.verifyDone')}</Alert>
          <Button variant="secondary" onClick={onClose}>{t('contacts.verifyClose')}</Button>
        </>
      )}
      {error && <Alert variant="error">{t('contacts.verifyError').replace('{code}', error)}</Alert>}
    </Card>
  );
}
