import type { ServiceEntry } from '../types';

/**
 * Seed Services_Directory entries for Pakistan (Req 10.8).
 *
 * Only widely published public emergency numbers are included. Entries are
 * "verified" only when an authoritative public source was checked (see each
 * entry's `source`); everything else stays "unverified" with no date.
 * Hospitals, specific organizations and addresses are intentionally absent:
 * they must be added by the user via Resource_Admin, not invented here.
 */
export const SEED_REGION = 'Pakistan';

/** Bump when PAKISTAN_SERVICES changes; unedited seed rows in existing stores are refreshed. */
export const SEED_VERSION = 2;

const UN_WOMEN = 'https://asiapacific.unwomen.org/en/countries/pakistan/evaw-pakistan/emergency-contacts';
const VERIFIED_ON = '2026-11-29';

export const PAKISTAN_SERVICES: ServiceEntry[] = [
  {
    id: 'seed-pk-police-15',
    category: 'police',
    name: 'Police Emergency',
    number: '15',
    description: 'Police emergency number, listed for Karachi, Lahore, Islamabad, Peshawar, Quetta and Faisalabad.',
    region: 'Pakistan',
    verificationStatus: 'verified',
    lastVerifiedAt: VERIFIED_ON,
    source: UN_WOMEN,
  },
  {
    id: 'seed-pk-rescue-1122',
    category: 'rescue',
    name: 'Rescue 1122',
    number: '1122',
    description:
      'Emergency rescue service (including fire service) where Rescue 1122 operates; coverage differs by district.',
    region: 'Pakistan',
    verificationStatus: 'verified',
    lastVerifiedAt: VERIFIED_ON,
    source: 'https://www.rescue.gov.pk/',
  },
  {
    id: 'seed-pk-ambulance-115',
    category: 'ambulance',
    name: 'Edhi Ambulance',
    number: '115',
    description:
      'Ambulance service run by the Edhi Foundation, a non-governmental organization (not a government service). Listed for the six major cities above.',
    region: 'Pakistan',
    verificationStatus: 'verified',
    lastVerifiedAt: VERIFIED_ON,
    source: UN_WOMEN,
  },
  {
    id: 'seed-pk-fire-16',
    category: 'fire',
    name: 'Fire Brigade',
    number: '16',
    description:
      'Fire brigade number. Not verified against an authoritative source. In areas where Rescue 1122 operates, you can also call 1122 for fires.',
    region: 'Pakistan',
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
  },
  {
    id: 'seed-pk-women-punjab-1043',
    category: 'womenSupport',
    name: 'Punjab Women Helpline',
    number: '1043',
    description: 'Helpline for women in Punjab province only.',
    region: 'Punjab',
    verificationStatus: 'verified',
    lastVerifiedAt: VERIFIED_ON,
    source:
      'https://wdd.punjab.gov.pk/system/files/annual%20report%202023%20dated%2006-06-2024(1)%20-%20Copy.pdf',
  },
];

/** Seed content shipped before SEED_VERSION 2 (all unverified). Used to recognise unedited rows. */
export const LEGACY_SEED_ENTRIES: ServiceEntry[] = [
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
