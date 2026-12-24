/** The tests of connections, of whatever kind. */
import { DateTime, Duration, Effect } from "effect";

import { type Connection, keyOf } from "#domain/Connections";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

/** Keeps how a test went and how long it took: with `null` it let wsctl in, and otherwise it said this. */
export const keep = Effect.fn("ConnectionTests.keep")(function* (
  connection: Connection,
  trouble: string | null,
  duration: Duration.Duration,
) {
  const { transaction } = yield* Database;
  const createdAt = yield* DateTime.now;
  const took = Math.round(Duration.toMillis(duration));
  yield* transaction(
    Writer.use((writer) =>
      writer.insert(tables.connectionTests).values({ connection: keyOf(connection), trouble, took, createdAt }),
    ),
  );
});
