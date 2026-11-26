export interface TrustedContact {
  id: string;
  name: string;
  /** Normalized, 7-15 digits, optional leading + */
  phone: string;
  isPrimary: boolean;
  shareSelected: boolean;
  /** ISO timestamp */
  createdAt: string;
  updatedAt: string;
}
