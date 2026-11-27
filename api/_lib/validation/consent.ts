import { z } from 'zod';
import { textField } from './common';

export const CONSENT_PURPOSES = [
  'location_sharing',
  'ai_memory',
  'journey_sharing',
  'analytics',
  'image_analysis',
] as const;

export const consentChangeSchema = z
  .object({
    purpose: z.enum(CONSENT_PURPOSES, 'invalid_value'),
    state: z.enum(['granted', 'revoked'], 'invalid_value'),
    policyVersion: textField(32),
  })
  .strict();
export type ConsentChangeInput = z.infer<typeof consentChangeSchema>;
