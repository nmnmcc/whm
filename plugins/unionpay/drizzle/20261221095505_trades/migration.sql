CREATE SCHEMA "unionpay";
--> statement-breakpoint
CREATE TABLE "unionpay"."refunds" (
	"key" text PRIMARY KEY,
	"order_id" text NOT NULL,
	"txn_time" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unionpay"."trades" (
	"order_id" text PRIMARY KEY,
	"payable_id" uuid NOT NULL,
	"txn_time" text NOT NULL,
	"txn_amt" text NOT NULL,
	"biz_type" text NOT NULL,
	"channel_type" text NOT NULL,
	"back_url" text NOT NULL,
	"query_id" text UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trades_payable_id_index" ON "unionpay"."trades" ("payable_id");