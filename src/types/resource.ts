export type ServiceCategory =
  | 'police'
  | 'ambulance'
  | 'fire'
  | 'rescue'
  | 'hospital'
  | 'womenSupport';

export interface ServiceEntry {
  id: string;
  category: ServiceCategory;
  name: string;
  number: string;
  description: string;
  region: string;
  verificationStatus: 'verified' | 'unverified';
  lastVerifiedAt: string | null;
  mapLink?: string;
  website?: string;
  /** URL of the public source used to verify this entry. */
  source?: string;
}
