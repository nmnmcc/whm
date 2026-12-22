CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- An account at a server is that of one customer. Whoever has a service with it gets into it. Panels that know people
-- and not accounts have several services of the same customer under one name. It is looked at after each statement, as
-- all services of a customer move at once when two accounts become one.
ALTER TABLE services ADD CONSTRAINT services_account_taken
    EXCLUDE USING gist (server_id WITH =, username WITH =, customer_id WITH <>)
    WHERE (username <> '' AND status NOT IN ('terminated', 'cancelled', 'fraud'))
    DEFERRABLE INITIALLY IMMEDIATE;
