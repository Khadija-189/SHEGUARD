/**
 * SMS_Composer. Builds `sms:` links and hands messages to the OS (native SMS
 * app or Web Share sheet). Nothing is ever sent silently, and no function here
 * reports delivery (Req 9).
 */

export const NO_SILENT_SENDING_NOTICE =
  'A cellular network and a SIM are required. SHEGUARD sends no message silently: you review and send the message yourself in your SMS app.';

export const NO_CONTACT_SELECTED_MESSAGE =
  'Select at least one Trusted Contact before preparing an SMS.';

export const NO_DELIVERY_CLAIM_NOTICE =
  'Opening the SMS app or share sheet does not mean the message was sent or delivered.';

function isIosUserAgent(ua: string): boolean {
  return /iPad|iPhone|iPod/i.test(ua);
}

/**
 * Build `sms:{numbers}?body={encoded message}`. iOS uses `&body=` as the
 * separator; every other platform (and any unknown UA) uses `?body=`.
 */
export function buildSmsLink(
  numbers: string[],
  message: string,
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
): string {
  const separator = isIosUserAgent(userAgent) ? '&' : '?';
  return `sms:${numbers.join(',')}${separator}body=${encodeURIComponent(message)}`;
}

/** Open the native SMS app. The user reviews and sends the message. */
export function openSms(link: string): void {
  window.location.href = link;
}

export function canShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export type ShareResult = 'opened' | 'unsupported' | 'cancelled';

/**
 * Open the Web Share sheet with the prepared message. "opened" means the sheet
 * was shown, not that anything was sent.
 */
export async function shareMessage(message: string): Promise<ShareResult> {
  if (!canShare()) return 'unsupported';
  try {
    await navigator.share({ text: message });
    return 'opened';
  } catch {
    return 'cancelled';
  }
}
/**
 * True on phones and tablets that can open an `sms:` link. Desktop browsers (no touch, no mobile
 * user agent) have no SMS app, so callers show a "use your phone" note instead.
 */
export function isSmsCapableDevice(
  userAgent: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0,
): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return true;
  // iPadOS reports a Mac user agent but has a touch screen.
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}
