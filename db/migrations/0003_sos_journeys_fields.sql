ALTER TABLE "emergency_events" ADD COLUMN "message_enc" bytea;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "contact_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "delivery_status" text DEFAULT 'not_attempted' NOT NULL;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_status_check" CHECK ("emergency_events"."status" in ('active','cancelled'));--> statement-breakpoint
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_delivery_status_check" CHECK ("emergency_events"."delivery_status" in ('not_attempted','prepared','sent_to_provider','delivered','failed','unknown'));--> statement-breakpoint
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_test_no_delivery_check" CHECK ("emergency_events"."mode" <> 'test' or "emergency_events"."delivery_status" = 'not_attempted');--> statement-breakpoint
ALTER TABLE "emergency_events" ADD CONSTRAINT "emergency_events_coords_consent_check" CHECK ("emergency_events"."location_consent" or ("emergency_events"."lat" is null and "emergency_events"."lng" is null));--> statement-breakpoint
ALTER TABLE "journeys" ADD COLUMN "share_consent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "journeys" ADD COLUMN "check_in_interval_minutes" integer;--> statement-breakpoint
ALTER TABLE "journeys" ADD COLUMN "missed_checkin_deadline" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "journeys" ADD COLUMN "arrived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "journeys" ADD CONSTRAINT "journeys_status_check" CHECK ("journeys"."status" in ('planned','active','completed','cancelled'));--> statement-breakpoint
CREATE TABLE "journey_contacts" (
	"journey_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	CONSTRAINT "journey_contacts_journey_id_contact_id_pk" PRIMARY KEY("journey_id","contact_id")
);--> statement-breakpoint
ALTER TABLE "journey_contacts" ADD CONSTRAINT "journey_contacts_journey_id_journeys_id_fk" FOREIGN KEY ("journey_id") REFERENCES "public"."journeys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journey_contacts" ADD CONSTRAINT "journey_contacts_contact_id_trusted_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."trusted_contacts"("id") ON DELETE cascade ON UPDATE no action;
