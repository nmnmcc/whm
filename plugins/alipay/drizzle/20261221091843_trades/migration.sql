CREATE SCHEMA "alipay";
--> statement-breakpoint
CREATE TABLE "alipay"."trades" (
	"number" text PRIMARY KEY,
	"payable" uuid NOT NULL,
	"amount" text NOT NULL,
	"expires" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trades_payable_index" ON "alipay"."trades" ("payable");