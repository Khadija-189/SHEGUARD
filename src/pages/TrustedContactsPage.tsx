import { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../i18n';
import { ConfirmDialog, ErrorState } from '../components/common';
import { Alert, Button, Card, LoadingState, PageHeader } from '../components/ui';
import { ContactForm, ContactList, VerifyContactCard } from '../components/contacts';
import {
  createContact,
  deleteContact,
  listContacts,
  setPrimary,
  toggleShare,
  updateContact,
  type ContactInput,
} from '../services/contactsService';
import { useAuth } from '../store/AuthContext';
import { getSettings } from '../store/localStorage';
import { entitySyncState, getServerId, listQueue, processQueue, retryRecord } from '../services/syncService';
import { accountName } from '../services/profileService';
import {
  createGuardianInvite,
  inviteMessage,
  listGuardians,
  revokeGuardian,
  smsInviteLink,
  whatsappLink,
  type GuardianSummary,
} from '../services/guardianService';
import { useHealth } from '../services/healthService';
import type { TrustedContact } from '../types';

export default function TrustedContactsPage() {
  const { t } = useLanguage();
  const [contacts, setContacts] = useState<TrustedContact[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<TrustedContact | null>(null);
  const [verifying, setVerifying] = useState<TrustedContact | null>(null);
  const { status: authStatus } = useAuth();
  const { report: health } = useHealth();
  const canVerify = health?.services.sms === 'configured' && authStatus === 'signedIn';
  const canInvite = health?.services.push === 'configured' && authStatus === 'signedIn';
  const [guardians, setGuardians] = useState<Record<string, GuardianSummary[]>>({});
  const [invite, setInvite] = useState<{ contact: TrustedContact; url: string; message: string } | null>(null);
  const [inviteError, setInviteError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TrustedContact | null>(null);

  const [note, setNote] = useState<{ kind: 'success' | 'warning'; text: string; retryId?: string } | null>(null);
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
  const refreshGuardians = useCallback(async () => {
    if (!canInvite || !contacts) return;
    const list = await listGuardians();
    if (!list) return;
    const byLocal: Record<string, GuardianSummary[]> = {};
    for (const c of contacts) {
      const serverId = (await getServerId('contact', c.id))?.serverId;
      if (serverId) byLocal[c.id] = list.filter((g) => g.contactId === serverId);
    }
    setGuardians(byLocal);
  }, [canInvite, contacts]);
  useEffect(() => {
    void refreshGuardians();
  }, [refreshGuardians]);
  const guardianStatus = Object.fromEntries(
    Object.entries(guardians).flatMap(([id, list]): [string, { text: string; active: boolean }][] => {
      const on = list.filter((g) => g.accepted);
      if (on.length > 0) {
        const n = on.reduce((sum, g) => sum + g.devices, 0);
        return [[id, { active: true, text: `${t('contacts.guardian.on')} · ${n} ${n === 1 ? t('contacts.guardian.device') : t('contacts.guardian.devices')}` }]];
      }
      const pending = list.find((g) => !g.accepted);
      return pending ? [[id, { active: false, text: pending.expired ? t('contacts.guardian.expired') : t('contacts.guardian.pending') }]] : [];
    }),
  );
  async function startInvite(contact: TrustedContact) {
    setInviteError(false);
    setCopied(false);
    const r = await createGuardianInvite(contact.id, accountName() || (getSettings().sosName ?? ''));
    if (!r.ok) {
      setInvite(null);
      setInviteError(true);
      return;
    }
    setInvite({ contact, url: r.inviteUrl, message: inviteMessage(accountName() || (getSettings().sosName ?? ''), r.inviteUrl) });
    void refreshGuardians();
  }
  async function stopAlerts(contact: TrustedContact) {
    for (const g of guardians[contact.id] ?? []) await revokeGuardian(g.id);
    await refreshGuardians();
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      await refresh();
    } catch {
      setFailed(true);
    }
  }

  const fill = (key: string, c: TrustedContact) => t(key).replace('{name}', c.name).replace('{phone}', c.phone);
  /** Tells her what happened to the save: on this device, and (when signed in) in her account. */
  async function reportSave(c: TrustedContact) {
    setNote({ kind: 'success', text: fill(authStatus === 'signedIn' ? 'contacts.saved' : 'contacts.savedLocal', c) });
    if (authStatus !== 'signedIn') return;
    await processQueue({ force: true }).catch(() => undefined);
    const state = await entitySyncState('contact', c.id);
    if (state.status === 'synced') setNote({ kind: 'success', text: fill('contacts.savedSynced', c) });
    else if (state.status === 'error') {
      const e = state.error ?? '';
      const key = e.startsWith('plan_limit_reached')
        ? 'contacts.syncError.plan_limit_reached'
        : e.startsWith('contact_limit_reached')
          ? 'contacts.syncError.contact_limit_reached'
          : e.includes('phone')
            ? 'contacts.syncError.invalid'
            : 'contacts.syncError.other';
      setNote({ kind: 'warning', text: t(key), retryId: c.id });
    }
  }
  async function retrySync(id: string) {
    const c = (await listContacts()).find((x) => x.id === id);
    if (!c) return;
    for (const r of (await listQueue()).filter((q) => q.entityType === 'contact' && q.entityId === id && q.status === 'error')) {
      await retryRecord(r.id);
    }
    await reportSave(c);
  }
  async function handleSubmit(input: ContactInput) {
    try {
      const result = editing ? await updateContact(editing.id, input) : await createContact(input);
      if (!result.ok) return result.errors;
      if (!editing && canVerify) setVerifying(result.contact);
      setEditing(null);
      await refresh();
      void reportSave(result.contact);
    } catch {
      setFailed(true);
    }
    return undefined;
  }

  return (
    <main className="space-y-4">
      <PageHeader title={t('page.contacts')} description={t('contacts.localNote')} />
      <ContactForm contact={editing} onSubmit={handleSubmit} onCancel={editing ? () => setEditing(null) : undefined} />
      {note && (
        <div data-testid="contact-save-note">
          <Alert variant={note.kind}>
            {note.text}
            {note.retryId && (
              <>
                {' '}
                <button type="button" className="font-semibold underline" onClick={() => void retrySync(note.retryId!)}>
                  {t('contacts.syncRetry')}
                </button>
              </>
            )}
          </Alert>
        </div>
      )}
      {inviteError && <Alert variant="error">{t('contacts.invite.error')}</Alert>}
      {invite && (
        <Card title={`${t('contacts.invite.heading')}: ${invite.contact.name}`}>
          <p className="text-sm">{t('contacts.invite.help')}</p>
          <p className="mt-2 break-all rounded-xl bg-blush-50 p-3 text-sm" data-testid="invite-message">{invite.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
              <Button onClick={() => void navigator.share({ text: invite.message }).catch(() => undefined)}>{t('contacts.invite.share')}</Button>
            )}
            <a href={whatsappLink(invite.message)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-full border border-brand-700 px-5 py-2 font-semibold text-brand-700">
              {t('contacts.invite.whatsapp')}
            </a>
            <a href={smsInviteLink(invite.contact.phone, invite.message)} className="inline-flex min-h-[44px] items-center rounded-full border border-brand-700 px-5 py-2 font-semibold text-brand-700">
              {t('contacts.invite.sms')}
            </a>
            <Button
              variant="secondary"
              onClick={() => void navigator.clipboard?.writeText(invite.url).then(() => setCopied(true)).catch(() => undefined)}
            >
              {t('contacts.invite.copy')}
            </Button>
          </div>
          {copied && <p role="status" className="mt-2 text-sm">{t('contacts.invite.copied')}</p>}
        </Card>
      )}
      {verifying && <VerifyContactCard key={verifying.id} contact={verifying} onClose={() => setVerifying(null)} />}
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
          onVerify={canVerify ? setVerifying : undefined}
          onInvite={canInvite ? (c) => void startInvite(c) : undefined}
          onStopAlerts={canInvite ? (c) => void stopAlerts(c) : undefined}
          guardianStatus={guardianStatus}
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
