/**
 * How everyone who works with the database learns that its tables have changed: PostgreSQL passes it on. This is apart
 * from the driver, which a browser does not have.
 */

/** Whoever listens here is told as soon as the change is complete. */
export const channel = "wsctl_tables";

/** Tells everyone at the end of the transaction. */
export const announcement = `notify ${channel}`;
