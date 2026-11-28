/**
 * Vision provider: describes an image through an OpenAI-compatible chat-completions endpoint that accepts
 * images. Env: VISION_API_KEY (required), VISION_MODEL (default gpt-4o-mini), VISION_BASE_URL
 * (default https://api.openai.com/v1). There is deliberately no fallback to LLM_* variables, so image
 * bytes only ever go to a provider the operator configured for vision.
 * Image bytes and provider bodies are never logged.
 */
export type VisionMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export interface VisionRequest {
  image: Buffer;
  mimeType: VisionMimeType;
  /** Optional user question about the image (already length-limited by the caller). */
  question?: string;
}
export type VisionResult =
  | { status: 'ok'; analysis: string }
  | { status: 'not_configured' }
  | { status: 'failed' };
export interface VisionProvider {
  readonly configured: boolean;
  analyze(req: VisionRequest): Promise<VisionResult>;
}
export const VISION_SYSTEM_PROMPT = [
  'You are the image-understanding helper inside SheGuard, a women\'s safety app.',
  'Describe only what is visibly present in the image. Never invent details you cannot see; say when something is unclear or unreadable.',
  'Do not identify or name real people, and do not guess identity, age, ethnicity or other personal traits from faces or appearance.',
  'Do not give a medical diagnosis or medication advice. If the image shows an injury or health concern, describe what is visible and suggest speaking to a health professional.',
  'If the image is a screenshot of threats, harassment, stalking or abusive messages, put safety first: summarise what the messages say, tell the user they are not to blame, suggest saving the evidence and contacting trusted people or local emergency and support services, and if there is immediate danger tell them to contact emergency services.',
  'Answer the user\'s question about the image if one is given; otherwise give a short, calm description. Keep the answer under 250 words, in plain language.',
].join('\n');
/** Used when no provider is configured. Never produces a description. */
export class NullVisionProvider implements VisionProvider {
  readonly configured = false;
  async analyze(_req: VisionRequest): Promise<VisionResult> {
    return { status: 'not_configured' };
  }
}
export interface OpenAiVisionOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}
export class OpenAiCompatibleVisionProvider implements VisionProvider {
  readonly configured = true;
  private readonly opts: OpenAiVisionOptions;
  constructor(opts: OpenAiVisionOptions) {
    this.opts = opts;
  }
  async analyze(req: VisionRequest): Promise<VisionResult> {
    const { apiKey, model, fetchImpl = fetch, timeoutMs = 30_000 } = this.opts;
    const baseUrl = (this.opts.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const dataUrl = `data:${req.mimeType};base64,${req.image.toString('base64')}`;
    const text = req.question?.trim() || 'Describe what is visible in this image.';
    try {
      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          max_tokens: 600,
          messages: [
            { role: 'system', content: VISION_SYSTEM_PROMPT },
            { role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: dataUrl } }] },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) return { status: 'failed' };
      const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
      const out = data.choices?.[0]?.message?.content;
      if (typeof out !== 'string' || out.trim().length === 0) return { status: 'failed' };
      return { status: 'ok', analysis: out.trim() };
    } catch {
      return { status: 'failed' };
    }
  }
}
export function createVisionProvider(env: NodeJS.ProcessEnv = process.env): VisionProvider {
  const apiKey = env.VISION_API_KEY?.trim();
  if (!apiKey) return new NullVisionProvider();
  return new OpenAiCompatibleVisionProvider({
    apiKey,
    model: env.VISION_MODEL?.trim() || 'gpt-4o-mini',
    ...(env.VISION_BASE_URL?.trim() ? { baseUrl: env.VISION_BASE_URL.trim() } : {}),
  });
}
