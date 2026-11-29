import { z } from 'zod';
import { isoDateTime, textField, SHORT_TEXT_MAX, TEXT_MAX } from './common.js';

export const INCIDENT_CATEGORIES = [
  'harassment',
  'stalking',
  'assault',
  'online_abuse',
  'theft',
  'other',
] as const;

export const incidentCreateSchema = z
  .object({
    category: z.enum(INCIDENT_CATEGORIES, 'invalid_value'),
    occurredAt: isoDateTime,
    description: textField(TEXT_MAX),
    notes: z.string('invalid_type').max(TEXT_MAX, 'too_long').optional(),
  })
  .strict();
export type IncidentCreateInput = z.infer<typeof incidentCreateSchema>;

export const incidentUpdateSchema = incidentCreateSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type IncidentUpdateInput = z.infer<typeof incidentUpdateSchema>;

export const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENTS_MAX_PER_INCIDENT = 10;

export const attachmentMetaSchema = z
  .object({
    contentType: z.enum(ATTACHMENT_TYPES, 'invalid_value'),
    sizeBytes: z
      .number('invalid_type')
      .int('invalid_number')
      .min(1, 'required')
      .max(ATTACHMENT_MAX_BYTES, 'too_large'),
    fileName: textField(SHORT_TEXT_MAX).optional(),
  })
  .strict();
export type AttachmentMetaInput = z.infer<typeof attachmentMetaSchema>;
