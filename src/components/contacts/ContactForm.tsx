import { useEffect, useId, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n';
import type { ContactFieldErrors, ContactInput } from '../../services/contactsService';
import type { TrustedContact } from '../../types';

interface Props {
  /** When set, the form edits this contact instead of creating one. */
  contact?: TrustedContact | null;
  /** Resolves with field errors when validation fails, or undefined on success. */
  onSubmit: (input: ContactInput) => Promise<ContactFieldErrors | undefined>;
  onCancel?: () => void;
}

export default function ContactForm({ contact, onSubmit, onCancel }: Props) {
  const { t } = useLanguage();
  const id = useId();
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

  const input = 'mt-1 w-full rounded-lg border border-brand-700 p-2';
  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3 rounded-card bg-white p-4 shadow-card">
      <h2 className="text-lg font-semibold">{contact ? t('contacts.edit') : t('contacts.add')}</h2>
      <div>
        <label htmlFor={`${id}-name`} className="font-medium">{t('contacts.name')}</label>
        <input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${id}-name-err` : undefined}
          className={input}
        />
        {errors.name && (
          <p id={`${id}-name-err`} role="alert" className="mt-1 text-sm text-accent-700">
            {t(`contacts.error.${errors.name}`)}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-phone`} className="font-medium">{t('contacts.phone')}</label>
        <input
          id={`${id}-phone`}
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={errors.phone ? `${id}-phone-err` : undefined}
          className={input}
        />
        {errors.phone && (
          <p id={`${id}-phone-err`} role="alert" className="mt-1 text-sm text-accent-700">
            {t(`contacts.error.${errors.phone}`)}
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <button type="submit" className="rounded-full bg-brand-700 px-4 py-2 text-white">{t('common.save')}</button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full border border-brand-700 px-4 py-2 text-brand-700">
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
