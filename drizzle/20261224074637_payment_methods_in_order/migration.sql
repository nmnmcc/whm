ALTER TYPE "daily_task" ADD VALUE 'tell_charge' BEFORE 'warn_card';--> statement-breakpoint
DROP INDEX "pay_methods_one_default";--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "charge_limit" bigint;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "charge_notice_days" integer;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "charges_next" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" ADD COLUMN "position" integer;--> statement-breakpoint
-- The one that was charged by itself comes first, and then the latest.
UPDATE "pay_methods" SET "position" = "arranged"."place" FROM (
    SELECT "id", row_number() OVER (PARTITION BY "customer_id" ORDER BY "is_default" DESC, "id" DESC) - 1 AS "place" FROM "pay_methods"
) AS "arranged" WHERE "arranged"."id" = "pay_methods"."id";--> statement-breakpoint
ALTER TABLE "pay_methods" ALTER COLUMN "position" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "charge_told" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_methods" DROP COLUMN "is_default";--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_charge_limit" CHECK ("charge_limit" > 0);--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_charge_notice" CHECK ("charge_notice_days" > 0);
--> statement-breakpoint
-- Whether a charge was announced changes after the invoice was issued.
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{customer_id,status,hold,transfer_until,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,overdue_notices,charges_tried,charge_told,late_fee_added,is_final,payable}'
        || CASE WHEN (OLD.past, NEW.past, OLD.status, NEW.status) = ('open', 'settled', 'unpaid', 'paid') THEN '{past}'::text[] ELSE '{}' END;
BEGIN
    IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (('draft', 'unpaid'), ('draft', 'cancelled'),
            ('unpaid', 'paid'), ('unpaid', 'cancelled'), ('paid', 'unpaid'), ('paid', 'refunded')) THEN
        PERFORM violates('invoices_transition', format('an invoice that is %s cannot become %s', OLD.status, NEW.status));
    END IF;
    IF OLD.proforma IS NOT NULL AND NEW.proforma IS DISTINCT FROM OLD.proforma THEN
        PERFORM violates('invoices_number_final', 'a proforma keeps its number');
    END IF;
    IF (OLD.is_final OR OLD.status NOT IN ('draft', 'unpaid')) AND to_jsonb(NEW) - moving IS DISTINCT FROM to_jsonb(OLD) - moving THEN
        PERFORM violates('invoices_final', 'what an invoice says cannot change once it is issued');
    END IF;
    RETURN NEW;
END $$;
