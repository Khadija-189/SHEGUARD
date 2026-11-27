CREATE TABLE "contact_verification_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contact_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_verification_codes_channel_check" CHECK ("contact_verification_codes"."channel" in ('sms','email'))
);
--> statement-breakpoint
ALTER TABLE "contact_verification_codes" ADD CONSTRAINT "contact_verification_codes_contact_id_trusted_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."trusted_contacts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_verification_codes" ADD CONSTRAINT "contact_verification_codes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_verification_codes_contact_idx" ON "contact_verification_codes" USING btree ("contact_id");--> statement-breakpoint
CREATE INDEX "contact_verification_codes_user_id_idx" ON "contact_verification_codes" USING btree ("user_id");
