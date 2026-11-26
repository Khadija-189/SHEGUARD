import { useId } from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '../../i18n';
import type { TrustedContact } from '../../types';

interface Props {
  contact: TrustedContact;
  onEdit: (c: TrustedContact) => void;
  onDelete: (c: TrustedContact) => void;
  onMakePrimary: (c: TrustedContact) => void;
  onToggleShare: (c: TrustedContact) => void;
}

export default function ContactCard({ contact, onEdit, onDelete, onMakePrimary, onToggleShare }: Props) {
  const { t } = useLanguage();
  const shareId = useId();
  const btn = 'rounded-full border border-brand-700 px-3 py-1 text-sm text-brand-700';
  return (
    <li className="rounded-card bg-white p-4 shadow-card">
      <div className="flex items-center gap-2">
        <span className="font-semibold">{contact.name}</span>
        {contact.isPrimary && (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-xs">
            <Star aria-hidden="true" className="h-3 w-3" />
            {t('contacts.primary')}
          </span>
        )}
      </div>
      <p className="text-plum-700" dir="ltr">{contact.phone}</p>
      <div className="mt-2 flex items-center gap-2">
        <input
          id={shareId}
          type="checkbox"
          checked={contact.shareSelected}
          onChange={() => onToggleShare(contact)}
        />
        <label htmlFor={shareId} className="text-sm">{t('contacts.shareWith')}</label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!contact.isPrimary && (
          <button type="button" className={btn} onClick={() => onMakePrimary(contact)} aria-label={`${t('contacts.makePrimary')}: ${contact.name}`}>
            {t('contacts.makePrimary')}
          </button>
        )}
        <button type="button" className={btn} onClick={() => onEdit(contact)} aria-label={`${t('common.edit')}: ${contact.name}`}>
          {t('common.edit')}
        </button>
        <button type="button" className={btn} onClick={() => onDelete(contact)} aria-label={`${t('common.delete')}: ${contact.name}`}>
          {t('common.delete')}
        </button>
      </div>
    </li>
  );
}
