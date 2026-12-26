import { PgliteClient } from "@effect/sql-pglite";
/** PostgreSQL within the process, as the demo and the tests of plugins have it. */
import { PGlite, type PGliteOptions, type QueryOptions } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { Array, Effect, Predicate } from "effect";

import type { extensions as needed } from "./Database.ts";

/** The parts of PostgreSQL that the migrations ask for. */
const extensions = { btree_gist, pg_trgm } satisfies Record<(typeof needed)[number], unknown>;

/** The number by which PostgreSQL knows the type of a moment, and the one that leaves a type for it to find. */
const types = { moment: 1184, unsaid: 0 };

/**
 * Says of every moment that it is one, as the driver of the server does. Left to
 * guess, PostgreSQL takes a moment that a span of time is taken from for a span
 * of time itself.
 */
class Telling extends PGlite {
  override query<T>(query: string, params: Array<unknown> = [], options?: QueryOptions) {
    const paramTypes = Array.map(params, (param) => (Predicate.isDate(param) ? types.moment : types.unsaid));
    return super.query<T>(query, params, { ...options, paramTypes });
  }
}

/** A database that lives as long as the layer. */
export const layer = (options: Omit<PGliteOptions, "extensions"> = {}) =>
  PgliteClient.layerFrom(
    Effect.acquireRelease(
      Effect.sync(() => new Telling({ ...options, extensions })),
      (pglite) => Effect.promise(() => pglite.close()).pipe(Effect.timeoutOption("1 second")),
    ).pipe(
      Effect.tap((pglite) => Effect.promise(() => pglite.waitReady)),
      Effect.flatMap((liveClient) => PgliteClient.fromClient({ liveClient })),
    ),
  );
