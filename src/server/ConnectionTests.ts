/** The tests of connections, of whatever kind. */
import { DateTime, Effect } from "effect";

import { type Connection, keyOf } from "#domain/Connections";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

/** Keeps how a test went: with `null` it let wsctl in, and otherwise it said this. */
export const keep = Effect.fn("ConnectionTests.keep")(function* (connection: Connection, trouble: string | null) {
  const { transaction } = yield* Database;
  const createdAt = yield* DateTime.now;
  yield* transaction(
    Writer.use((writer) =>
      writer.insert(tables.connectionTests).values({ connection: keyOf(connection), trouble, createdAt }),
    ),
  );
});
