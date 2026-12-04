import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  parseBody,
  signupSchema,
  loginSchema,
  contactCreateSchema,
  contactUpdateSchema,
  journeyCreateSchema,
  incidentCreateSchema,
  attachmentMetaSchema,
  resourceCreateSchema,
  consentChangeSchema,
  phoneField,
  passwordField,
} from './index.js';

const digits = (min: number, max: number) =>
  fc.array(fc.constantFrom(...'0123456789'.split('')), { minLength: min, maxLength: max }).map((a) => a.join(''));

describe('parseBody', () => {
  it('returns data on success and normalizes email', () => {
    const r = parseBody(signupSchema, { email: ' A@B.com ', password: 'abcdefghij' });
    expect(r).toEqual({ ok: true, data: { email: 'a@b.com', password: 'abcdefghij' } });
  });

  it('returns machine codes and never echoes input values', () => {
    const secret = 'SECRETVALUE';
    const r = parseBody(signupSchema, { email: secret, password: 'short', extra: secret });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.email).toBe('invalid_email');
      expect(r.errors.password).toBe('password_too_short');
      expect(JSON.stringify(r.errors)).not.toContain(secret);
      expect(Object.values(r.errors).every((c) => /^[a-z_]+$/.test(c))).toBe(true);
    }
  });

  it('reports non-object bodies at root and missing fields', () => {
    expect(parseBody(signupSchema, null)).toEqual({ ok: false, errors: { _: 'invalid_type' } });
    const r = parseBody(loginSchema, {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['email', 'password']);
  });
});

describe('contacts', () => {
  it('accepts phone with spaces/dashes and normalizes', () => {
    const r = parseBody(contactCreateSchema, { name: 'Mum', phone: '+44 7700-900123' });
    expect(r).toMatchObject({ ok: true, data: { phone: '+447700900123' } });
  });
  it('rejects bad phone, empty and overlong name, empty update', () => {
    const r = parseBody(contactCreateSchema, { name: ' ', phone: '12ab' });
    expect(r).toEqual({ ok: false, errors: { name: 'required', phone: 'invalid_phone' } });
    expect(parseBody(contactCreateSchema, { name: 'x'.repeat(101), phone: '1234567' }).ok).toBe(false);
    expect(parseBody(contactUpdateSchema, {}).ok).toBe(false);
  });
});

describe('journeys, incidents, resources, consent', () => {
  it('validates journey ISO eta', () => {
    const base = { startText: 'A', destinationText: 'B', eta: '2030-01-01T10:00:00Z' };
    expect(parseBody(journeyCreateSchema, base).ok).toBe(true);
    expect(parseBody(journeyCreateSchema, { ...base, eta: 'tomorrow' })).toEqual({
      ok: false,
      errors: { eta: 'invalid_datetime' },
    });
  });
  it('validates incidents and attachment limits', () => {
    const ok = { category: 'harassment', occurredAt: '2025-05-01T10:00:00+01:00', description: 'x' };
    expect(parseBody(incidentCreateSchema, ok).ok).toBe(true);
    expect(parseBody(incidentCreateSchema, { ...ok, category: 'nope' })).toEqual({
      ok: false,
      errors: { category: 'invalid_value' },
    });
    expect(parseBody(incidentCreateSchema, { ...ok, description: 'x'.repeat(2001) }).ok).toBe(false);
    expect(parseBody(attachmentMetaSchema, { contentType: 'image/gif', sizeBytes: 10 }).ok).toBe(false);
    expect(parseBody(attachmentMetaSchema, { contentType: 'image/png', sizeBytes: 5 * 1024 * 1024 + 1 }).ok).toBe(false);
    expect(parseBody(attachmentMetaSchema, { contentType: 'image/webp', sizeBytes: 5 * 1024 * 1024 }).ok).toBe(true);
  });
  it('validates resources and consent', () => {
    expect(
      parseBody(resourceCreateSchema, { category: 'helpline', name: 'N', contact: '100', region: 'IN' }).ok,
    ).toBe(true);
    expect(parseBody(consentChangeSchema, { purpose: 'analytics', state: 'granted', policyVersion: '1' }).ok).toBe(true);
    expect(parseBody(consentChangeSchema, { purpose: 'x', state: 'maybe', policyVersion: '1' })).toEqual({
      ok: false,
      errors: { purpose: 'invalid_value', state: 'invalid_value' },
    });
  });
});

describe('property: phone rule', () => {
  it('accepts 7-15 digits with optional +, with spaces/dashes inserted', () => {
    fc.assert(
      // First digit 1,4-8 keeps the number out of the Pakistani national formats, which are rewritten to +92.
      fc.property(fc.boolean(), fc.constantFrom('1', '4', '5', '6', '7', '8'), digits(6, 14), fc.constantFrom('', ' ', '-'), (plus, first, rest, sep) => {
        const d = first + rest;
        const canonical = (plus ? '+' : '') + d;
        const spaced = (plus ? '+' : '') + d.split('').join(sep);
        const r = phoneField.safeParse(spaced);
        return r.success && r.data === canonical;
      }),
    );
  });
  it('turns Pakistani formats and Urdu digits into +92XXXXXXXXXX', () => {
    for (const raw of ['03001234567', '0300-1234567', '0300 1234567', '+92 300 1234567', '923001234567', '۰۳۰۰۱۲۳۴۵۶۷', '٠٣٠٠١٢٣٤٥٦٧']) {
      const r = phoneField.safeParse(raw);
      expect(r.success && r.data).toBe('+923001234567');
    }
  });
  it('rejects too few or too many digits', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.oneof(digits(0, 6), digits(16, 30)), (plus, d) => {
        // A bare "00" prefix is the international dialling prefix, so it is stripped before counting digits.
        if (!plus && d.startsWith('00')) return true;
        return !phoneField.safeParse((plus ? '+' : '') + d).success;
      }),
    );
  });
  it('rejects strings containing letters or symbols', () => {
    fc.assert(
      fc.property(digits(7, 10), fc.constantFrom('a', 'x', '#', '(', '.', '*'), digits(0, 3), (a, c, b) => {
        return !phoneField.safeParse(a + c + b).success;
      }),
    );
  });
});

describe('property: password rule', () => {
  it('accepts length 10..128 and rejects shorter', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 10, maxLength: 128 }), (p) => passwordField.safeParse(p).success),
    );
    fc.assert(
      fc.property(fc.string({ maxLength: 9 }), (p) => {
        const r = parseBody(signupSchema, { email: 'a@b.co', password: p });
        return !r.ok && r.errors.password === 'password_too_short';
      }),
    );
  });
});
