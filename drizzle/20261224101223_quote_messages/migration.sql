ALTER TYPE "queue_kind" ADD VALUE 'Quote' BEFORE 'Todo';--> statement-breakpoint
CREATE TABLE "quote_files" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"message_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"store_id" uuid
);
--> statement-breakpoint
CREATE TABLE "quote_messages" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"quote_id" uuid NOT NULL,
	"is_staff" boolean NOT NULL,
	"admin_id" uuid,
	"contact_id" uuid,
	"wish" jsonb,
	"message" text NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "purchase_order" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "steps" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "sent_at" timestamptz;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "sender_id" uuid;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "asked_at" timestamptz;--> statement-breakpoint
CREATE INDEX "quote_files_message_id_index" ON "quote_files" ("message_id");--> statement-breakpoint
CREATE INDEX "quote_files_store_id_index" ON "quote_files" ("store_id");--> statement-breakpoint
CREATE INDEX "quote_messages_quote_id_id_index" ON "quote_messages" ("quote_id","id");--> statement-breakpoint
CREATE INDEX "quotes_asked_at_index" ON "quotes" ("asked_at") WHERE "asked_at" is not null;--> statement-breakpoint
ALTER TABLE "quote_files" ADD CONSTRAINT "quote_files_message_id_quote_messages_id_fkey" FOREIGN KEY ("message_id") REFERENCES "quote_messages"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "quote_files" ADD CONSTRAINT "quote_files_store_id_stores_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id");--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_quote_id_quotes_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "quote_messages" ADD CONSTRAINT "quote_messages_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_sender_id_admins_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON quote_messages
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON quote_files
	FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- Nobody noted when a quote was sent. The day on which it was written is the closest to it.
UPDATE "quotes" SET "sent_at" = "created_at" WHERE "stage" <> 'draft';--> statement-breakpoint
-- What a document says cannot change once it is issued. None of them named an order of the customer, so this changes nothing.
ALTER TABLE "invoices" DISABLE TRIGGER "change";--> statement-breakpoint
UPDATE "invoices" SET "electronic" = "electronic" || '{"purchaseOrder": ""}' WHERE "electronic" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ENABLE TRIGGER "change";--> statement-breakpoint
ALTER TABLE "corrections" DISABLE TRIGGER "append_only";--> statement-breakpoint
UPDATE "corrections" SET "electronic" = "electronic" || '{"purchaseOrder": ""}' WHERE "electronic" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "corrections" ENABLE TRIGGER "append_only";
