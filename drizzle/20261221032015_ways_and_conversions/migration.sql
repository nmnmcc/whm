CREATE TABLE "conversions" (
	"customer_id" uuid NOT NULL,
	"payable_id" uuid,
	"gateway" text,
	"amount" bigint NOT NULL,
	"currency" text,
	"taken" bigint,
	"rate" double precision NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "conversions_pkey" PRIMARY KEY("payable_id","gateway","currency","taken"),
	CONSTRAINT "conversions_positive" CHECK ("amount" > 0 and "taken" > 0 and "rate" > 0)
);
--> statement-breakpoint
CREATE TABLE "ways" (
	"gateway" text PRIMARY KEY,
	"name" jsonb DEFAULT '{}' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"at_order" boolean DEFAULT true NOT NULL,
	"converts_to" text
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "taken_amount" bigint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "taken_currency" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "rate" double precision;--> statement-breakpoint
CREATE INDEX "conversions_customer_id_index" ON "conversions" ("customer_id");--> statement-breakpoint
ALTER TABLE "conversions" ADD CONSTRAINT "conversions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "conversions" ADD CONSTRAINT "conversions_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_taken_currency_currencies_code_fkey" FOREIGN KEY ("taken_currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "ways" ADD CONSTRAINT "ways_converts_to_currencies_code_fkey" FOREIGN KEY ("converts_to") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_taken" CHECK (("taken_amount" is null) = ("taken_currency" is null) and ("taken_amount" is null) = ("rate" is null)
        and ("taken_amount" is null or sign("taken_amount") = sign("amount") and "rate" > 0));