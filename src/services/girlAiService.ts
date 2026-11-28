/**
 * Girl_AI service. This file currently holds language detection and safety
 * trigger checks (Req 11.4, 11.9-11.11). Reply routing is added separately.
 * Pure functions only: no logging and no storage of message content (Req 22.7).
 */

import { trackEvent } from './analyticsService';
import { ensureCsrfToken } from './apiClient';
import { detectTopic, pickReply, type CrisisServiceRef, type GirlAiTopic } from './localDemoReplies';
export type GirlAiLanguage = 'en' | 'ur' | 'ur-roman';

export interface SafetyFlags {
  danger: boolean;
  selfHarm: boolean;
  abuse: boolean;
}

// Arabic-script blocks used by Urdu.
const URDU_LETTER = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const LATIN_LETTER = /[A-Za-z]/g;

const ROMAN_URDU_WORDS = new Set([
  'hai', 'hain', 'nahi', 'nahin', 'main', 'mein', 'mujhe', 'mujh', 'meri', 'mera', 'mere',
  'aap', 'apna', 'apni', 'kya', 'kyun', 'kaise', 'kaisa', 'kaun', 'kab', 'kahan',
  'ho', 'hoon', 'tha', 'thi', 'raha', 'rahi', 'rahe', 'karo', 'karna', 'karni', 'karta',
  'karti', 'kar', 'ka', 'ki', 'ke', 'ko', 'se', 'par', 'pe', 'bhi', 'aur', 'lekin', 'magar',
  'bohat', 'bahut', 'zyada', 'thoda', 'acha', 'achha', 'theek', 'madad', 'dar', 'darr',
  'ghar', 'ammi', 'abbu', 'bhai', 'behan', 'shauhar', 'sasural', 'tang', 'pareshan',
  'mujhko', 'humein', 'hamare', 'unka', 'uski', 'uska', 'wo', 'woh', 'yeh', 'ye', 'is', 'us',
  'chahiye', 'chahti', 'sakti', 'sakta', 'sakte', 'batao', 'bataen', 'bataye', 'samajh',
  'zindagi', 'dukh', 'takleef', 'dard', 'masla', 'mushkil', 'kuch', 'koi', 'abhi', 'jaldi',
]);

/** Classify a message as English, Urdu script, or Roman Urdu. Never throws. */
export function detectLanguage(text: string): GirlAiLanguage {
  if (typeof text !== 'string' || text.length === 0) return 'en';

  const urduCount = (text.match(URDU_LETTER) ?? []).length;
  const latinCount = (text.match(LATIN_LETTER) ?? []).length;
  if (urduCount > 0 && urduCount >= latinCount) return 'ur';

  const tokens = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (tokens.length === 0) return 'en';
  const hits = tokens.filter((tok) => ROMAN_URDU_WORDS.has(tok)).length;
  if (hits >= 2 && hits / tokens.length >= 0.25) return 'ur-roman';
  if (hits >= 1 && tokens.length <= 2) return 'ur-roman';
  return 'en';
}

const DANGER_PATTERNS: RegExp[] = [
  /\b(in (immediate )?danger|not safe|unsafe right now|being (followed|chased|stalked|attacked)|someone is (following|chasing|attacking|breaking)|he is (here|outside)|going to (kill|hurt|attack) me|threatens? to kill|(has|have|with) a (knife|gun|weapon)|help me now|emergency)\b/i,
  /\b(mujhe|mujhko)\s+(khatra|bachao)\b|\b(khatre mein|khatray mein|meri jaan khatre|bachao|mera pichha kar|pichha kar raha|pichha kar rahi)\b/i,
  /(خطرے میں|بچاؤ|مجھے بچاؤ|پیچھا کر|جان کو خطرہ|مار دے گا|مار ڈالے)/,
];

const SELF_HARM_PATTERNS: RegExp[] = [
  /\b(kill myself|end my life|end it all|suicid(e|al)|want to die|wanna die|don'?t want to (live|be alive)|hurt myself|harm myself|self[- ]?harm|cut myself|better off dead)\b/i,
  /\b(khudkushi|khud kushi|marna chahti|marna chahta|mar jana chahti|jaan dena chahti|apni jaan le|khud ko nuqsan|khud ko hurt)\b/i,
  /(خودکشی|خود کشی|مرنا چاہتی|مرنا چاہتا|اپنی جان لے|خود کو نقصان)/,
];

const ABUSE_PATTERNS: RegExp[] = [
  /\b(abus(e|ed|es|ing|ive)|domestic violence|beats? me|beating me|hits? me|hitting me|hurts? me|molest(ed|s|ing)?|rape[ds]?|sexual(ly)? (assault|harass)\w*|forced me|blackmail(s|ed|ing)?|harass(es|ed|ing|ment)?|stalk(s|ed|ing|er)?|threatens? me|controls? me)\b/i,
  /\b(maarta|marta|maarti|marpeet|mar peet|zulm|zabardasti|blackmail|tang karta|tang karte|dhamki|dhamkiyan)\b/i,
  /(مارتا|مارپیٹ|تشدد|زبردستی|ظلم|دھمکی|بلیک میل|ہراساں)/,
];

/** Flag danger, self-harm, and abuse before any reply is generated. */
export function checkSafetyTriggers(text: string): SafetyFlags {
  const input = typeof text === 'string' ? text : '';
  const matches = (patterns: RegExp[]) => patterns.some((p) => p.test(input));
  return {
    danger: matches(DANGER_PATTERNS),
    selfHarm: matches(SELF_HARM_PATTERNS),
    abuse: matches(ABUSE_PATTERNS),
  };
}

/** Why the real AI was not used. Absent when it was used, or when a safety-flagged message got the vetted local reply. */
export type AiFallbackReason = 'not_configured' | 'unavailable' | 'rate_limited' | 'plan_limit';

export interface SendMessageResult {
  content: string;
  source: 'proxy' | 'local-demo';
  language: GirlAiLanguage;
  flags: SafetyFlags;
  fallbackReason?: AiFallbackReason;
  /** Seconds to wait, only with `rate_limited`. */
  retryAfterSeconds?: number;
  /** Set only when saving to the account was requested and the server answered. */
  saved?: boolean;
  conversationId?: string;
  /** Why a requested save did not happen (`not_signed_in`, `consent_not_granted`, `save_failed`). */
  saveReason?: string;
}
/** Account-saving request. The server saves only for a signed-in user who granted `conversation_history`. */
export interface SaveOptions {
  save: boolean;
  conversationId?: string;
}

export const AI_NOT_CONFIGURED_NOTE = 'AI not configured';
export const AI_UNAVAILABLE_NOTE = 'AI temporarily unavailable, using local demo';

/** The visible note explaining why a reply came from Local demo mode. Empty when there is nothing to explain. */
export const PLAN_LIMIT_NOTE = "You've reached today's Girl AI message limit for your plan. It resets at 00:00 UTC. Replies use local demo mode until then.";
export function fallbackNotice(reason: AiFallbackReason | undefined, retryAfterSeconds?: number): string {
  if (reason === 'plan_limit') return PLAN_LIMIT_NOTE;
  if (reason === 'not_configured') return AI_NOT_CONFIGURED_NOTE;
  if (reason === 'unavailable') return AI_UNAVAILABLE_NOTE;
  if (reason === 'rate_limited') {
    const n = Math.max(1, Math.ceil(retryAfterSeconds ?? 30));
    return `Rate limit reached, try again in ${n} second${n === 1 ? '' : 's'}`;
  }
  return '';
}

/** Maps a /api/chat error response to a fallback reason. Provider details never reach this code. */
export function reasonFromResponse(status: number, code: unknown): AiFallbackReason {
  if (code === 'ai_not_configured' || status === 503) return 'not_configured';
  if (code === 'plan_limit_reached') return 'plan_limit';
  if (code === 'ai_rate_limited' || code === 'rate_limited' || status === 429) return 'rate_limited';
  return 'unavailable'; // ai_unavailable, ai_timeout, 5xx, anything else
}
/** True when the Backend_Proxy reports configured credentials. Never throws. */
export async function isProxyAvailable(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return false;
    const body = (await res.json()) as { configured?: boolean };
    return body.configured === true;
  } catch {
    return false;
  }
}
/**
 * Route a message to the proxy, falling back to Local_Demo_Mode on any failure.
 * `crisisServices` must contain only verified entries (Req 11.10).
 */
export async function sendMessage(
  text: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }> = [],
  crisisServices: CrisisServiceRef[] = [],
  saveOpts?: SaveOptions,
): Promise<SendMessageResult> {
  trackEvent('girl_ai_message');
  const language = detectLanguage(text);
  const flags = checkSafetyTriggers(text);
  const local = (fallbackReason?: AiFallbackReason, retryAfterSeconds?: number): SendMessageResult => {
    const topic: GirlAiTopic = flags.selfHarm
      ? 'selfHarm'
      : flags.danger
        ? 'danger'
        : flags.abuse
          ? 'domesticViolence'
          : detectTopic(text);
    const r = pickReply(topic, language, crisisServices);
    return {
      content: r.content,
      source: 'local-demo',
      language,
      flags,
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  };
  // Safety-flagged messages always get the vetted local reply.
  if (flags.danger || flags.selfHarm || flags.abuse) return local();
  try {
    if (!(await isProxyAvailable())) return local('not_configured');
    const messages = [...history.slice(-49), { role: 'user' as const, content: text }].map((m) => ({
      role: m.role,
      content: m.content.slice(0, 2000),
    }));
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const body: Record<string, unknown> = { messages };
    if (saveOpts?.save) {
      body.save = true;
      if (saveOpts.conversationId) body.conversationId = saveOpts.conversationId;
      const token = await ensureCsrfToken();
      if (token) headers['x-csrf-token'] = token;
    }
    const res = await fetch('/api/chat', { method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body) });
    if (!res.ok) {
      let code: unknown;
      let retryBody: unknown;
      try {
        const b = (await res.json()) as { error?: unknown; retryAfterSeconds?: unknown };
        code = b.error;
        retryBody = b.retryAfterSeconds;
      } catch {
        // Non-JSON error body: classify by status only.
      }
      const reason = reasonFromResponse(res.status, code);
      if (reason !== 'rate_limited') return local(reason);
      const header = Number(res.headers?.get?.('Retry-After'));
      const secs = Number.isFinite(header) && header > 0 ? header : Number(retryBody);
      return local(reason, Number.isFinite(secs) && secs > 0 ? secs : 30);
    }
    const out = (await res.json()) as { reply?: string; saved?: boolean; conversationId?: string; reason?: string };
    if (typeof out.reply !== 'string' || out.reply.length === 0) return local('unavailable');
    return {
      content: out.reply,
      source: 'proxy',
      language,
      flags,
      ...(typeof out.saved === 'boolean' ? { saved: out.saved } : {}),
      ...(typeof out.conversationId === 'string' ? { conversationId: out.conversationId } : {}),
      ...(typeof out.reason === 'string' ? { saveReason: out.reason } : {}),
    };
  } catch {
    return local('unavailable');
  }
}
