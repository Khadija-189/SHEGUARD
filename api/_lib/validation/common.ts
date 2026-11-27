import { z } from 'zod';

/** Shared field rules. Error messages are machine codes, never human text or input echoes. */

export const PHONE_PATTERN = /^\+?\d{7,15}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
export const EMAIL_MAX = 254;
export const NAME_MAX = 100;
export const TEXT_MAX = 2000;
export const SHORT_TEXT_MAX = 200;

export const uuid = z.string('invalid_type').uuid('invalid_uuid');

export const emailField = z
  .string('invalid_type')
  .trim()
  .min(1, 'required')
  .max(EMAIL_MAX, 'too_long')
  .regex(EMAIL_PATTERN, 'invalid_email')
  .transform((v) => v.toLowerCase());

/** Strips spaces and dashes (same as src/utils/validation.ts), then requires 7-15 digits with optional "+". */
export const phoneField = z
  .string('invalid_type')
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(PHONE_PATTERN, 'invalid_phone'));

export const passwordField = z
  .string('invalid_type')
  .min(PASSWORD_MIN, 'password_too_short')
  .max(PASSWORD_MAX, 'too_long');

export const nameField = z
  .string('invalid_type')
  .trim()
  .min(1, 'required')
  .max(NAME_MAX, 'too_long');

export function textField(max: number = TEXT_MAX) {
  return z.string('invalid_type').trim().min(1, 'required').max(max, 'too_long');
}

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** ISO-8601 date-time with timezone designator (e.g. 2025-01-31T10:00:00Z). */
export const isoDateTime = z
  .string('invalid_type')
  .regex(ISO_DATETIME, 'invalid_datetime')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'invalid_datetime');

/** ISO-8601 calendar date (YYYY-MM-DD) that exists on the calendar. */
export const isoDate = z
  .string('invalid_type')
  .regex(ISO_DATE, 'invalid_date')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'invalid_date');

export const latitude = z.number('invalid_type').min(-90, 'out_of_range').max(90, 'out_of_range');
export const longitude = z.number('invalid_type').min(-180, 'out_of_range').max(180, 'out_of_range');
