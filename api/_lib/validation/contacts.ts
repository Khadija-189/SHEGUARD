import { z } from 'zod';
import { emailField, nameField, phoneField } from './common.js';

const contactShape = {
  name: nameField,
  phone: phoneField,
  email: emailField.optional(),
  isPrimary: z.boolean('invalid_type').optional(),
  notifySos: z.boolean('invalid_type').optional(),
  notifyJourney: z.boolean('invalid_type').optional(),
  notifyCheckin: z.boolean('invalid_type').optional(),
};

export const contactCreateSchema = z.object(contactShape).strict();
export type ContactCreateInput = z.infer<typeof contactCreateSchema>;

export const contactUpdateSchema = z
  .object({ ...contactShape, disabled: z.boolean('invalid_type').optional() })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;

export const contactVerifyRequestSchema = z
  .object({ channel: z.enum(['sms', 'email'], 'invalid_value').optional() })
  .strict();

export const contactVerifyConfirmSchema = z
  .object({ code: z.string('invalid_type').regex(/^\d{6}$/, 'invalid_code') })
  .strict();
