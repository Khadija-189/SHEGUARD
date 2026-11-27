import type { z } from 'zod';

export type ParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

const GENERIC_CODES: Record<string, string> = {
  invalid_type: 'invalid_type',
  too_small: 'too_short',
  too_big: 'too_long',
  invalid_format: 'invalid_format',
  invalid_value: 'invalid_value',
  unrecognized_keys: 'unknown_field',
};

const MACHINE_CODE = /^[a-z][a-z_]*$/;

/**
 * Validate `data` against `schema`. On failure returns `{ field: code }` (first error per field;
 * root-level errors use the key "_"). Codes are machine strings; input values are never echoed.
 */
export function parseBody<S extends z.ZodType>(schema: S, data: unknown): ParseResult<z.output<S>> {
  const result = schema.safeParse(data);
  if (result.success) return { ok: true, data: result.data };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    let path = issue.path.map(String);
    let code: string;
    if (issue.code === 'unrecognized_keys') {
      // Report each unknown key by name only (names are not values, but cap to avoid echoing junk).
      code = 'unknown_field';
      path = [...path, '_'];
    } else if (MACHINE_CODE.test(issue.message) && issue.message !== 'invalid_input') {
      code = issue.message;
    } else {
      code = GENERIC_CODES[issue.code] ?? 'invalid';
    }
    const key = path.length ? path.join('.') : '_';
    if (!(key in errors)) errors[key] = code;
  }
  return { ok: false, errors };
}
