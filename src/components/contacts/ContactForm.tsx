import { useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n';
import type { ContactFieldErrors, ContactInput } from '../../services/contactsService';
import type { TrustedContact } from '../../types';
import { Button, Card, FormField, controlClass } from '../ui';

interface Props {
  /** When set, the form edits this contact instead of creating one. */
  contact?: TrustedContact | null;
  /** Resolves with field errors when validation fails, or undefined on success. */
  onSubmit: (input: ContactInput) => Promise<ContactFieldErrors | undefined>;
  onCancel?: () => void;
}

export default function ContactForm({ contact, onSubmit, onCancel }: Props) {
  const { t } = useLanguage();
  const [name, setName] = useState(contact?.name ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [errors, setErrors] = useState<ContactFieldErrors>({});

  useEffect(() => {
    setName(contact?.name ?? '');
    setPhone(contact?.phone ?? '');
    setErrors({});
  }, [contact]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const result = await onSubmit({ name, phone });
    if (result && Object.keys(result).length > 0) {
      setErrors(result);
      return;
    }
    setErrors({});
    if (!contact) {
      setName('');
      setPhone('');
    }
  }

  const err = (key: 'name' | 'phone') => (errors[key] ? t(`contacts.error.${errors[key]}`) : undefined);
  return (
    <form onSubmit={handleSubmit} noValidate>
      <Card title={contact ? t('contacts.edit') : t('contacts.add')} className="space-y-3">
        <FormField label={t('contacts.name')} error={err('name')}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={controlClass} />
        </FormField>
        <FormField label={t('contacts.phone')} hint={t('contacts.phoneHint')} error={err('phone')}>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            data-testid="contact-phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={controlClass}
          />
        </FormField>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{t('common.save')}</Button>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
          )}
        </div>
      </Card>
    </form>
  );
}
