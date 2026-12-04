import { useLanguage } from '../../i18n';
import { EmptyState } from '../ui';
import type { TrustedContact } from '../../types';
import ContactCard from './ContactCard';

interface Props {
  contacts: TrustedContact[];
  onEdit: (c: TrustedContact) => void;
  onDelete: (c: TrustedContact) => void;
  onMakePrimary: (c: TrustedContact) => void;
  onToggleShare: (c: TrustedContact) => void;
  /** Shown only when the SMS provider is configured and the user is signed in. */
  onVerify?: (c: TrustedContact) => void;
  /** Shown when Web Push guardian alerts are available and the user is signed in. */
  onInvite?: (c: TrustedContact) => void;
  onStopAlerts?: (c: TrustedContact) => void;
  /** Guardian status text per contact id, e.g. 'Alerts on · 1 device'. */
  guardianStatus?: Record<string, { text: string; active: boolean }>;
}

export default function ContactList({ contacts, guardianStatus, ...handlers }: Props) {
  const { t } = useLanguage();
  if (contacts.length === 0) {
    return <EmptyState title={t('contacts.empty')} description={t('contacts.emptyHint')} />;
  }
  return (
    <ul className="space-y-3">
      {contacts.map((c) => (
        <ContactCard key={c.id} contact={c} guardianStatus={guardianStatus?.[c.id]} {...handlers} />
      ))}
    </ul>
  );
}
