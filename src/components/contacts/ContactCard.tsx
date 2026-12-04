import { useId } from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '../../i18n';
import type { TrustedContact } from '../../types';
import { Badge, Button, Card, focusRing } from '../ui';

interface Props {
  contact: TrustedContact;
  onEdit: (c: TrustedContact) => void;
  onDelete: (c: TrustedContact) => void;
  onMakePrimary: (c: TrustedContact) => void;
  onToggleShare: (c: TrustedContact) => void;
  onVerify?: (c: TrustedContact) => void;
  onInvite?: (c: TrustedContact) => void;
  onStopAlerts?: (c: TrustedContact) => void;
  guardianStatus?: { text: string; active: boolean };
}

export default function ContactCard({ contact, onEdit, onDelete, onMakePrimary, onToggleShare, onVerify, onInvite, onStopAlerts, guardianStatus }: Props) {
  const { t } = useLanguage();
  const shareId = useId();
  return (
    <li>
      <Card as="div">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-words font-semibold">{contact.name}</span>
        {contact.isPrimary && (
          <Badge>
            <Star aria-hidden="true" className="me-1 h-3 w-3" />
            {t('contacts.primary')}
          </Badge>
        )}
      </div>
      <p className="text-brand-700" dir="ltr">{contact.phone}</p>
      <div className="mt-2 flex items-center gap-2">
        <input
          id={shareId}
          type="checkbox"
          className={`h-5 w-5 accent-brand-700 ${focusRing}`}
          checked={contact.shareSelected}
          onChange={() => onToggleShare(contact)}
        />
        <label htmlFor={shareId} className="text-sm">{t('contacts.shareWith')}</label>
      </div>
      {guardianStatus && (
        <p className="mt-2 text-sm font-semibold text-brand-700" data-testid="guardian-status">{guardianStatus.text}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {onInvite && (
          <Button variant="secondary" onClick={() => onInvite(contact)} aria-label={`${t('contacts.inviteButton')}: ${contact.name}`}>
            {t('contacts.inviteButton')}
          </Button>
        )}
        {onStopAlerts && guardianStatus?.active && (
          <Button variant="ghost" onClick={() => onStopAlerts(contact)} aria-label={`${t('contacts.stopAlerts')}: ${contact.name}`}>
            {t('contacts.stopAlerts')}
          </Button>
        )}
        {onVerify && (
          <Button variant="secondary" onClick={() => onVerify(contact)} aria-label={`${t('contacts.verifyButton')}: ${contact.name}`}>
            {t('contacts.verifyButton')}
          </Button>
        )}
        {!contact.isPrimary && (
          <Button variant="secondary" onClick={() => onMakePrimary(contact)} aria-label={`${t('contacts.makePrimary')}: ${contact.name}`}>
            {t('contacts.makePrimary')}
          </Button>
        )}
        <Button variant="secondary" onClick={() => onEdit(contact)} aria-label={`${t('common.edit')}: ${contact.name}`}>
          {t('common.edit')}
        </Button>
        <Button variant="secondary" onClick={() => onDelete(contact)} aria-label={`${t('common.delete')}: ${contact.name}`}>
          {t('common.delete')}
        </Button>
      </div>
      </Card>
    </li>
  );
}
