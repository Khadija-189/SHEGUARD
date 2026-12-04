import { sql } from 'drizzle-orm';
import {
  foreignKey,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Case-insensitive text (requires the `citext` extension; created in the init migration). */
export const citext = customType<{ data: string }>({
  dataType() {
    return 'citext';
  },
});

/** Binary column used for AES-256-GCM ciphertext (`iv || ciphertext || authTag`). */
export const bytea = customType<{ data: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => tz('created_at').notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: citext('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('user'),
    emailVerifiedAt: tz('email_verified_at'),
    createdAt: createdAt(),
    suspendedAt: tz('suspended_at'),
    /** Name shown to guardians and in SOS messages ("SOS from <display_name>"). */
    displayName: text('display_name'),
    /** Optional phone the guardian page offers as "Call her". Only set when the user saves one in Settings. */
    phone: text('phone'),
  },
  (t) => [
    uniqueIndex('users_email_unique').on(t.email),
    check('users_display_name_len_check', sql`${t.displayName} is null or char_length(${t.displayName}) <= 60`),
    check('users_role_check', sql`${t.role} in ('user','admin','support')`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: tz('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId), index('sessions_expires_at_idx').on(t.expiresAt)],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: tz('expires_at').notNull(),
    usedAt: tz('used_at'),
  },
  (t) => [
    index('password_reset_tokens_user_id_idx').on(t.userId),
    index('password_reset_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

export const emailVerificationTokens = pgTable(
  'email_verification_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: tz('expires_at').notNull(),
    usedAt: tz('used_at'),
  },
  (t) => [
    index('email_verification_tokens_user_id_idx').on(t.userId),
    index('email_verification_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

export const trustedContacts = pgTable(
  'trusted_contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    isPrimary: boolean('is_primary').notNull().default(false),
    notifySos: boolean('notify_sos').notNull().default(true),
    notifyJourney: boolean('notify_journey').notNull().default(true),
    notifyCheckin: boolean('notify_checkin').notNull().default(true),
    verificationState: text('verification_state').notNull().default('unverified'),
    disabled: boolean('disabled').notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index('trusted_contacts_user_id_idx').on(t.userId),
    uniqueIndex('trusted_contacts_one_primary_idx').on(t.userId).where(sql`${t.isPrimary}`),
  ],
);

/** One active Contact_Verification code per contact (code stored only as a hash). */
export const contactVerificationCodes = pgTable(
  'contact_verification_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contactId: uuid('contact_id').notNull().references(() => trustedContacts.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: tz('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('contact_verification_codes_contact_idx').on(t.contactId),
    index('contact_verification_codes_user_id_idx').on(t.userId),
    check('contact_verification_codes_channel_check', sql`${t.channel} in ('sms','email')`),
  ],
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('conversations_user_id_idx').on(t.userId)],
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    contentEnc: bytea('content_enc').notNull(),
    source: text('source').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('messages_conversation_id_idx').on(t.conversationId),
    check('messages_source_check', sql`${t.source} in ('llm','local_demo')`),
  ],
);

export const aiMemory = pgTable(
  'ai_memory',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    contentEnc: bytea('content_enc').notNull(),
    approvedAt: tz('approved_at'),
    createdAt: createdAt(),
  },
  (t) => [index('ai_memory_user_id_idx').on(t.userId)],
);

export const cycleRecords = pgTable(
  'cycle_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    symptomsEnc: bytea('symptoms_enc'),
    notesEnc: bytea('notes_enc'),
  },
  (t) => [
    index('cycle_records_user_start_idx').on(t.userId, t.startDate),
    check('cycle_records_dates_check', sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
  ],
);

export const emergencyEvents = pgTable(
  'emergency_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    mode: text('mode').notNull(),
    locationConsent: boolean('location_consent').notNull().default(false),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    /** Encrypted prepared message text (AES-256-GCM). */
    messageEnc: bytea('message_enc'),
    /** Contacts the user selected for this event (ids of the user's own trusted_contacts). */
    contactIds: jsonb('contact_ids').notNull().default(sql`'[]'::jsonb`),
    /** 'active' | 'cancelled'; set by the user. */
    status: text('status').notNull().default('active'),
    /** Aggregate Delivery_Status. Only 'not_attempted' or 'prepared' can come from the client; the rest from provider callbacks. */
    deliveryStatus: text('delivery_status').notNull().default('not_attempted'),
    createdAt: createdAt(),
    /** When the user pressed SOS on the device, if different from createdAt (alert was queued offline). */
    occurredAt: tz('occurred_at'),
    accuracy: doublePrecision('accuracy'),
    /** Battery percentage reported by the device, 0-100. */
    battery: integer('battery'),
    locationUpdatedAt: tz('location_updated_at'),
    cancelledAt: tz('cancelled_at'),
    /** SHA-256 of the guardian live-page token; the token itself is derived, never stored. */
    alertTokenHash: text('alert_token_hash'),
    alertTokenExpiresAt: tz('alert_token_expires_at'),
  },
  (t) => [
    index('emergency_events_user_created_idx').on(t.userId, t.createdAt),
    uniqueIndex('emergency_events_alert_token_hash_unique').on(t.alertTokenHash),
    check('emergency_events_mode_check', sql`${t.mode} in ('real','test')`),
    check('emergency_events_status_check', sql`${t.status} in ('active','cancelled')`),
    check(
      'emergency_events_delivery_status_check',
      sql`${t.deliveryStatus} in ('not_attempted','prepared','sent_to_provider','delivered','failed','unknown')`,
    ),
    check('emergency_events_test_no_delivery_check', sql`${t.mode} <> 'test' or ${t.deliveryStatus} = 'not_attempted'`),
    check('emergency_events_coords_consent_check', sql`${t.locationConsent} or (${t.lat} is null and ${t.lng} is null)`),
  ],
);

export const journeys = pgTable(
  'journeys',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    startText: text('start_text').notNull(),
    destinationText: text('destination_text').notNull(),
    eta: tz('eta').notNull(),
    status: text('status').notNull().default('active'),
    /** User consent to share this journey with the selected contacts. */
    shareConsent: boolean('share_consent').notNull().default(false),
    checkInIntervalMinutes: integer('check_in_interval_minutes'),
    /** After this time without a confirmed check-in or arrival, the Check_In_Job treats the journey as missed. */
    missedCheckinDeadline: tz('missed_checkin_deadline'),
    arrivedAt: tz('arrived_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('journeys_user_status_idx').on(t.userId, t.status),
    check('journeys_status_check', sql`${t.status} in ('planned','active','completed','cancelled')`),
  ],
);
/** Trusted contacts selected for a journey (both sides owned by the same user; enforced in the API). */
export const journeyContacts = pgTable(
  'journey_contacts',
  {
    journeyId: uuid('journey_id').notNull().references(() => journeys.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => trustedContacts.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.journeyId, t.contactId] })],
);

export const checkIns = pgTable(
  'check_ins',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    journeyId: uuid('journey_id').notNull().references(() => journeys.id, { onDelete: 'cascade' }),
    dueAt: tz('due_at').notNull(),
    confirmedAt: tz('confirmed_at'),
    status: text('status').notNull().default('pending'),
    /** Why no notification was handed to the provider for a missed check-in (null when one was attempted). */
    missedNotifyReason: text('missed_notify_reason'),
  },
  (t) => [
    index('check_ins_status_due_idx').on(t.status, t.dueAt),
    check('check_ins_status_check', sql`${t.status} in ('pending','confirmed','missed')`),
  ],
);

/** A trusted person who opted in to receive Web Push SOS alerts through a single-use invite link. */
export const guardianLinks = pgTable(
  'guardian_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    trustedContactId: uuid('trusted_contact_id').references(() => trustedContacts.id, { onDelete: 'cascade' }),
    /** SHA-256 of the invite token; the token itself is never stored. */
    inviteTokenHash: text('invite_token_hash').notNull(),
    inviteExpiresAt: tz('invite_expires_at').notNull(),
    acceptedAt: tz('accepted_at'),
    guardianLabel: text('guardian_label'),
    /** First name shown on the invite page and in alerts. */
    ownerName: text('owner_name'),
    revokedAt: tz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('guardian_links_invite_token_hash_unique').on(t.inviteTokenHash),
    index('guardian_links_user_id_idx').on(t.userId),
  ],
);

/** One browser/device of a guardian. Endpoint and keys are encrypted at rest; the endpoint hash enforces uniqueness. */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    guardianLinkId: uuid('guardian_link_id').notNull().references(() => guardianLinks.id, { onDelete: 'cascade' }),
    endpointHash: text('endpoint_hash').notNull(),
    endpointEnc: bytea('endpoint_enc').notNull(),
    p256dhEnc: bytea('p256dh_enc').notNull(),
    authEnc: bytea('auth_enc').notNull(),
    /** SHA-256 of the per-subscription secret returned to the guardian at accept time. */
    secretHash: text('secret_hash').notNull(),
    userAgent: text('user_agent'),
    createdAt: createdAt(),
    lastSuccessAt: tz('last_success_at'),
    lastFailureAt: tz('last_failure_at'),
    failureCount: integer('failure_count').notNull().default(0),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_hash_unique').on(t.endpointHash),
    index('push_subscriptions_guardian_link_idx').on(t.guardianLinkId),
  ],
);

export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    emergencyEventId: uuid('emergency_event_id'),
    checkinId: uuid('checkin_id').references(() => checkIns.id, { onDelete: 'cascade' }),
    // Null for guardian (Web Push) deliveries, which are keyed by guardian_link_id instead.
    contactId: uuid('contact_id').references(() => trustedContacts.id, { onDelete: 'cascade' }),
    guardianLinkId: uuid('guardian_link_id').references(() => guardianLinks.id, { onDelete: 'cascade' }),
    /** 'sms' (Twilio) or 'push' (Web Push guardian alert). */
    channel: text('channel').notNull().default('sms'),
    providerMessageId: text('provider_message_id').notNull(),
    status: text('status').notNull(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    // Explicit name: the auto-generated one exceeds Postgres's 63-char identifier limit.
    foreignKey({
      name: 'notification_deliveries_emergency_event_fk',
      columns: [t.emergencyEventId],
      foreignColumns: [emergencyEvents.id],
    }).onDelete('cascade'),
    uniqueIndex('notification_deliveries_provider_message_id_unique').on(t.providerMessageId),
    index('notification_deliveries_emergency_event_idx').on(t.emergencyEventId),
    index('notification_deliveries_checkin_idx').on(t.checkinId),
  ],
);

export const incidents = pgTable(
  'incidents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    occurredAt: tz('occurred_at').notNull(),
    descriptionEnc: bytea('description_enc').notNull(),
    notesEnc: bytea('notes_enc'),
  },
  (t) => [index('incidents_user_occurred_idx').on(t.userId, t.occurredAt)],
);

export const attachments = pgTable(
  'attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    incidentId: uuid('incident_id').notNull().references(() => incidents.id, { onDelete: 'cascade' }),
    blobKey: text('blob_key').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    stripMetadata: boolean('strip_metadata').notNull().default(true),
  },
  (t) => [index('attachments_incident_id_idx').on(t.incidentId)],
);

export const resources = pgTable(
  'resources',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    category: text('category').notNull(),
    name: text('name').notNull(),
    contact: text('contact').notNull(),
    region: text('region').notNull(),
    source: text('source'),
    lastVerifiedAt: tz('last_verified_at'),
    verifiedBy: text('verified_by'),
  },
  (t) => [index('resources_category_region_idx').on(t.category, t.region)],
);

export const consentRecords = pgTable(
  'consent_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(),
    state: text('state').notNull(),
    policyVersion: text('policy_version').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('consent_records_user_purpose_created_unique').on(t.userId, t.purpose, t.createdAt),
    index('consent_records_user_purpose_idx').on(t.userId, t.purpose),
    check('consent_records_state_check', sql`${t.state} in ('granted','revoked')`),
  ],
);

/** Append-only: the application role must not be granted UPDATE/DELETE on this table. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    result: text('result').notNull(),
    metadata: jsonb('metadata'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_logs_actor_created_idx').on(t.actorId, t.createdAt)],
);

export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: createdAt(),
  },
  (t) => [index('support_tickets_user_id_idx').on(t.userId)],
);

export const plans = pgTable('plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  girlAiDailyLimit: integer('girl_ai_daily_limit').notNull(),
  maxContacts: integer('max_contacts').notNull(),
});

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    planId: uuid('plan_id').notNull().references(() => plans.id),
    startedAt: tz('started_at').notNull().defaultNow(),
  },
  (t) => [index('subscriptions_user_id_idx').on(t.userId)],
);

export const featureFlags = pgTable('feature_flags', {
  key: text('key').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  description: text('description').notNull().default(''),
});

export const usageCounters = pgTable(
  'usage_counters',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    counterKey: text('counter_key').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [uniqueIndex('usage_counters_user_key_day_unique').on(t.userId, t.counterKey, t.day)],
);

/**
 * First-party usage events, stored only for users whose latest `analytics` consent is granted.
 * Holds the event name and a UTC day bucket: no timestamps finer than a day, no payload, no IP.
 */
export const usageEvents = pgTable(
  'usage_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
  },
  (t) => [index('usage_events_name_day_idx').on(t.name, t.day), index('usage_events_user_id_idx').on(t.userId)],
);

/**
 * Token-bucket state for the Rate_Limiter. `key_hash` is sha256(route + client IP); no raw IPs are
 * stored. `allowed` records whether the most recent consume succeeded.
 */
export const rateLimits = pgTable(
  'rate_limits',
  {
    keyHash: text('key_hash').primaryKey(),
    tokens: doublePrecision('tokens').notNull(),
    allowed: boolean('allowed').notNull(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [index('rate_limits_updated_at_idx').on(t.updatedAt)],
);

/** One row per Check_In_Job run: when it ran, what it did and how it ended. */
export const cronRuns = pgTable(
  'cron_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    job: text('job').notNull(),
    startedAt: tz('started_at').notNull(),
    finishedAt: tz('finished_at'),
    outcome: text('outcome').notNull(),
    missedCount: integer('missed_count').notNull().default(0),
    notifiedCount: integer('notified_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    /** e.g. 'notification_not_configured' when check-ins were marked missed but nothing could be sent. */
    reason: text('reason'),
  },
  (t) => [
    index('cron_runs_job_started_idx').on(t.job, t.startedAt),
    check('cron_runs_outcome_check', sql`${t.outcome} in ('ok','error')`),
  ],
);
