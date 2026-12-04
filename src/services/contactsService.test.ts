import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearStore } from '../store/db';
import {
  createContact,
  deleteContact,
  listContacts,
  setPrimary,
  toggleShare,
  updateContact,
} from './contactsService';

async function add(name: string, phone: string) {
  const r = await createContact({ name, phone });
  if (!r.ok) throw new Error('unexpected');
  return r.contact;
}

describe('contactsService', () => {
  beforeEach(async () => {
    await clearStore('contacts');
  });

  it('creates, normalizes and lists contacts', async () => {
    const c = await add('  Ayesha ', '+92 300-1234567');
    expect(c.phone).toBe('+923001234567');
    expect(c.name).toBe('Ayesha');
    expect(await listContacts()).toHaveLength(1);
  });

  it('stores every Pakistani format, and Urdu digits, as +92XXXXXXXXXX', async () => {
    for (const raw of ['03001234567', '0300-1234567', '0300 1234567', '+92 300 1234567', '923001234567', '۰۳۰۰۱۲۳۴۵۶۷', '٠٣٠٠١٢٣٤٥٦٧']) {
      const c = await add('Sara', raw);
      expect(c.phone).toBe('+923001234567');
    }
  });
  it('rejects invalid input with field-specific errors', async () => {
    const r = await createContact({ name: ' ', phone: '12' });
    expect(r).toEqual({ ok: false, errors: { name: 'name_required', phone: 'phone_invalid' } });
    expect(await listContacts()).toHaveLength(0);
  });

  it('updates and deletes', async () => {
    const c = await add('A', '1234567');
    const u = await updateContact(c.id, { name: 'B', phone: '7654321' });
    expect(u.ok && u.contact.name).toBe('B');
    await deleteContact(c.id);
    expect(await listContacts()).toHaveLength(0);
  });

  it('setPrimary leaves exactly one primary', async () => {
    const a = await add('A', '1234567');
    const b = await add('B', '2345678');
    await setPrimary(a.id);
    await setPrimary(b.id);
    const list = await listContacts();
    expect(list.filter((c) => c.isPrimary).map((c) => c.id)).toEqual([b.id]);
  });

  it('toggleShare persists', async () => {
    const a = await add('A', '1234567');
    expect((await listContacts())[0]?.shareSelected).toBe(true); // SOS alerts default ON
    await toggleShare(a.id);
    expect((await listContacts())[0]?.shareSelected).toBe(false);
  });
});
