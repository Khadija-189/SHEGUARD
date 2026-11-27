import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, ErrorState } from '../components/common';
import { LoadingState, PageHeader } from '../components/ui';
import { ContactForm, ContactList } from '../components/contacts';
import {
  createContact,
  deleteContact,
  listContacts,
  setPrimary,
  toggleShare,
  updateContact,
  type ContactInput,
} from '../services/contactsService';
import type { TrustedContact } from '../types';

export default function TrustedContactsPage() {
  const { t } = useLanguage();
  const [contacts, setContacts] = useState<TrustedContact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<TrustedContact | null>(null);
  const [pendingDelete, setPendingDelete] = useState<TrustedContact | null>(null);

  const refresh = useCallback(async () => {
    try {
      setContacts(await listContacts());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      await refresh();
    } catch {
      setFailed(true);
    }
  }

  async function handleSubmit(input: ContactInput) {
    try {
      const result = editing ? await updateContact(editing.id, input) : await createContact(input);
      if (!result.ok) return result.errors;
      setEditing(null);
      await refresh();
    } catch {
      setFailed(true);
    }
    return undefined;
  }

  return (
    <main className="space-y-4">
      <PageHeader title={t('page.contacts')} description={t('contacts.localNote')} />
      <ContactForm contact={editing} onSubmit={handleSubmit} onCancel={editing ? () => setEditing(null) : undefined} />
      {failed ? (
        <ErrorState onRetry={() => void refresh()} />
      ) : contacts === null ? (
        <LoadingState />
      ) : (
        <ContactList
          contacts={contacts}
          onEdit={setEditing}
          onDelete={setPendingDelete}
          onMakePrimary={(c) => void run(() => setPrimary(c.id))}
          onToggleShare={(c) => void run(() => toggleShare(c.id))}
        />
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={t('contacts.deleteTitle')}
        message={pendingDelete ? `${pendingDelete.name}. ${t('contacts.deleteMessage')}` : undefined}
        confirmLabel={t('common.delete')}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) {
            if (editing?.id === target.id) setEditing(null);
            void run(() => deleteContact(target.id));
          }
        }}
      />
    </main>
  );
}
