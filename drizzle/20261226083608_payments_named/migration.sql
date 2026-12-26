CREATE TYPE "payment_starter" AS ENUM('customer', 'staff', 'wsctl');--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "started_by" "payment_starter";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "started_by" "payment_starter";--> statement-breakpoint
-- Who has a provider take what is owed is nothing that an invoice says.
CREATE OR REPLACE FUNCTION change_invoice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    moving CONSTANT text[] := '{customer_id,status,hold,transfer_until,due_on,paid_on,adjusted,paid,credit,gateway,replaced_by_id,reminders_sent,overdue_notices,charges_tried,charge_told,late_fee_added,is_final,payable,awaits_tax_id,started_by}'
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
END $$;--> statement-breakpoint
-- What was noted of money names it from now on.
UPDATE "activities" SET "activity" = "activity" || jsonb_build_object('transactionId', "found"."id")
  FROM (
    SELECT DISTINCT ON ("told"."id") "told"."id" AS "entry", "payment"."id"
      FROM "activities" AS "told" JOIN "transactions" AS "payment"
        ON "payment"."customer_id" = "told"."customer_id"
        AND "payment"."reference" = coalesce("told"."activity" ->> 'payment', "told"."activity" ->> 'reference')
        AND num_nonnulls("payment"."refund_of", "payment"."strike_of", "payment"."restore_of") = 0
      WHERE "told"."activity" ->> '_tag' IN ('PaymentReceived', 'PaymentRefunded', 'PaymentStruck', 'PaymentCredited',
        'MoneyReceived', 'MoneyPaidOut', 'MoneyReturned', 'MoneyStruck', 'TransactionEdited', 'RefundFailed', 'DisputeOpened')
        AND ("payment"."is_struck" OR "told"."activity" ->> '_tag' NOT IN ('PaymentStruck', 'MoneyStruck'))
      ORDER BY "told"."id", "payment"."created_at" <= "told"."created_at" DESC, "payment"."id" DESC
  ) AS "found"
  WHERE "found"."entry" = "activities"."id";--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || jsonb_build_object('transactionId', "disputes"."transaction_id")
  FROM "disputes"
  WHERE "activity" ->> '_tag' IN ('DisputeChanged', 'DisputeAnswered', 'DisputeAccepted')
    AND "disputes"."customer_id" = "activities"."customer_id" AND "disputes"."reference" = "activity" ->> 'reference';--> statement-breakpoint
UPDATE "activities" SET "activity" = "activity" || jsonb_build_object('byId', "found"."id")
  FROM (
    SELECT DISTINCT ON ("told"."id") "told"."id" AS "entry", "back"."id"
      FROM "activities" AS "told" JOIN "transactions" AS "back"
        ON "told"."activity" ->> 'transactionId' = CASE
          WHEN "told"."activity" ->> '_tag' IN ('PaymentRefunded', 'MoneyReturned') THEN "back"."refund_of"
          ELSE "back"."strike_of" END::text
      WHERE "told"."activity" ->> '_tag' IN ('PaymentRefunded', 'MoneyReturned', 'PaymentStruck', 'MoneyStruck')
      ORDER BY "told"."id", "back"."created_at" <= "told"."created_at" DESC, "back"."id" DESC
  ) AS "found"
  WHERE "found"."entry" = "activities"."id";--> statement-breakpoint
-- Of what the books do not have there is nothing to read.
DELETE FROM "activities"
  WHERE "activity" ->> '_tag' IN ('PaymentReceived', 'PaymentRefunded', 'PaymentStruck', 'PaymentCredited', 'MoneyReceived',
      'MoneyPaidOut', 'MoneyReturned', 'MoneyStruck', 'TransactionEdited', 'RefundFailed', 'DisputeOpened', 'DisputeChanged',
      'DisputeAnswered', 'DisputeAccepted')
    AND NOT ("activity" ? 'transactionId'
      AND ("activity" ? 'byId' OR "activity" ->> '_tag' NOT IN ('PaymentRefunded', 'MoneyReturned', 'PaymentStruck', 'MoneyStruck')));
