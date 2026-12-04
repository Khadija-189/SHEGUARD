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
}

export default function ContactList({ contacts, ...handlers }: Props) {
  const { t } = useLanguage();
  if (contacts.length === 0) {
    return <EmptyState title={t('contacts.empty')} description={t('contacts.emptyHint')} />;
  }
  return (
    <ul className="space-y-3">
      {contacts.map((c) => (
        <ContactCard key={c.id} contact={c} {...handlers} />
      ))}
    </ul>
  );
}
