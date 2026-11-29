import { z } from 'zod';
import { CYCLE_FLOWS, CYCLE_NOTES_MAX, CYCLE_SYMPTOMS, MAX_SYMPTOMS } from '../../../src/shared/cycle.js';
import { isoDate } from './common.js';

const symptoms = z
  .array(z.enum(CYCLE_SYMPTOMS, 'invalid_value'), 'invalid_type')
  .max(MAX_SYMPTOMS, 'too_many')
  .transform((v) => [...new Set(v)]);

export const cycleCreateSchema = z
  .object({
    periodStart: isoDate,
    periodEnd: isoDate.nullish(),
    symptoms: symptoms.optional(),
    flow: z.enum(CYCLE_FLOWS, 'invalid_value').nullish(),
    notes: z.string('invalid_type').max(CYCLE_NOTES_MAX, 'too_long').nullish(),
  })
  .strict();
export type CycleCreateInput = z.infer<typeof cycleCreateSchema>;

export const cycleUpdateSchema = cycleCreateSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type CycleUpdateInput = z.infer<typeof cycleUpdateSchema>;
