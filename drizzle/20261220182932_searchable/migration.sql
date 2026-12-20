CREATE INDEX "contacts_searchable" ON "contacts" USING gin (folded(coalesce("name", '') || ' ' || coalesce("email", '') || ' ' || coalesce("phone", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "customers_searchable" ON "customers" USING gin (folded(coalesce("name", '') || ' ' || coalesce("company", '') || ' ' || coalesce("email", '') || ' ' || coalesce("phone", '') || ' ' || coalesce("tax_id", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pay_methods_searchable" ON "pay_methods" USING gin (folded(coalesce("label", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "domains_searchable" ON "domains" USING gin (folded(coalesce("name", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "invoices_searchable" ON "invoices" USING gin (folded(coalesce("number", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "orders_searchable" ON "orders" USING gin (folded(coalesce("number", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "quotes_searchable" ON "quotes" USING gin (folded(coalesce("number", '') || ' ' || coalesce("subject", '') || ' ' || coalesce("prospect" ->> 'name', '') || ' ' || coalesce("prospect" ->> 'email', '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "services_searchable" ON "services" USING gin (folded(coalesce("domain", '') || ' ' || coalesce("username", '') || ' ' || coalesce("ip", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "transactions_searchable" ON "transactions" USING gin (folded(coalesce("reference", '')) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "tickets_searchable" ON "tickets" USING gin (folded(coalesce("number", '') || ' ' || coalesce("subject", '') || ' ' || coalesce("guest_name", '') || ' ' || coalesce("guest_email", '')) gin_trgm_ops);