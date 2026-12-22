/** What the database of the demo is made of besides itself. */
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

import type { extensions as needed } from "#server/database/Database";

/** The parts of PostgreSQL that the migrations ask for. */
export const extensions = { btree_gist, pg_trgm } satisfies Record<(typeof needed)[number], unknown>;
