import { z } from 'zod';
import { isoDateTime, latitude, longitude, textField, uuid, TEXT_MAX } from './common.js';

const accuracyField = z.number('invalid_type').min(0, 'out_of_range').max(1_000_000, 'out_of_range');
const batteryField = z.number('invalid_type').int('invalid_type').min(0, 'out_of_range').max(100, 'out_of_range');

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
    /** When the user pressed SOS on the device (set when the alert was queued without a connection). */
    occurredAt: isoDateTime.optional(),
    accuracy: accuracyField.optional(),
    battery: batteryField.optional(),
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

/** Live location update for an active event. Coordinates are only accepted when the event was created with location consent. */
export const sosLocationSchema = z
  .object({
    lat: latitude,
    lng: longitude,
    accuracy: accuracyField.optional(),
    battery: batteryField.optional(),
  })
  .strict();
export type SosLocationInput = z.infer<typeof sosLocationSchema>;
