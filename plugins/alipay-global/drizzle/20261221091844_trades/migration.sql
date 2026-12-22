CREATE SCHEMA "alipay_global";
--> statement-breakpoint
CREATE TABLE "alipay_global"."charges" (
	"payable" uuid,
	"units" bigint,
	"trade" text NOT NULL UNIQUE,
	CONSTRAINT "charges_pkey" PRIMARY KEY("payable","units")
);
--> statement-breakpoint
CREATE TABLE "alipay_global"."refunds" (
	"request" text PRIMARY KEY,
	"payment" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alipay_global"."trades" (
	"id" text PRIMARY KEY,
	"payable" uuid NOT NULL,
	"units" bigint NOT NULL,
	"currency" text NOT NULL,
	"expires" timestamptz NOT NULL,
	"charge" boolean NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trades_payable_index" ON "alipay_global"."trades" ("payable");--> statement-breakpoint
ALTER TABLE "alipay_global"."charges" ADD CONSTRAINT "charges_trade_trades_id_fkey" FOREIGN KEY ("trade") REFERENCES "alipay_global"."trades"("id");