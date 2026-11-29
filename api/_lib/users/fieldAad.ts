import { decryptField } from '../crypto.js';

/**
 * AES-GCM additional authenticated data per encrypted column: `<table>.<column>:<userId>`.
 * Binding ciphertext to its column and owner means a copied blob cannot be decrypted elsewhere.
 * Export and import use these; the incident and SOS handlers use identical strings.
 */
export const fieldAad = {
  emergencyMessage: (userId: string) => `emergency_events.message_enc:${userId}`,
  incidentDescription: (userId: string) => `incidents.description_enc:${userId}`,
  incidentNotes: (userId: string) => `incidents.notes_enc:${userId}`,
  messageContent: (userId: string) => `messages.content_enc:${userId}`,
  memoryContent: (userId: string) => `ai_memory.content_enc:${userId}`,
  cycleSymptoms: (userId: string) => `cycle_records.symptoms_enc:${userId}`,
  cycleNotes: (userId: string) => `cycle_records.notes_enc:${userId}`,
} as const;

/**
 * Decrypts one stored field for export. Tries the column's AAD first, then no AAD (rows written before
 * AAD was used for that column). Returns null when absent or undecryptable.
 */
export function decryptForExport(data: Uint8Array | null | undefined, aad: string): string | null {
  if (!data) return null;
  for (const candidate of [aad, undefined]) {
    try {
      return decryptField(data, candidate);
    } catch {
      // try the next candidate
    }
  }
  return null;
}
