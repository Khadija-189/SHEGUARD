import { getApprovedMemoryForPrompt } from '../memory/memory.js';
import { getCycleSummaryForPrompt } from '../cycle/summary.js';
import type { Db } from '../db.js';

interface Input {
  user: { id: string };
  db: Db;
}

/** Approved AI-memory items as one context text. Null unless ai_memory consent is granted and items exist. */
export async function memoryContextProvider({ user, db }: Input): Promise<string | null> {
  const items = await getApprovedMemoryForPrompt(user.id, db);
  if (!items.length) return null;
  return `Things the user chose to let you remember:\n${items.map((t) => `- ${t.replace(/\s+/g, ' ').trim()}`).join('\n')}`;
}

/** Minimal cycle summary. Null unless both ai_memory and cycle_sharing_with_ai consents are granted and data exists. */
export async function cycleContextProvider({ user, db }: Input): Promise<string | null> {
  const s = await getCycleSummaryForPrompt(user.id, db);
  if (!s) return null;
  const lines = [
    'Cycle summary the user chose to share (an estimate, not medical advice):',
    `- Last period start: ${s.lastPeriodStart}`,
    `- Cycles recorded: ${s.recordCount}`,
  ];
  if (s.averageCycleLengthDays != null) lines.push(`- Average cycle length (days): ${s.averageCycleLengthDays}`);
  if (s.estimatedNextWindow) lines.push(`- Estimated next period window: ${s.estimatedNextWindow.earliest} to ${s.estimatedNextWindow.latest}`);
  lines.push(`- Note: ${s.label}`);
  return lines.join('\n');
}
