/** Single source of truth for consent purposes. Used by the API validation and the export file format. */
export const CONSENT_PURPOSES = [
  'location_sharing',
  'ai_memory',
  'journey_sharing',
  'analytics',
  'image_analysis',
  'cycle_sharing_with_ai',
  'conversation_history',
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
