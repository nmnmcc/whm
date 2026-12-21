CREATE TYPE "dispute_state" AS ENUM('answer', 'waits', 'won', 'lost');--> statement-breakpoint
CREATE TABLE "disputes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"gateway" text NOT NULL,
	"reference" text NOT NULL,
	"amount" bigint NOT NULL,
	"reason" text NOT NULL,
	"state" "dispute_state" NOT NULL,
	"due_by" timestamptz,
	"evidence" jsonb,
	"submitted_at" timestamptz,
	"strike_id" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "disputes_gateway_reference_unique" UNIQUE("gateway","reference"),
	CONSTRAINT "disputes_amount" CHECK ("amount" > 0)
);
--> statement-breakpoint
CREATE INDEX "disputes_customer_id_id_index" ON "disputes" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "disputes_transaction_id_index" ON "disputes" ("transaction_id");--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_transaction_id_transactions_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_strike_id_transactions_id_fkey" FOREIGN KEY ("strike_id") REFERENCES "transactions"("id");