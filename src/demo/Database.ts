/** What the database of the demo is made of besides itself. */
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

/** The parts of PostgreSQL that the migrations ask for. */
export const extensions = { pg_trgm };
