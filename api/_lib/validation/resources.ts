import { z } from 'zod';
import { isoDateTime, nameField, textField, SHORT_TEXT_MAX } from './common.js';

export const resourceCreateSchema = z
  .object({
    category: textField(50),
    name: nameField,
    contact: textField(SHORT_TEXT_MAX),
    region: textField(100),
    source: textField(SHORT_TEXT_MAX).optional(),
    lastVerifiedAt: isoDateTime.optional(),
    verifiedBy: textField(100).optional(),
  })
  .strict();
export type ResourceCreateInput = z.infer<typeof resourceCreateSchema>;

export const resourceUpdateSchema = resourceCreateSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type ResourceUpdateInput = z.infer<typeof resourceUpdateSchema>;

export const resourceVerifySchema = z
  .object({ source: textField(SHORT_TEXT_MAX), verifiedAt: isoDateTime.optional() })
  .strict();
export type ResourceVerifyInput = z.infer<typeof resourceVerifySchema>;

export const resourceQuerySchema = z
  .object({
    category: textField(50).optional(),
    region: textField(100).optional(),
  })
  .strict();
export type ResourceQueryInput = z.infer<typeof resourceQuerySchema>;
