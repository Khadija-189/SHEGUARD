import { z } from 'zod';
import { emailField, passwordField } from './common.js';

/** Optional name shown to guardians and in SOS messages. Blank means "not set". */
export const displayNameField = z
  .string('invalid_type')
  .trim()
  .max(60, 'too_long')
  .transform((v) => (v === '' ? null : v));
export const signupSchema = z
  .object({ email: emailField, password: passwordField, displayName: displayNameField.optional() })
  .strict();
export type SignupInput = z.infer<typeof signupSchema>;

/** Login does not enforce the length policy so failures stay indistinguishable. */
export const loginSchema = z
  .object({
    email: emailField,
    password: z.string('invalid_type').min(1, 'required').max(128, 'too_long'),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

export const passwordResetRequestSchema = z.object({ email: emailField }).strict();
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;

const tokenField = z.string('invalid_type').min(16, 'invalid_token').max(256, 'invalid_token');

export const passwordResetConfirmSchema = z
  .object({ token: tokenField, password: passwordField })
  .strict();
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;

export const verifyEmailSchema = z.object({ token: tokenField }).strict();
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
