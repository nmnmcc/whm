ALTER TABLE "email_logs" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "totp_since" timestamptz;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "totp_since" timestamptz;--> statement-breakpoint
UPDATE "email_logs" SET "kind" = CASE
  WHEN "message" LIKE 'Staff%' THEN 'staff'
  WHEN "message" LIKE 'Domain%' THEN 'domain'
  WHEN "message" LIKE 'Ticket%' OR "message" = 'MailRefused' THEN 'support'
  WHEN "message" LIKE 'Service%' OR "message" IN ('OrderConfirmation', 'CancellationReceived') THEN 'product'
  WHEN "message" LIKE 'Invoice%' OR "message" LIKE 'Payment%' OR "message" IN ('ChargeImpossible', 'PayMethodEnding', 'CreditNoteIssued', 'DebitNoteIssued', 'QuoteDelivered', 'Statement', 'TaxIdUnknown') THEN 'invoice'
  WHEN "message" = 'CommissionPaid' THEN 'affiliate'
  ELSE 'general'
END;--> statement-breakpoint
UPDATE "users" SET "totp_since" = coalesce((SELECT max("created_at") FROM "activities" WHERE "actor_id" = "users"."id" AND "activity"->>'_tag' = 'TotpEnabled'), now()) WHERE "totp_secret" IS NOT NULL;--> statement-breakpoint
UPDATE "admins" SET "totp_since" = coalesce((SELECT max("created_at") FROM "activities" WHERE "actor_id" = "admins"."id" AND "activity"->>'_tag' = 'TotpEnabled'), now()) WHERE "totp_secret" IS NOT NULL;--> statement-breakpoint
SET CONSTRAINTS ALL IMMEDIATE;--> statement-breakpoint
ALTER TABLE "email_logs" ALTER COLUMN "kind" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_totp" CHECK (("totp_secret" is null) = ("totp_since" is null));--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_totp" CHECK (("totp_secret" is null) = ("totp_since" is null));
