import type { ServiceEntry } from '../types';

/**
 * Seed Services_Directory entries for Pakistan (Req 10.8).
 *
 * Only widely published public emergency numbers are included. Every entry
 * ships as "unverified" with no last-verified date, so the UI shows the
 * "confirm before relying on this number" label until a user verifies it.
 * Hospitals, specific organizations and addresses are intentionally absent:
 * they must be added by the user via Resource_Admin, not invented here.
 */
export const SEED_REGION = 'Pakistan';

export const PAKISTAN_SERVICES: ServiceEntry[] = [
  {
    id: 'seed-pk-police-15',
    category: 'police',
    name: 'Police Emergency',
    number: '15',
    description: 'National police emergency number. Confirm availability in your area.',
    region: 'Pakistan',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
  {
    id: 'seed-pk-rescue-1122',
    category: 'rescue',
    name: 'Rescue 1122',
    number: '1122',
    description: 'Emergency rescue service. Coverage differs by district; confirm regionally.',
    region: 'Pakistan',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
  {
    id: 'seed-pk-ambulance-115',
    category: 'ambulance',
    name: 'Edhi Ambulance',
    number: '115',
    description: 'Ambulance service run by the Edhi Foundation. Confirm coverage in your area.',
    region: 'Pakistan',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
  {
    id: 'seed-pk-fire-16',
    category: 'fire',
    name: 'Fire Brigade',
    number: '16',
    description: 'Fire brigade emergency number. Confirm availability in your city.',
    region: 'Pakistan',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
  {
    id: 'seed-pk-women-punjab-1043',
    category: 'womenSupport',
    name: 'Punjab Women Helpline',
    number: '1043',
    description: 'Helpline for women in Punjab province. Confirm before relying on it.',
    region: 'Punjab',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
];
