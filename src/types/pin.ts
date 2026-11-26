export interface PinRecord {
  /** Also used as the object store key */
  kind: 'normal' | 'duress';
  /** base64 */
  salt: string;
  /** base64 */
  hash: string;
}
