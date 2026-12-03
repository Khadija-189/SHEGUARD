/** Non-secret AI provider label, read from /api/health (derived from LLM_PROVIDER on the server). */
export const GENERIC_PROVIDER_NAME = 'the configured AI provider';
const KNOWN: Record<string, string> = { gemini: 'Google Gemini', openai: 'OpenAI' };

/** Human name for a provider id; generic text when the id is missing. */
export function providerDisplayName(id: string | null | undefined): string {
  if (!id) return GENERIC_PROVIDER_NAME;
  return KNOWN[id] ?? id;
}

/** True when the provider is Google Gemini (free-tier data-use wording applies). */
export const isGemini = (id: string | null | undefined): boolean => id === 'gemini';

let cached: Promise<string | null> | null = null;
/** Reads `aiProvider` from /api/health once per page load. Never throws; null when unknown. */
export function fetchAiProvider(): Promise<string | null> {
  cached ??= (async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) return null;
      const body = (await res.json()) as { aiProvider?: unknown };
      return typeof body.aiProvider === 'string' ? body.aiProvider : null;
    } catch {
      return null;
    }
  })();
  return cached;
}
/** Test helper. */
export function resetAiProviderCache(): void {
  cached = null;
}
