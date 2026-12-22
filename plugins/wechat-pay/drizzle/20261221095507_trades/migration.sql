CREATE SCHEMA "wechat_pay";
--> statement-breakpoint
CREATE TABLE "wechat_pay"."certificates" (
	"merchant_id" text,
	"serial" text,
	"certificate" text NOT NULL,
	CONSTRAINT "certificates_pkey" PRIMARY KEY("merchant_id","serial")
);
--> statement-breakpoint
CREATE TABLE "wechat_pay"."fetches" (
	"merchant_id" text PRIMARY KEY,
	"fetched_at" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wechat_pay"."trades" (
	"number" text PRIMARY KEY,
	"module" text NOT NULL,
	"payable_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"notify_url" text NOT NULL,
	"open" boolean DEFAULT true NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "trades_payable_id_index" ON "wechat_pay"."trades" ("payable_id");