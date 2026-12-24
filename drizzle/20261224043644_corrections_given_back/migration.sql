ALTER TABLE "allocations" ADD COLUMN "correction_id" uuid;--> statement-breakpoint
ALTER TABLE "credit_entries" ADD COLUMN "correction_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "method" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "allocations_correction_id_index" ON "allocations" ("correction_id");--> statement-breakpoint
CREATE INDEX "credit_entries_correction_id_index" ON "credit_entries" ("correction_id");--> statement-breakpoint
ALTER TABLE "allocations" ADD CONSTRAINT "allocations_correction_id_corrections_id_fkey" FOREIGN KEY ("correction_id") REFERENCES "corrections"("id");--> statement-breakpoint
ALTER TABLE "credit_entries" ADD CONSTRAINT "credit_entries_correction_id_corrections_id_fkey" FOREIGN KEY ("correction_id") REFERENCES "corrections"("id");