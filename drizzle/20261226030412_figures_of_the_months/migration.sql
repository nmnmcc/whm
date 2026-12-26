ALTER TYPE "daily_task" ADD VALUE 'figures' BEFORE 'delete';--> statement-breakpoint
CREATE TABLE "monthly_figures" (
	"month" date,
	"currency" text,
	"recurring" bigint,
	"overdue" bigint,
	"expected" bigint,
	CONSTRAINT "monthly_figures_pkey" PRIMARY KEY("month","currency")
);
--> statement-breakpoint
ALTER TABLE "monthly_figures" ADD CONSTRAINT "monthly_figures_currency_currencies_code_fkey" FOREIGN KEY ("currency") REFERENCES "currencies"("code") ON DELETE CASCADE;--> statement-breakpoint
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON monthly_figures FOR EACH STATEMENT EXECUTE FUNCTION note_change();
