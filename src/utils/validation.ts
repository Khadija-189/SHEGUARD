/** Shared, pure validators. Phone, name, coordinates and text-length helpers. */

const PHONE_PATTERN = /^\+?\d{7,15}$/;

/** Remove spaces and dashes (the only separators accepted in phone input). */
export function normalizePhone(phone: string): string {
  return phone.replace(/[\s-]/g, '');
}

/** True when the phone, after stripping spaces/dashes, is 7-15 digits with an optional leading "+". */
export function isValidPhone(phone: string): boolean {
  return PHONE_PATTERN.test(normalizePhone(phone));
}

/** True when the value contains at least one non-whitespace character. */
export function isNonEmpty(value: string): boolean {
  return value.trim().length > 0;
}

/** Alias for name validation: a name is valid when non-empty. */
export function isValidName(name: string): boolean {
  return isNonEmpty(name);
}

export function isValidLatitude(lat: number): boolean {
  return Number.isFinite(lat) && lat >= -90 && lat <= 90;
}

export function isValidLongitude(lng: number): boolean {
  return Number.isFinite(lng) && lng >= -180 && lng <= 180;
}

/** True when both coordinates are within valid bounds. */
export function isValidCoordinates(lat: number, lng: number): boolean {
  return isValidLatitude(lat) && isValidLongitude(lng);
}

/** Truncate text to at most maxLength characters. */
export function limitText(value: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}

/** True when the text length is within maxLength. */
export function isWithinLength(value: string, maxLength: number): boolean {
  return value.length <= maxLength;
}
