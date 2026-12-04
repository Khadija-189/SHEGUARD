ALTER TABLE "emergency_events" ADD COLUMN "occurred_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "accuracy" double precision;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "battery" integer;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "location_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "alert_token_hash" text;--> statement-breakpoint
ALTER TABLE "emergency_events" ADD COLUMN "alert_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "display_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
CREATE UNIQUE INDEX "emergency_events_alert_token_hash_unique" ON "emergency_events" USING btree ("alert_token_hash");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_display_name_len_check" CHECK ("users"."display_name" is null or char_length("users"."display_name") <= 60);