import { z } from 'zod';
import { textField } from './common';

import { CONSENT_PURPOSES } from '../../../src/shared/consentPurposes.ts';

export { CONSENT_PURPOSES };

export const consentChangeSchema = z
  .object({
    purpose: z.enum(CONSENT_PURPOSES, 'invalid_value'),
    state: z.enum(['granted', 'revoked'], 'invalid_value'),
    policyVersion: textField(32),
  })
  .strict();
export type ConsentChangeInput = z.infer<typeof consentChangeSchema>;
