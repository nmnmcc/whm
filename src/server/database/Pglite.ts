/** What PostgreSQL within the process is made of besides itself, as the demo and the tests of plugins have it. */
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

import type { extensions as needed } from "./Database.ts";

/** The parts of PostgreSQL that the migrations ask for. */
export const extensions = { btree_gist, pg_trgm } satisfies Record<(typeof needed)[number], unknown>;
