CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON ticket_aliases
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();--> statement-breakpoint
-- What a mail repeats of a message goes when the message goes.
ALTER TABLE email_logs ADD CONSTRAINT email_logs_reply_id_ticket_replies_id_fkey
  FOREIGN KEY (reply_id) REFERENCES ticket_replies (id) ON DELETE CASCADE;
