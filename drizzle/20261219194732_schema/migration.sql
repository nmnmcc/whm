CREATE TYPE "cycle" AS ENUM('free', 'onetime', 'monthly', 'quarterly', 'semiannually', 'annually', 'biennially', 'triennially');--> statement-breakpoint
CREATE TYPE "option_kind" AS ENUM('select', 'toggle', 'quantity');--> statement-breakpoint
CREATE TYPE "pay_type" AS ENUM('free', 'onetime', 'recurring');--> statement-breakpoint
CREATE TYPE "product_kind" AS ENUM('hosting', 'reseller', 'server', 'other');--> statement-breakpoint
CREATE TYPE "setup" AS ENUM('order', 'payment', 'accept', 'never');--> statement-breakpoint
CREATE TYPE "actor_kind" AS ENUM('system', 'admin', 'customer', 'gateway', 'mail');--> statement-breakpoint
CREATE TYPE "customer_status" AS ENUM('active', 'inactive', 'closed');--> statement-breakpoint
CREATE TYPE "token_purpose" AS ENUM('reset', 'verify', 'totp');--> statement-breakpoint
CREATE TYPE "cancel_kind" AS ENUM('immediate', 'end_of_period');--> statement-breakpoint
CREATE TYPE "domain_kind" AS ENUM('register', 'transfer');--> statement-breakpoint
CREATE TYPE "domain_status" AS ENUM('pending', 'pending_transfer', 'active', 'grace', 'expired', 'cancelled', 'transferred_away', 'fraud');--> statement-breakpoint
CREATE TYPE "invoice_item_kind" AS ENUM('service', 'setup', 'promo', 'addon', 'domain_register', 'domain_transfer', 'domain_renew', 'upgrade', 'late_fee', 'funds', 'manual');--> statement-breakpoint
CREATE TYPE "invoice_status" AS ENUM('draft', 'unpaid', 'paid', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "order_status" AS ENUM('pending', 'active', 'cancelled', 'fraud');--> statement-breakpoint
CREATE TYPE "quote_stage" AS ENUM('draft', 'delivered', 'accepted', 'lost');--> statement-breakpoint
CREATE TYPE "service_status" AS ENUM('pending', 'active', 'suspended', 'terminated', 'cancelled', 'fraud');--> statement-breakpoint
CREATE TYPE "issue_kind" AS ENUM('outage', 'maintenance', 'other');--> statement-breakpoint
CREATE TYPE "issue_status" AS ENUM('reported', 'investigating', 'in_progress', 'scheduled', 'resolved');--> statement-breakpoint
CREATE TYPE "priority" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "reply_author" AS ENUM('staff', 'customer', 'guest');--> statement-breakpoint
CREATE TYPE "ticket_status" AS ENUM('open', 'answered', 'customer_reply', 'on_hold', 'in_progress', 'closed');--> statement-breakpoint
CREATE TABLE "addon_products" (
	"addon_id" uuid,
	"product_id" uuid,
	CONSTRAINT "addon_products_pkey" PRIMARY KEY("addon_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "addons" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"description" jsonb DEFAULT '{}' NOT NULL,
	"taxable" boolean DEFAULT true NOT NULL,
	"retired" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "currencies" (
	"code" text PRIMARY KEY,
	"decimals" integer NOT NULL,
	"rate" double precision DEFAULT 1 NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "currencies_code" CHECK ("code" ~ '^[A-Z]{3}$'),
	CONSTRAINT "currencies_decimals" CHECK ("decimals" between 0 and 4),
	CONSTRAINT "currencies_rate" CHECK ("rate" > 0 and ("rate" = 1 or not "is_default"))
);
--> statement-breakpoint
CREATE TABLE "option_group_products" (
	"group_id" uuid,
	"product_id" uuid,
	CONSTRAINT "option_group_products_pkey" PRIMARY KEY("group_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "option_groups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"description" jsonb DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "option_values" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"option_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"module_value" text DEFAULT '' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "options" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"group_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"kind" "option_kind" NOT NULL,
	"minimum" integer DEFAULT 0 NOT NULL,
	"maximum" integer,
	"module_key" text DEFAULT '' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "options_quantities" CHECK ("minimum" >= 0 and ("maximum" is null or "maximum" >= "minimum"))
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"product_id" uuid,
	"addon_id" uuid,
	"value_id" uuid,
	"currency" text NOT NULL,
	"cycle" "cycle" NOT NULL,
	"price" bigint NOT NULL,
	"setup_fee" bigint NOT NULL,
	CONSTRAINT "prices_product_id_currency_cycle_unique" UNIQUE("product_id","currency","cycle"),
	CONSTRAINT "prices_addon_id_currency_cycle_unique" UNIQUE("addon_id","currency","cycle"),
	CONSTRAINT "prices_value_id_currency_cycle_unique" UNIQUE("value_id","currency","cycle"),
	CONSTRAINT "prices_owner" CHECK (num_nonnulls("product_id", "addon_id", "value_id") = 1),
	CONSTRAINT "prices_not_free" CHECK ("cycle" <> 'free'),
	CONSTRAINT "prices_not_negative" CHECK ("price" >= 0 and "setup_fee" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_groups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"slug" text NOT NULL CONSTRAINT "product_groups_slug_taken" UNIQUE,
	"headline" jsonb DEFAULT '{}' NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_upgrades" (
	"product_id" uuid,
	"upgrade_id" uuid,
	CONSTRAINT "product_upgrades_pkey" PRIMARY KEY("product_id","upgrade_id"),
	CONSTRAINT "product_upgrades_other" CHECK ("product_id" <> "upgrade_id")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"group_id" uuid NOT NULL,
	"name" jsonb NOT NULL,
	"slug" text NOT NULL CONSTRAINT "products_slug_taken" UNIQUE,
	"description" jsonb DEFAULT '{}' NOT NULL,
	"kind" "product_kind" NOT NULL,
	"module" text,
	"module_settings" jsonb DEFAULT '{}' NOT NULL,
	"server_group" text DEFAULT '' NOT NULL,
	"pay_type" "pay_type" NOT NULL,
	"setup" "setup" NOT NULL,
	"require_domain" boolean DEFAULT false NOT NULL,
	"stock" integer,
	"taxable" boolean DEFAULT true NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"retired" boolean DEFAULT false NOT NULL,
	"billing_day" integer,
	"charge_next_days" integer DEFAULT 0 NOT NULL,
	"welcome_template_id" uuid,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "products_in_stock" CHECK ("stock" >= 0),
	CONSTRAINT "products_billing_day" CHECK ("billing_day" between 1 and 31),
	CONSTRAINT "products_charge_next_days" CHECK ("charge_next_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "promotion_products" (
	"promotion_id" uuid,
	"product_id" uuid,
	CONSTRAINT "promotion_products_pkey" PRIMARY KEY("promotion_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "promotions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"code" text NOT NULL CONSTRAINT "promotions_code_taken" UNIQUE,
	"discount" jsonb NOT NULL,
	"currency" text GENERATED ALWAYS AS (discount ->> 'currency') STORED,
	"recurring" boolean DEFAULT false NOT NULL,
	"renewals" integer,
	"cycles" jsonb NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"max_uses" integer,
	"once_per_customer" boolean DEFAULT false NOT NULL,
	"new_customers_only" boolean DEFAULT false NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	CONSTRAINT "promotions_code_upper" CHECK ("code" = upper("code")),
	CONSTRAINT "promotions_dates" CHECK ("ends_on" >= "starts_on"),
	CONSTRAINT "promotions_limits" CHECK (coalesce("renewals" > 0, true) and coalesce("max_uses" > 0, true))
);
--> statement-breakpoint
CREATE TABLE "servers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"module" text NOT NULL,
	"hostname" text NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"port" integer,
	"verified" boolean DEFAULT true NOT NULL,
	"username" text NOT NULL,
	"secret" bytea NOT NULL,
	"nameservers" jsonb NOT NULL,
	"max_accounts" integer,
	"disabled" boolean DEFAULT false NOT NULL,
	"group_name" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "servers_port" CHECK ("port" between 1 and 65535),
	CONSTRAINT "servers_max_accounts" CHECK ("max_accounts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "tax_rules" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"level" integer NOT NULL,
	"name" jsonb NOT NULL,
	"country" text,
	"area" text,
	"rate" bigint NOT NULL,
	CONSTRAINT "tax_rules_level" CHECK ("level" in (1, 2)),
	CONSTRAINT "tax_rules_rate" CHECK ("rate" >= 0),
	CONSTRAINT "tax_rules_area_needs_country" CHECK ("area" is null or "country" is not null)
);
--> statement-breakpoint
CREATE TABLE "tld_prices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"tld" text NOT NULL,
	"currency" text NOT NULL,
	"years" integer NOT NULL,
	"register" bigint,
	"transfer" bigint,
	"renew" bigint,
	CONSTRAINT "tld_prices_tld_currency_years_unique" UNIQUE("tld","currency","years"),
	CONSTRAINT "tld_prices_years" CHECK ("years" between 1 and 10),
	CONSTRAINT "tld_prices_not_negative" CHECK (least("register", "transfer", "renew") >= 0)
);
--> statement-breakpoint
CREATE TABLE "tlds" (
	"tld" text PRIMARY KEY,
	"registrar" text,
	"auth_code_required" boolean DEFAULT true NOT NULL,
	"id_protection" boolean DEFAULT false NOT NULL,
	"grace_days" integer DEFAULT 0 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "tlds_grace_days" CHECK ("grace_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"actor" "actor_kind" NOT NULL,
	"actor_id" uuid,
	"contact_id" uuid,
	"customer_id" uuid,
	"activity" jsonb NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "activities_actor" CHECK (("actor_id" is not null) = ("actor" in ('admin', 'customer')))
);
--> statement-breakpoint
CREATE TABLE "contacts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"email" text NOT NULL CONSTRAINT "contacts_email_taken" UNIQUE,
	"can_sign_in" boolean NOT NULL,
	"password_hash" text,
	"totp_secret" bytea,
	"name" text NOT NULL,
	"phone" text,
	"language" text NOT NULL,
	"permissions" jsonb NOT NULL,
	"copies" jsonb NOT NULL,
	"last_login_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "contacts_email_lower" CHECK ("email" = lower("email")),
	CONSTRAINT "contacts_sign_in" CHECK ("can_sign_in" or num_nonnulls("password_hash", "totp_secret") = 0)
);
--> statement-breakpoint
CREATE TABLE "customer_groups" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "customer_groups_name_taken" UNIQUE,
	"discount" bigint NOT NULL,
	CONSTRAINT "customer_groups_discount" CHECK ("discount" between 0 and 100000)
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"group_id" uuid,
	"currency" text NOT NULL,
	"status" "customer_status" DEFAULT 'active'::"customer_status" NOT NULL,
	"email" text NOT NULL CONSTRAINT "customers_email_taken" UNIQUE,
	"password_hash" text,
	"totp_secret" bytea,
	"name" text NOT NULL,
	"company" text DEFAULT '' NOT NULL,
	"address" jsonb,
	"phone" text,
	"tax_id" text DEFAULT '' NOT NULL,
	"language" text NOT NULL,
	"time_zone" text,
	"credit" bigint DEFAULT 0 NOT NULL,
	"tax_exempt" boolean DEFAULT false NOT NULL,
	"late_fee_exempt" boolean DEFAULT false NOT NULL,
	"overdue_exempt" boolean DEFAULT false NOT NULL,
	"marketing" boolean DEFAULT false NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"verified_at" timestamptz,
	"last_login_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "customers_email_lower" CHECK ("email" = lower("email")),
	CONSTRAINT "customers_credit_covers" CHECK ("credit" >= 0)
);
--> statement-breakpoint
CREATE TABLE "email_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid,
	"is_own" boolean NOT NULL,
	"mail_id" uuid NOT NULL,
	"message" text NOT NULL,
	"recipient" text NOT NULL,
	"language" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"sent_at" timestamptz,
	"error" text,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "email_logs_once" UNIQUE("mail_id","recipient"),
	CONSTRAINT "email_logs_outcome" CHECK (("sent_at" is null) = ("error" is not null))
);
--> statement-breakpoint
CREATE TABLE "logins" (
	"email" text PRIMARY KEY
);
--> statement-breakpoint
CREATE TABLE "pay_methods" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"gateway" text NOT NULL,
	"token" text NOT NULL,
	"label" text NOT NULL,
	"expires" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "pay_methods_customer_id_gateway_token_unique" UNIQUE("customer_id","gateway","token")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"digest" bytea PRIMARY KEY,
	"admin_id" uuid,
	"customer_id" uuid,
	"contact_id" uuid,
	"ip" text NOT NULL,
	"created_at" timestamptz NOT NULL,
	"expires_at" timestamptz NOT NULL,
	CONSTRAINT "sessions_subject" CHECK (num_nonnulls("admin_id", "customer_id") > 0 and ("contact_id" is null or ("customer_id" is not null and "admin_id" is null)))
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"digest" bytea PRIMARY KEY,
	"purpose" "token_purpose" NOT NULL,
	"admin_id" uuid,
	"customer_id" uuid,
	"contact_id" uuid,
	"expires_at" timestamptz NOT NULL,
	CONSTRAINT "tokens_subject" CHECK (num_nonnulls("admin_id", "customer_id", "contact_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "affiliates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL CONSTRAINT "affiliates_one_per_customer" UNIQUE,
	"code" text NOT NULL UNIQUE,
	"commission" jsonb NOT NULL,
	"recurring" boolean NOT NULL,
	"visitors" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cancel_requests" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"service_id" uuid NOT NULL,
	"kind" "cancel_kind" NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commissions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"affiliate_id" uuid NOT NULL,
	"referral_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"matures_on" date NOT NULL,
	"reversed" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "commissions_referral_id_invoice_id_unique" UNIQUE("referral_id","invoice_id"),
	CONSTRAINT "commissions_amount" CHECK ("amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "credit_entries" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"invoice_id" uuid,
	"admin_id" uuid,
	"amount" bigint NOT NULL,
	"reason" jsonb NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "credit_entries_amount" CHECK ("amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "domains" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"order_id" uuid,
	"name" text NOT NULL,
	"extension" text GENERATED ALWAYS AS (substring(name from position('.' in name))) STORED,
	"registrar" text,
	"kind" "domain_kind" NOT NULL,
	"status" "domain_status" DEFAULT 'pending'::"domain_status" NOT NULL,
	"years" integer NOT NULL,
	"first_amount" bigint NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"registered_on" date NOT NULL,
	"expires_on" date,
	"next_due" date NOT NULL,
	"next_invoice" date NOT NULL,
	"auto_renew" boolean DEFAULT true NOT NULL,
	"id_protection" boolean DEFAULT false NOT NULL,
	"auth_code" bytea,
	"registrant" jsonb NOT NULL,
	"nameservers" jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"synced_at" timestamptz,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "domains_name_lower" CHECK ("name" = lower("name")),
	CONSTRAINT "domains_years" CHECK ("years" between 1 and 10),
	CONSTRAINT "domains_amounts" CHECK ("first_amount" >= 0 and "recurring_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "invoice_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"invoice_id" uuid NOT NULL,
	"kind" "invoice_item_kind" NOT NULL,
	"service_id" uuid,
	"service_addon_id" uuid,
	"domain_id" uuid,
	"upgrade_id" uuid,
	"description" text NOT NULL,
	"amount" bigint NOT NULL,
	"taxable" boolean NOT NULL,
	"period_start" date,
	"period_end" date,
	CONSTRAINT "invoice_items_service" CHECK (("service_id" is not null) = ("kind" in ('service', 'setup', 'promo'))),
	CONSTRAINT "invoice_items_addon" CHECK (("service_addon_id" is not null) = ("kind" = 'addon')),
	CONSTRAINT "invoice_items_domain" CHECK (("domain_id" is not null) = ("kind" in ('domain_register', 'domain_transfer', 'domain_renew'))),
	CONSTRAINT "invoice_items_upgrade" CHECK (("upgrade_id" is not null) = ("kind" = 'upgrade')),
	CONSTRAINT "invoice_items_funds" CHECK ("kind" <> 'funds' or (not "taxable" and "amount" > 0)),
	CONSTRAINT "invoice_items_period" CHECK (num_nonnulls("period_start", "period_end") <> 1 and coalesce("period_end" > "period_start", true))
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"owed" boolean NOT NULL,
	"order_id" uuid UNIQUE,
	"number" text CONSTRAINT "invoices_number_taken" UNIQUE,
	"status" "invoice_status" NOT NULL,
	"issued_on" date NOT NULL,
	"due_on" date NOT NULL,
	"paid_at" timestamptz,
	"language" text NOT NULL,
	"seller" jsonb NOT NULL,
	"buyer" jsonb NOT NULL,
	"subtotal" bigint NOT NULL,
	"tax1" bigint NOT NULL,
	"tax2" bigint NOT NULL,
	"total" bigint NOT NULL,
	"tax1_name" text NOT NULL,
	"tax2_name" text NOT NULL,
	"tax1_rate" bigint NOT NULL,
	"tax2_rate" bigint NOT NULL,
	"tax_compound" boolean NOT NULL,
	"tax_inclusive" boolean NOT NULL,
	"paid" bigint DEFAULT 0 NOT NULL,
	"credit" bigint DEFAULT 0 NOT NULL,
	"gateway" text,
	"notes" text DEFAULT '' NOT NULL,
	"reminders_sent" integer DEFAULT 0 NOT NULL,
	"charges_tried" integer DEFAULT 0 NOT NULL,
	"late_fee_added" boolean DEFAULT false NOT NULL,
	"waived" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_total" CHECK ("total" >= 0 and "total" = "subtotal" + "tax1" + "tax2"),
	CONSTRAINT "invoices_paid" CHECK ("paid" >= 0 and "paid" + "credit" >= 0),
	CONSTRAINT "invoices_numbered" CHECK ("number" is not null or "status" in ('draft', 'cancelled')),
	CONSTRAINT "invoices_paid_at" CHECK (("paid_at" is not null) = ("status" in ('paid', 'refunded'))),
	CONSTRAINT "invoices_waived" CHECK (not "waived" or "status" = 'cancelled')
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"promotion_id" uuid,
	"number" text NOT NULL UNIQUE,
	"status" "order_status" DEFAULT 'pending'::"order_status" NOT NULL,
	"total" bigint NOT NULL,
	"placed_on" date NOT NULL,
	"ip" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"affiliate_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"reference" text,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "payouts_amount" CHECK ("amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "quote_items" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"quote_id" uuid NOT NULL,
	"description" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price" bigint NOT NULL,
	"discount" bigint NOT NULL,
	"taxable" boolean NOT NULL,
	CONSTRAINT "quote_items_quantity" CHECK ("quantity" > 0),
	CONSTRAINT "quote_items_discount" CHECK ("discount" between 0 and 100000)
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid,
	"prospect" jsonb,
	"currency" text,
	"invoice_id" uuid UNIQUE,
	"number" text NOT NULL UNIQUE,
	"subject" text NOT NULL,
	"stage" "quote_stage" DEFAULT 'draft'::"quote_stage" NOT NULL,
	"valid_until" date NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "quotes_invoice" CHECK (("invoice_id" is not null) = ("stage" = 'accepted')),
	CONSTRAINT "quotes_recipient" CHECK (("customer_id" is null) = ("prospect" is not null) and ("customer_id" is null) = ("currency" is not null))
);
--> statement-breakpoint
CREATE TABLE "referrals" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"affiliate_id" uuid NOT NULL,
	"service_id" uuid NOT NULL UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_addons" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"service_id" uuid NOT NULL,
	"addon_id" uuid NOT NULL,
	"order_id" uuid,
	"name" jsonb NOT NULL,
	"status" "service_status" DEFAULT 'pending'::"service_status" NOT NULL,
	"cycle" "cycle" NOT NULL,
	"first_amount" bigint NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"taxable" boolean NOT NULL,
	"anchor_day" integer NOT NULL,
	"registered_on" date NOT NULL,
	"next_due" date,
	"next_invoice" date,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "service_addons_amounts" CHECK ("first_amount" >= 0 and "recurring_amount" >= 0),
	CONSTRAINT "service_addons_anchor_day" CHECK ("anchor_day" between 1 and 31),
	CONSTRAINT "service_addons_due" CHECK (("next_due" is not null) = ("cycle" not in ('free', 'onetime')) and ("next_invoice" is not null) = ("cycle" not in ('free', 'onetime')))
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"customer_id" uuid NOT NULL,
	"order_id" uuid,
	"product_id" uuid NOT NULL,
	"server_id" uuid,
	"promotion_id" uuid,
	"status" "service_status" DEFAULT 'pending'::"service_status" NOT NULL,
	"domain" text,
	"username" text DEFAULT '' NOT NULL,
	"password" bytea,
	"ip" text DEFAULT '' NOT NULL,
	"cycle" "cycle" NOT NULL,
	"first_amount" bigint NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"anchor_day" integer NOT NULL,
	"registered_on" date NOT NULL,
	"next_due" date,
	"next_invoice" date,
	"terminated_on" date,
	"suspension" jsonb,
	"overdue_exempt" boolean DEFAULT false NOT NULL,
	"choices" jsonb NOT NULL,
	"module_data" jsonb DEFAULT '{}' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "services_amounts" CHECK ("first_amount" >= 0 and "recurring_amount" >= 0),
	CONSTRAINT "services_anchor_day" CHECK ("anchor_day" between 1 and 31),
	CONSTRAINT "services_due" CHECK (("next_due" is not null) = ("cycle" not in ('free', 'onetime')) and ("next_invoice" is not null) = ("cycle" not in ('free', 'onetime')))
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"invoice_id" uuid NOT NULL,
	"gateway" text NOT NULL,
	"reference" text NOT NULL,
	"amount" bigint NOT NULL,
	"fee" bigint DEFAULT 0 NOT NULL,
	"refund_of" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_reference_taken" UNIQUE("gateway","reference"),
	CONSTRAINT "transactions_amount" CHECK (case when "refund_of" is null then "amount" > 0 else "amount" < 0 end)
);
--> statement-breakpoint
CREATE TABLE "upgrades" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"service_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"cycle" "cycle" NOT NULL,
	"choices" jsonb NOT NULL,
	"recurring_amount" bigint NOT NULL,
	"anchor_day" integer NOT NULL,
	"applied" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_departments" (
	"admin_id" uuid,
	"department_id" uuid,
	CONSTRAINT "admin_departments_pkey" PRIMARY KEY("admin_id","department_id")
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"published_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "articles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"category_id" uuid NOT NULL,
	"title" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"searchable" text NOT NULL,
	"views" bigint DEFAULT 0 NOT NULL,
	"useful" bigint DEFAULT 0 NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"updated_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attachments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"reply_id" uuid NOT NULL,
	"name" text NOT NULL,
	"size" bigint NOT NULL,
	"stored_as" text NOT NULL UNIQUE,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "canned_replies" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL,
	"message" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"parent_id" uuid,
	"name" jsonb NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" jsonb NOT NULL,
	"email" text,
	"description" jsonb DEFAULT '{}' NOT NULL,
	"customers_only" boolean DEFAULT true NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "departments_email_lower" CHECK ("email" = lower("email"))
);
--> statement-breakpoint
CREATE TABLE "network_issues" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"title" jsonb NOT NULL,
	"body" jsonb NOT NULL,
	"kind" "issue_kind" NOT NULL,
	"server_id" uuid,
	"priority" "priority" NOT NULL,
	"status" "issue_status" NOT NULL,
	"starts_at" timestamptz NOT NULL,
	"ends_at" timestamptz
);
--> statement-breakpoint
CREATE TABLE "ticket_replies" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"ticket_id" uuid NOT NULL,
	"author" "reply_author" NOT NULL,
	"admin_id" uuid,
	"contact_id" uuid,
	"sender" text,
	"message" text NOT NULL,
	"internal" boolean DEFAULT false NOT NULL,
	"rating" integer,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_replies_author" CHECK (case "author"
        when 'staff' then num_nonnulls("contact_id", "sender") = 0
        when 'customer' then num_nonnulls("admin_id", "sender") = 0
        else num_nonnulls("admin_id", "contact_id") = 0 end),
	CONSTRAINT "ticket_replies_internal" CHECK (not "internal" or "author" = 'staff'),
	CONSTRAINT "ticket_replies_rating" CHECK ("rating" is null or ("author" = 'staff' and "rating" between 1 and 5))
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"number" text NOT NULL UNIQUE,
	"access_key" text,
	"department_id" uuid NOT NULL,
	"customer_id" uuid,
	"contact_id" uuid,
	"service_id" uuid,
	"assignee_id" uuid,
	"guest_name" text,
	"guest_email" text,
	"copies" jsonb NOT NULL,
	"language" text NOT NULL,
	"subject" text NOT NULL,
	"status" "ticket_status" DEFAULT 'open'::"ticket_status" NOT NULL,
	"priority" "priority" DEFAULT 'medium'::"priority" NOT NULL,
	"flagged" boolean DEFAULT false NOT NULL,
	"last_reply_at" timestamptz NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_requester" CHECK (case when "customer_id" is null
        then num_nulls("guest_name", "guest_email", "access_key") = 0 and num_nonnulls("contact_id", "service_id") = 0
        else num_nonnulls("guest_name", "guest_email", "access_key") = 0 end)
);
--> statement-breakpoint
CREATE TABLE "admins" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"role_id" uuid NOT NULL,
	"email" text NOT NULL CONSTRAINT "admins_email_taken" UNIQUE,
	"name" text NOT NULL,
	"password_hash" text,
	"totp_secret" bytea,
	"language" text NOT NULL,
	"time_zone" text,
	"disabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_login_at" timestamptz,
	CONSTRAINT "admins_email_lower" CHECK ("email" = lower("email"))
);
--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"admin_id" uuid NOT NULL,
	"digest" bytea NOT NULL CONSTRAINT "api_keys_digest_taken" UNIQUE,
	"description" text NOT NULL,
	"networks" jsonb NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL,
	"last_used_at" timestamptz
);
--> statement-breakpoint
CREATE TABLE "counters" (
	"name" text PRIMARY KEY,
	"last" bigint DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_templates" (
	"message" text PRIMARY KEY,
	"drafts" jsonb DEFAULT '{}' NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "failures" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"job" jsonb NOT NULL,
	"subject" text NOT NULL,
	"trouble" jsonb NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leases" (
	"subject" text PRIMARY KEY,
	"holder" uuid NOT NULL,
	"until" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE TABLE "module_logs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"module" text NOT NULL,
	"action" text NOT NULL,
	"request" text NOT NULL,
	"response" text NOT NULL,
	"failed" boolean NOT NULL,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "roles_name_taken" UNIQUE,
	"permissions" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "welcome_templates" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL CONSTRAINT "welcome_templates_name_taken" UNIQUE,
	"drafts" jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX "addon_products_product_id_index" ON "addon_products" ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "currencies_one_default" ON "currencies" ("is_default") WHERE "is_default";--> statement-breakpoint
CREATE INDEX "option_group_products_product_id_index" ON "option_group_products" ("product_id");--> statement-breakpoint
CREATE INDEX "option_values_option_id_index" ON "option_values" ("option_id");--> statement-breakpoint
CREATE INDEX "options_group_id_index" ON "options" ("group_id");--> statement-breakpoint
CREATE INDEX "products_group_id_index" ON "products" ("group_id");--> statement-breakpoint
CREATE INDEX "servers_module_index" ON "servers" ("module");--> statement-breakpoint
CREATE UNIQUE INDEX "tax_rules_region_taken" ON "tax_rules" ("level",coalesce("country", ''),lower(coalesce("area", '')));--> statement-breakpoint
CREATE INDEX "activities_customer_id_id_index" ON "activities" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "activities_actor_id_id_index" ON "activities" ("actor_id","id");--> statement-breakpoint
CREATE INDEX "activities_created_at_index" ON "activities" ("created_at");--> statement-breakpoint
CREATE INDEX "contacts_customer_id_index" ON "contacts" ("customer_id");--> statement-breakpoint
CREATE INDEX "customers_group_id_index" ON "customers" ("group_id");--> statement-breakpoint
CREATE INDEX "email_logs_customer_id_id_index" ON "email_logs" ("customer_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "pay_methods_one_default" ON "pay_methods" ("customer_id") WHERE "is_default";--> statement-breakpoint
CREATE INDEX "sessions_expires_at_index" ON "sessions" ("expires_at");--> statement-breakpoint
CREATE INDEX "sessions_admin_id_index" ON "sessions" ("admin_id");--> statement-breakpoint
CREATE INDEX "sessions_customer_id_index" ON "sessions" ("customer_id");--> statement-breakpoint
CREATE INDEX "sessions_contact_id_index" ON "sessions" ("contact_id");--> statement-breakpoint
CREATE INDEX "tokens_expires_at_index" ON "tokens" ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "cancel_requests_one_open" ON "cancel_requests" ("service_id") WHERE not "done";--> statement-breakpoint
CREATE INDEX "commissions_affiliate_id_index" ON "commissions" ("affiliate_id");--> statement-breakpoint
CREATE INDEX "credit_entries_customer_id_id_index" ON "credit_entries" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "credit_entries_invoice_id_index" ON "credit_entries" ("invoice_id");--> statement-breakpoint
CREATE INDEX "domains_customer_id_index" ON "domains" ("customer_id");--> statement-breakpoint
CREATE INDEX "domains_order_id_index" ON "domains" ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "domains_name_taken" ON "domains" ("name") WHERE "status" in ('pending', 'pending_transfer', 'active', 'grace');--> statement-breakpoint
CREATE INDEX "domains_next_invoice" ON "domains" ("next_invoice") WHERE "status" in ('active', 'grace');--> statement-breakpoint
CREATE INDEX "invoice_items_invoice_id_index" ON "invoice_items" ("invoice_id");--> statement-breakpoint
CREATE INDEX "invoice_items_service_id_period_start_index" ON "invoice_items" ("service_id","period_start");--> statement-breakpoint
CREATE INDEX "invoice_items_service_addon_id_period_start_index" ON "invoice_items" ("service_addon_id","period_start");--> statement-breakpoint
CREATE INDEX "invoice_items_domain_id_period_start_index" ON "invoice_items" ("domain_id","period_start");--> statement-breakpoint
CREATE INDEX "invoice_items_upgrade_id_index" ON "invoice_items" ("upgrade_id");--> statement-breakpoint
CREATE INDEX "invoices_customer_id_id_index" ON "invoices" ("customer_id","id");--> statement-breakpoint
CREATE INDEX "invoices_due" ON "invoices" ("due_on") WHERE "status" = 'unpaid';--> statement-breakpoint
CREATE INDEX "orders_customer_id_index" ON "orders" ("customer_id");--> statement-breakpoint
CREATE INDEX "orders_promotion_id_index" ON "orders" ("promotion_id");--> statement-breakpoint
CREATE INDEX "orders_pending" ON "orders" ("id") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "payouts_affiliate_id_index" ON "payouts" ("affiliate_id");--> statement-breakpoint
CREATE INDEX "quote_items_quote_id_index" ON "quote_items" ("quote_id");--> statement-breakpoint
CREATE INDEX "quotes_customer_id_index" ON "quotes" ("customer_id");--> statement-breakpoint
CREATE INDEX "referrals_affiliate_id_index" ON "referrals" ("affiliate_id");--> statement-breakpoint
CREATE INDEX "service_addons_service_id_index" ON "service_addons" ("service_id");--> statement-breakpoint
CREATE INDEX "service_addons_addon_id_index" ON "service_addons" ("addon_id");--> statement-breakpoint
CREATE INDEX "service_addons_order_id_index" ON "service_addons" ("order_id");--> statement-breakpoint
CREATE INDEX "service_addons_next_invoice" ON "service_addons" ("next_invoice") WHERE "status" in ('active', 'suspended');--> statement-breakpoint
CREATE INDEX "services_customer_id_index" ON "services" ("customer_id");--> statement-breakpoint
CREATE INDEX "services_order_id_index" ON "services" ("order_id");--> statement-breakpoint
CREATE INDEX "services_product_id_index" ON "services" ("product_id");--> statement-breakpoint
CREATE INDEX "services_server_id_index" ON "services" ("server_id");--> statement-breakpoint
CREATE INDEX "services_choices" ON "services" USING gin ("choices" jsonb_path_ops);--> statement-breakpoint
CREATE INDEX "services_next_invoice" ON "services" ("next_invoice") WHERE "status" in ('active', 'suspended');--> statement-breakpoint
CREATE INDEX "services_next_due" ON "services" ("next_due") WHERE "status" in ('active', 'suspended');--> statement-breakpoint
CREATE INDEX "transactions_invoice_id_index" ON "transactions" ("invoice_id");--> statement-breakpoint
CREATE INDEX "transactions_refund_of_index" ON "transactions" ("refund_of");--> statement-breakpoint
CREATE INDEX "transactions_created_at_index" ON "transactions" ("created_at");--> statement-breakpoint
CREATE INDEX "upgrades_service_id_index" ON "upgrades" ("service_id");--> statement-breakpoint
CREATE INDEX "articles_category_id_index" ON "articles" ("category_id");--> statement-breakpoint
CREATE INDEX "attachments_reply_id_index" ON "attachments" ("reply_id");--> statement-breakpoint
CREATE INDEX "categories_parent_id_index" ON "categories" ("parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "departments_email_taken" ON "departments" ("email");--> statement-breakpoint
CREATE INDEX "ticket_replies_ticket_id_id_index" ON "ticket_replies" ("ticket_id","id");--> statement-breakpoint
CREATE INDEX "tickets_customer_id_last_reply_at_index" ON "tickets" ("customer_id","last_reply_at");--> statement-breakpoint
CREATE INDEX "tickets_guest_email_index" ON "tickets" ("guest_email");--> statement-breakpoint
CREATE INDEX "tickets_open" ON "tickets" ("status","last_reply_at") WHERE "status" <> 'closed';--> statement-breakpoint
ALTER TABLE "addon_products" ADD CONSTRAINT "addon_products_addon_id_addons_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "addons"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "addon_products" ADD CONSTRAINT "addon_products_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "option_group_products" ADD CONSTRAINT "option_group_products_group_id_option_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "option_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "option_group_products" ADD CONSTRAINT "option_group_products_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "option_values" ADD CONSTRAINT "option_values_option_id_options_id_fkey" FOREIGN KEY ("option_id") REFERENCES "options"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "options" ADD CONSTRAINT "options_group_id_option_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "option_groups"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_addon_id_addons_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "addons"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_value_id_option_values_id_fkey" FOREIGN KEY ("value_id") REFERENCES "option_values"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "product_upgrades" ADD CONSTRAINT "product_upgrades_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_upgrades" ADD CONSTRAINT "product_upgrades_upgrade_id_products_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "products"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_group_id_product_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "product_groups"("id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_welcome_template_id_welcome_templates_id_fkey" FOREIGN KEY ("welcome_template_id") REFERENCES "welcome_templates"("id");--> statement-breakpoint
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_promotions_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "tld_prices" ADD CONSTRAINT "tld_prices_tld_tlds_tld_fkey" FOREIGN KEY ("tld") REFERENCES "tlds"("tld") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tld_prices" ADD CONSTRAINT "tld_prices_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_group_id_customer_groups_id_fkey" FOREIGN KEY ("group_id") REFERENCES "customer_groups"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD CONSTRAINT "pay_methods_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "affiliates" ADD CONSTRAINT "affiliates_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "cancel_requests" ADD CONSTRAINT "cancel_requests_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_affiliate_id_affiliates_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_referral_id_referrals_id_fkey" FOREIGN KEY ("referral_id") REFERENCES "referrals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "domains" ADD CONSTRAINT "domains_extension_tlds_tld_fkey" FOREIGN KEY ("extension") REFERENCES "tlds"("tld");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_service_addon_id_service_addons_id_fkey" FOREIGN KEY ("service_addon_id") REFERENCES "service_addons"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_domain_id_domains_id_fkey" FOREIGN KEY ("domain_id") REFERENCES "domains"("id");--> statement-breakpoint
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_upgrade_id_upgrades_id_fkey" FOREIGN KEY ("upgrade_id") REFERENCES "upgrades"("id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_promotion_id_promotions_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id");--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_affiliate_id_affiliates_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_quote_id_quotes_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code");--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_affiliate_id_affiliates_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliates"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "service_addons" ADD CONSTRAINT "service_addons_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "service_addons" ADD CONSTRAINT "service_addons_addon_id_addons_id_fkey" FOREIGN KEY ("addon_id") REFERENCES "addons"("id");--> statement-breakpoint
ALTER TABLE "service_addons" ADD CONSTRAINT "service_addons_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_order_id_orders_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id");--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "services_promotion_id_promotions_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_invoice_id_invoices_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_refund_of_transactions_id_fkey" FOREIGN KEY ("refund_of") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "upgrades" ADD CONSTRAINT "upgrades_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "upgrades" ADD CONSTRAINT "upgrades_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id");--> statement-breakpoint
ALTER TABLE "admin_departments" ADD CONSTRAINT "admin_departments_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "admin_departments" ADD CONSTRAINT "admin_departments_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "articles" ADD CONSTRAINT "articles_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_reply_id_ticket_replies_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "ticket_replies"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "network_issues" ADD CONSTRAINT "network_issues_server_id_servers_id_fkey" FOREIGN KEY ("server_id") REFERENCES "servers"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD CONSTRAINT "ticket_replies_ticket_id_tickets_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD CONSTRAINT "ticket_replies_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ticket_replies" ADD CONSTRAINT "ticket_replies_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_customer_id_customers_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_contact_id_contacts_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contacts"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_service_id_services_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assignee_id_admins_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "admins"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "admins" ADD CONSTRAINT "admins_role_id_roles_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id");--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_admin_id_admins_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE;