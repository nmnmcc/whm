ALTER TABLE "transactions" ADD COLUMN "restore_of" uuid;--> statement-breakpoint
DROP INDEX "transactions_reference_taken";--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_reference_taken" ON "transactions" ("gateway","reference") WHERE "strike_of" is null and "restore_of" is null and ("admin_id" is null or not "is_struck");--> statement-breakpoint
DROP INDEX "transactions_struck_once";--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_struck_once" ON "transactions" ("strike_of") WHERE not "is_struck";--> statement-breakpoint
CREATE INDEX "transactions_strike_of_index" ON "transactions" ("strike_of");--> statement-breakpoint
CREATE INDEX "transactions_restore_of_index" ON "transactions" ("restore_of");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_restore_of_transactions_id_fkey" FOREIGN KEY ("restore_of") REFERENCES "transactions"("id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_restore" CHECK ("restore_of" is null or "amount" > 0);--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_kind", ADD CONSTRAINT "transactions_kind" CHECK (num_nonnulls("refund_of", "strike_of", "restore_of") <= 1);