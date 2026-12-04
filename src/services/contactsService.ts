import { getDb, getRecord, deleteRecord } from '../store/db';
import type { TrustedContact } from '../types';
import { enqueue } from './syncService';
import { isValidName, isValidPhone, limitText, normalizePhone } from '../utils/validation';

export const MAX_NAME_LENGTH = 100;

export interface ContactInput {
  name: string;
  phone: string;
}

export type ContactField = 'name' | 'phone';
export type ContactFieldErrors = Partial<Record<ContactField, 'name_required' | 'phone_invalid'>>;

export type ContactResult =
  | { ok: true; contact: TrustedContact }
  | { ok: false; errors: ContactFieldErrors };

function validate(input: ContactInput): ContactFieldErrors {
  const errors: ContactFieldErrors = {};
  if (!isValidName(input.name)) errors.name = 'name_required';
  if (!isValidPhone(input.phone)) errors.phone = 'phone_invalid';
  return errors;
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `c_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Create a contact after validating name and phone (Req 5.1, 5.2). */
export async function createContact(input: ContactInput): Promise<ContactResult> {
  const errors = validate(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const now = new Date().toISOString();
  const contact: TrustedContact = {
    id: newId(),
    name: limitText(input.name.trim(), MAX_NAME_LENGTH),
    phone: normalizePhone(input.phone),
    isPrimary: false,
    // SOS alerts default ON; the user can turn it off per contact.
    shareSelected: true,
    createdAt: now,
    updatedAt: now,
  };
  const db = await getDb();
  await db.put('contacts', contact);
  await enqueue('contact', contact.id, 'create');
  return { ok: true, contact };
}

/** Update name/phone of an existing contact (Req 5.3). */
export async function updateContact(id: string, input: ContactInput): Promise<ContactResult> {
  const errors = validate(input);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const existing = await getRecord('contacts', id);
  if (!existing) throw new Error('Contact not found');
  const contact: TrustedContact = {
    ...existing,
    name: limitText(input.name.trim(), MAX_NAME_LENGTH),
    phone: normalizePhone(input.phone),
    updatedAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.put('contacts', contact);
  await enqueue('contact', id, 'update');
  return { ok: true, contact };
}

/** Remove a contact (Req 5.4). Confirmation is the UI's responsibility. */
export async function deleteContact(id: string): Promise<void> {
  await deleteRecord('contacts', id);
  await enqueue('contact', id, 'delete');
}

/**
 * Mark one contact primary and clear the flag on every other contact in a
 * single readwrite transaction, so exactly one primary exists (Req 5.5).
 */
export async function setPrimary(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('contacts', 'readwrite');
  const store = tx.objectStore('contacts');
  const all = (await store.getAll()) as TrustedContact[];
  if (!all.some((c) => c.id === id)) {
    tx.abort();
    await tx.done.catch(() => undefined);
    throw new Error('Contact not found');
  }
  const now = new Date().toISOString();
  for (const c of all) {
    const shouldBePrimary = c.id === id;
    if (c.isPrimary !== shouldBePrimary) {
      await store.put({ ...c, isPrimary: shouldBePrimary, updatedAt: now });
    }
  }
  await tx.done;
  await enqueue('contact', id, 'update');
}

/** Persist the share selection state for a contact (Req 5.6). */
export async function toggleShare(id: string, shareSelected?: boolean): Promise<TrustedContact> {
  const existing = await getRecord('contacts', id);
  if (!existing) throw new Error('Contact not found');
  const updated: TrustedContact = {
    ...existing,
    shareSelected: shareSelected ?? !existing.shareSelected,
    updatedAt: new Date().toISOString(),
  };
  const db = await getDb();
  await db.put('contacts', updated);
  await enqueue('contact', id, 'update');
  return updated;
}

/** All saved contacts, oldest first (Req 5.8). */
export async function listContacts(): Promise<TrustedContact[]> {
  const db = await getDb();
  const all = (await db.getAll('contacts')) as TrustedContact[];
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
