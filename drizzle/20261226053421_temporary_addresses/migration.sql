ALTER TYPE "daily_task" ADD VALUE 'remind_last_day' BEFORE 'end';--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "temporary_under" text;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "is_temporary_domain" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "reminded_of" date;--> statement-breakpoint
CREATE UNIQUE INDEX "services_address_taken" ON "services" ("domain") WHERE "is_temporary_domain" and "status" not in ('cancelled', 'terminated');--> statement-breakpoint
-- An address below a name of the operator belongs to one service. Its add-ons say the same, and take nothing by that.
CREATE FUNCTION note_address() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.is_temporary_domain := NEW.parent_id IS NULL AND EXISTS (
        SELECT FROM products WHERE right(NEW.domain, length(temporary_under) + 1) = '.' || temporary_under
    );
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER note_address BEFORE INSERT OR UPDATE OF domain, parent_id ON services FOR EACH ROW EXECUTE FUNCTION note_address();
