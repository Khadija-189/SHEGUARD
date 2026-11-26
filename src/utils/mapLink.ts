/** Build a Google Maps link that opens the given coordinates. */
export function buildMapLink(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/** Build a map search link from a free-text address. */
export function buildAddressSearchLink(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}
