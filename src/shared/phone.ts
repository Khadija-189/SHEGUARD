/**
 * Phone number rules shared by the app and the API, so a number that the form accepts is never rejected
 * by the server (that mismatch is how a number could look saved on the phone and still never reach the account).
 *
 * Accepted input: Latin, Arabic-Indic (٠١٢٣٤٥٦٧٨٩) and Persian/Urdu (۰۱۲۳۴۵۶۷۸۹) digits, with spaces, dashes,
 * no-break spaces and invisible direction marks as separators.
 * Pakistani numbers are normalised to E.164 "+92XXXXXXXXXX":
 *   03001234567, 0300-1234567, 0300 1234567, +923001234567, +92 300 1234567, 923001234567, 00923001234567, +9203001234567.
 * Other international numbers ("+" or "00" prefix, 7-15 digits) are kept as "+digits". Bare 7-15 digit strings that
 * are not Pakistani formats are kept unchanged (older saved contacts).
 */
export const PHONE_MIN_DIGITS = 7;
export const PHONE_MAX_DIGITS = 15;

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_ARABIC_INDIC_ZERO = 0x06f0;
const FULLWIDTH_ZERO = 0xff10;

function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0)!;
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) out += String(code - ARABIC_INDIC_ZERO);
    else if (code >= EXTENDED_ARABIC_INDIC_ZERO && code <= EXTENDED_ARABIC_INDIC_ZERO + 9) out += String(code - EXTENDED_ARABIC_INDIC_ZERO);
    else if (code >= FULLWIDTH_ZERO && code <= FULLWIDTH_ZERO + 9) out += String(code - FULLWIDTH_ZERO);
    else if (ch === '＋') out += '+';
    else out += ch;
  }
  return out;
}

// Spaces, dashes (including typographic ones), no-break spaces, zero-width and direction marks.
const SEPARATORS = /[\s\u00a0\u2010-\u2015\u2212\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff-]/g;

/** Returns the canonical number, or null when the input is not a valid phone number. */
export function normalizePhone(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  let s = toAsciiDigits(raw).replace(SEPARATORS, '');
  let international = false;
  if (s.startsWith('+')) {
    international = true;
    s = s.slice(1);
  } else if (s.startsWith('00') && s.length > 2) {
    international = true;
    s = s.slice(2);
  }
  if (!/^\d+$/.test(s)) return null;

  if (international) {
    if (s.startsWith('0')) return null;
    // "+92 0300 ..." people type the trunk zero after the country code; it is not part of the number.
    if (s.startsWith('920')) s = `92${s.slice(3)}`;
    return s.length >= PHONE_MIN_DIGITS && s.length <= PHONE_MAX_DIGITS ? `+${s}` : null;
  }
  // National Pakistani mobile formats.
  if (/^03\d{9}$/.test(s)) return `+92${s.slice(1)}`;
  if (/^92\d{10}$/.test(s)) return `+${s}`;
  if (/^3\d{9}$/.test(s)) return `+92${s}`;
  return s.length >= PHONE_MIN_DIGITS && s.length <= PHONE_MAX_DIGITS ? s : null;
}

export function isValidPhone(raw: string): boolean {
  return normalizePhone(raw) !== null;
}

/** True for a canonical Pakistani number "+92" followed by 10 digits. */
export function isPakistaniE164(phone: string): boolean {
  return /^\+92\d{10}$/.test(phone);
}
