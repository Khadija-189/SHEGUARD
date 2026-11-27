import { useState } from 'react';
import { useLanguage } from '../../i18n';
import {
  buildSmsLink,
  canShare,
  openSms,
  shareMessage,
} from '../../services/smsService';
import type { TrustedContact } from '../../types';

interface Props {
  message: string;
  contacts: TrustedContact[];
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
  /** When true nothing is opened or sent (Req 6.13). */
  testMode?: boolean;
  /** Called after the user opens the SMS app, with the recipients chosen. */
  onSmsPrepared?: (ids: string[]) => void;
  idPrefix?: string;
}

/**
 * Prepare SMS / Share actions. Both only open the OS app or share sheet. The
 * no-silent-sending notice is always visible; the no-delivery notice shows
 * after either action is used (Req 9.2-9.6).
 */
export default function SmsComposerPanel({
  message,
  contacts,
  selectedIds,
  onSelectedChange,
  testMode = false,
  onSmsPrepared,
  idPrefix = 'sms',
}: Props) {
  const { t } = useLanguage();
  const [needContact, setNeedContact] = useState(false);
  const [opened, setOpened] = useState<'sms' | 'share' | null>(null);
  const [shareUnsupported, setShareUnsupported] = useState(false);

  function toggle(id: string) {
    setNeedContact(false);
    onSelectedChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
  }

  function prepareSms() {
    if (testMode) return;
    const chosen = contacts.filter((c) => selectedIds.includes(c.id));
    if (chosen.length === 0) {
      setNeedContact(true);
      return;
    }
    setNeedContact(false);
    openSms(buildSmsLink(chosen.map((c) => c.phone), message));
    setOpened('sms');
    onSmsPrepared?.(chosen.map((c) => c.id));
  }

  async function share() {
    if (testMode) return;
    if (!canShare()) {
      setShareUnsupported(true);
      return;
    }
    setShareUnsupported(false);
    const result = await shareMessage(message);
    if (result === 'opened') setOpened('share');
  }

  const btn = 'min-h-[44px] rounded-full bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-800 disabled:opacity-60';
  return (
    <section className="space-y-3 rounded-card bg-white p-4 shadow-card">
      {contacts.length > 0 && (
        <fieldset>
          <legend className="font-semibold">{t('sms.recipients')}</legend>
          <ul className="space-y-2">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <input
                  id={`${idPrefix}-contact-${c.id}`}
                  type="checkbox"
                  checked={selectedIds.includes(c.id)}
                  onChange={() => toggle(c.id)}
                />
                <label htmlFor={`${idPrefix}-contact-${c.id}`}>
                  {c.name} <span dir="ltr">{c.phone}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={prepareSms} disabled={testMode}>
          {t('sms.prepare')}
        </button>
        <button type="button" className={btn} onClick={() => void share()} disabled={testMode}>
          {t('sms.share')}
        </button>
      </div>
      {testMode && <p role="status">{t('sms.testMode')}</p>}
      {needContact && <p role="alert">{t('sms.noContact')}</p>}
      {shareUnsupported && <p role="status">{t('sms.shareUnsupported')}</p>}
      <p className="text-sm">{t('sms.noSilent')}</p>
      {opened && (
        <p role="status" className="text-sm font-semibold">
          {opened === 'sms' ? t('sms.opened') : t('sms.shared')} {t('sms.noDelivery')}
        </p>
      )}
    </section>
  );
}
