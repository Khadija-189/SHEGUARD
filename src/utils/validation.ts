/** Shared, pure validators. Phone, name, coordinates and text-length helpers. */

import { isValidPhone as sharedIsValidPhone, normalizePhone as sharedNormalizePhone } from '../shared/phone';
/** Canonical phone (E.164 "+92XXXXXXXXXX" for Pakistani numbers). Returns the trimmed input unchanged when it is not valid. */
export function normalizePhone(phone: string): string {
  return sharedNormalizePhone(phone) ?? phone.trim();
}
/** True for Pakistani formats (any digit script) and other international numbers of 7-15 digits. */
export function isValidPhone(phone: string): boolean {
  return sharedIsValidPhone(phone);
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
