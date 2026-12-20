/** Numbers that count up without gaps. */
import { sql } from "drizzle-orm";
import { Effect } from "effect";

import type { Counter, DocumentKind } from "#domain/Vocabulary";

import { first, known } from "../Operation.ts";
import { Writer } from "./Database.ts";
import { counters } from "./schema/index.ts";

/**
 * Takes the next number of what has no sequence of documents, which count in `Numbers`. The counter stays locked
 * until the transaction ends, so that there are no gaps.
 */
export const nextOf = Effect.fnUntraced(function* (name: Exclude<Counter, DocumentKind>) {
  const writer = yield* Writer;
  const { last } = yield* known(
    first(
      writer
        .insert(counters)
        .values({ name, last: 1 })
        .onConflictDoUpdate({ target: counters.name, set: { last: sql`${counters.last} + 1` } })
        .returning({ last: counters.last }),
    ),
  );
  return last;
});
