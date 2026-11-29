import { z } from 'zod';
import { latitude, longitude, textField, uuid, TEXT_MAX } from './common.js';

export const SOS_MODES = ['real', 'test'] as const;
/** Delivery_Status values a client may report when creating an event. Provider-reported states are never accepted. */
export const SOS_CLIENT_DELIVERY_STATUSES = ['not_attempted', 'prepared'] as const;

export const sosCreateSchema = z
  .object({
    mode: z.enum(SOS_MODES, 'invalid_value'),
    locationConsent: z.boolean('invalid_type'),
    lat: latitude.optional(),
    lng: longitude.optional(),
    message: textField(TEXT_MAX).optional(),
    contactIds: z.array(uuid, 'invalid_type').max(20, 'too_many').default([]),
    deliveryStatus: z.enum(SOS_CLIENT_DELIVERY_STATUSES, 'invalid_value').optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasLat = v.lat !== undefined;
    const hasLng = v.lng !== undefined;
    if (hasLat !== hasLng) ctx.addIssue({ code: 'custom', message: 'coordinates_incomplete', path: [hasLat ? 'lng' : 'lat'] });
    if ((hasLat || hasLng) && !v.locationConsent) {
      ctx.addIssue({ code: 'custom', message: 'location_consent_required', path: [hasLat ? 'lat' : 'lng'] });
    }
    if (v.mode === 'test' && v.deliveryStatus === 'prepared') {
      ctx.addIssue({ code: 'custom', message: 'not_allowed_in_test_mode', path: ['deliveryStatus'] });
    }
  });
export type SosCreateInput = z.infer<typeof sosCreateSchema>;

/** The user may cancel an event or record that they prepared the message in a native app. Nothing else. */
export const sosUpdateSchema = z
  .object({
    status: z.literal('cancelled', 'invalid_value'),
    deliveryStatus: z.literal('prepared', 'invalid_value'),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'empty_update');
export type SosUpdateInput = z.infer<typeof sosUpdateSchema>;
