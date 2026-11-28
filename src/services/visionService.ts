import { apiUploadRaw, type ApiError } from './apiClient';
import { getConsents, setConsent } from './accountService';
export const VISION_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Keep in sync with api/_lib/vision/analyze.ts (4 MB fits Vercel's ~4.5 MB request limit). */
export const VISION_MAX_BYTES = 4 * 1024 * 1024;
export const VISION_MAX_QUESTION_CHARS = 500;
export const VISION_FILE_HELP = 'Allowed: JPEG, PNG or WebP images up to 4 MB.';
export type VisionFileProblem = 'type' | 'size' | 'empty';
export interface VisionFileCheck {
  ok: boolean;
  problem?: VisionFileProblem;
  message?: string;
}
/** Client-side pre-check. The server re-validates by content signature. */
export function validateVisionFile(file: { type: string; size: number }): VisionFileCheck {
  if (!(VISION_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, problem: 'type', message: `This file type is not supported. ${VISION_FILE_HELP}` };
  }
  if (file.size <= 0) return { ok: false, problem: 'empty', message: `This file is empty. ${VISION_FILE_HELP}` };
  if (file.size > VISION_MAX_BYTES) {
    return { ok: false, problem: 'size', message: `This image is too large. ${VISION_FILE_HELP}` };
  }
  return { ok: true };
}
export type VisionOutcome =
  | { status: 'ok'; analysis: string }
  | { status: 'consent_required' }
  | { status: 'not_configured' }
  | { status: 'unauthenticated' }
  | { status: 'rate_limited'; retryAfterSeconds?: number }
  | { status: 'invalid_file'; message: string }
  | { status: 'error'; message: string };
function fromError(e: ApiError): VisionOutcome {
  if (e.kind === 'unauthenticated') return { status: 'unauthenticated' };
  if (e.code === 'consent_required') return { status: 'consent_required' };
  if (e.code === 'vision_not_configured') return { status: 'not_configured' };
  if (e.kind === 'rate_limited') return { status: 'rate_limited', ...(e.retryAfterSeconds !== undefined ? { retryAfterSeconds: e.retryAfterSeconds } : {}) };
  if (e.status === 413) return { status: 'invalid_file', message: `This image is too large. ${VISION_FILE_HELP}` };
  if (e.status === 415 || e.code === 'invalid_image') {
    return { status: 'invalid_file', message: `This file is not a valid image. ${VISION_FILE_HELP}` };
  }
  if (e.kind === 'network') return { status: 'error', message: 'Could not reach the server. Check your connection and try again.' };
  return { status: 'error', message: 'Image analysis failed. No description was produced. Please try again.' };
}
/** True only when the signed-in user's latest image_analysis consent is granted. */
export async function hasImageConsent(): Promise<boolean> {
  const res = await getConsents();
  return res.ok && res.data.consents.some((c) => c.purpose === 'image_analysis' && c.state === 'granted');
}
export async function grantImageConsent(): Promise<boolean> {
  const res = await setConsent('image_analysis', true);
  return res.ok;
}
export async function revokeImageConsent(): Promise<boolean> {
  const res = await setConsent('image_analysis', false);
  return res.ok;
}
/** Uploads the image for analysis. Nothing is stored by the server. */
export async function analyzeImage(file: File | Blob, question?: string, signal?: AbortSignal): Promise<VisionOutcome> {
  const check = validateVisionFile(file);
  if (!check.ok) return { status: 'invalid_file', message: check.message ?? VISION_FILE_HELP };
  const q = question?.trim().slice(0, VISION_MAX_QUESTION_CHARS);
  const res = await apiUploadRaw<{ analysis?: unknown }>('/api/vision/analyze', file, {
    ...(q ? { headers: { 'X-Vision-Question': encodeURIComponent(q) } } : {}),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) return fromError(res.error);
  const analysis = res.data.analysis;
  if (typeof analysis !== 'string' || analysis.length === 0) {
    return { status: 'error', message: 'Image analysis failed. No description was produced. Please try again.' };
  }
  return { status: 'ok', analysis };
}
