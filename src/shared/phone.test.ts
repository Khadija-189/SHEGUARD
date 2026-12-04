import { describe, expect, it } from 'vitest';
import { isValidPhone, normalizePhone } from './phone';

describe('normalizePhone', () => {
  const PK = '+923001234567';
  it.each([
    '03001234567',
    '0300-1234567',
    '0300 1234567',
    '+923001234567',
    '+92 300 1234567',
    '+92-300-1234567',
    '923001234567',
    '00923001234567',
    '+9203001234567',
    '3001234567',
    '۰۳۰۰۱۲۳۴۵۶۷',
    '٠٣٠٠١٢٣٤٥٦٧',
    '۰۳۰۰ ۱۲۳۴۵۶۷',
    '+۹۲ ۳۰۰ ۱۲۳۴۵۶۷',
    '\u200e0300\u00a01234567',
  ])('turns %j into E.164', (input) => {
    expect(normalizePhone(input)).toBe(PK);
  });

  it('keeps other international numbers', () => {
    expect(normalizePhone('+1 415 555 0123')).toBe('+14155550123');
    expect(normalizePhone('0044 20 7946 0958')).toBe('+442079460958');
  });

  it('keeps older bare 7-15 digit numbers unchanged', () => {
    expect(normalizePhone('1234567')).toBe('1234567');
  });

  it.each(['', '12', 'abc', '0300-ABC4567', '+0123456789', '+1234567890123456', '0300x1234567'])('rejects %j', (input) => {
    expect(normalizePhone(input)).toBeNull();
    expect(isValidPhone(input)).toBe(false);
  });
});
