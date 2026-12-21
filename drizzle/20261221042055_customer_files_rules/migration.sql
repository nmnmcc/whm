-- Files of accounts note their changes, so that what is kept of an answer about them is given anew.
CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON customer_files
  FOR EACH STATEMENT EXECUTE FUNCTION note_change();
