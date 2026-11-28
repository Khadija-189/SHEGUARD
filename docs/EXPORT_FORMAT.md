# SHEGUARD export file format (`sheguard-export`, version 1)

One JSON format, defined once in `src/shared/exportFormat.ts` (zod schema) and used by:

| Producer / consumer | Where |
|---|---|
| Account export (server) | `GET /api/users/export` (`api/_lib/users/export.ts`) |
| Account import (server) | `POST /api/users/import` (`api/_lib/users/import.ts`) |
| Device export and import (IndexedDB, works signed out) | `src/services/accountTransfer.ts` |
| UI | Settings > "Export & import" (`src/components/common/DataTransferPanel.tsx`) |

## Top level

| Field | Meaning |
|---|---|
| `format` | Always `"sheguard-export"`. Files without it are rejected as foreign. |
| `formatVersion` | `1`. Any other value is rejected as unsupported. New fields are added without changing the version; a breaking change bumps it. |
| `source` | `"server"` (account data, server data model) or `"local"` (device data, under `local`). |
| `exportedAt` | ISO date-time. |
| `encryptedFields` | `"decrypted"` or `"excluded"` (server exports only): whether private text was readable when exporting. |
| `note` | Human-readable remark. |

Server files hold these arrays (all optional on import, max 2000 rows each): `trustedContacts`, `emergencyEvents`, `journeys`, `journeyContacts`, `checkIns`, `incidents`, `cycleRecords`, `aiMemory`, `conversations`, `messages`, `consentRecords` (purpose is one of `location_sharing`, `ai_memory`, `journey_sharing`, `analytics`, `image_analysis`, `cycle_sharing_with_ai`, `conversation_history`; defined once in `src/shared/consentPurposes.ts`), and informational `attachments` (metadata only). The server export also contains `account`, `notificationDeliveries`, `supportTickets`, `subscriptions` and `usageCounters`; these are ignored on import. Unknown fields are ignored.

Device files hold `local: { contacts, sosRecords, journeys, safePlaces, incidentReports }` in the shapes of `src/types`.

Ids in a file only link rows of that file together (for example a check-in to its journey). Importers never reuse them.

## Not included

Password hashes, session and reset tokens, PINs, the sync queue, and attachment file bytes (exports list attachment metadata only; files must be re-uploaded). Maximum file size: 2 MB.

## Import rules

- Only into an empty target: an account with no contacts, SOS events, journeys, incidents, cycle records, AI memory, conversations or consents (`409 account_not_empty`), or empty device stores. All or nothing.
- The whole file is validated first. Foreign, wrong-version or malformed files are rejected without any change.
- Account import: a device (`local`) file is not accepted. Device import: a server file is accepted for contacts and incidents only; other sections are counted and reported as not stored on the device.
- Safety normalisation on account import: contacts become `unverified`; provider delivery results are not imported; planned/active journeys become `cancelled` and lose pending check-ins and the missed-check-in deadline; consent history is never restored as granted: imported consent records are stored as `revoked` (original purpose, policy version and timestamp kept), so you must grant each consent again after an import.
- Rows whose private text was excluded from the file (`encryptedFields: "excluded"`) are skipped and reported.

## Round-trip guarantee (Property 8)

Export, import into a fresh account, export again: the two files are equivalent except for ids and foreign-key ids, contact `createdAt` and `verificationState`, `exportedAt`, the `account` block, and the normalisations above. This is tested in `server/usersImport.test.ts`. Device data is tested in `src/services/accountTransfer.test.ts` (ids differ).

## Encryption note

Imported private text is encrypted with AES-256-GCM using additional authenticated data `<table>.<column>:<userId>` (see `api/_lib/users/fieldAad.ts`). Handlers for conversations, memory and cycle records written later should use the same strings; export also falls back to no AAD for rows written without it.
