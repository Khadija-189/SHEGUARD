export interface SafePlace {
  id: string;
  name: string;
  address: string;
  /** -90..90 */
  lat?: number;
  /** -180..180 */
  lng?: number;
}
