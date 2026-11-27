import { z } from 'zod';
import { isoDateTime, textField, uuid, SHORT_TEXT_MAX } from './common';

export const journeyCreateSchema = z
  .object({
    startText: textField(SHORT_TEXT_MAX),
    destinationText: textField(SHORT_TEXT_MAX),
    eta: isoDateTime,
    contactIds: z.array(uuid, 'invalid_type').max(20, 'too_many').default([]),
    checkInIntervalMinutes: z
      .number('invalid_type')
      .int('invalid_number')
      .min(5, 'out_of_range')
      .max(240, 'out_of_range')
      .optional(),
  })
  .strict();
export type JourneyCreateInput = z.infer<typeof journeyCreateSchema>;

export const JOURNEY_STATUSES = ['planned', 'active', 'completed', 'cancelled'] as const;

export const journeyUpdateSchema = z
  .object({ status: z.enum(JOURNEY_STATUSES, 'invalid_value'), eta: isoDateTime })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type JourneyUpdateInput = z.infer<typeof journeyUpdateSchema>;
