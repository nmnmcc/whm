/** At what wsctl itself has failed, for the staff whom somebody tells the code of it. */
import { gt, sql } from "drizzle-orm";
import { Array, Effect, pipe, String } from "effect";

import { Database, Writer } from "./database/Database.ts";
import { mistakes } from "./database/schema/index.ts";
import { Occasion } from "./Occasion.ts";

/** Whoever has found a way to make wsctl fail does not fill the database with it. */
const mostInAMinute = 60;

/**
 * An address without what names a record or may be secret, which is everything
 * in it but plain words. What was asked for with it is left out as well.
 */
export const outlineOf = (address: string): string =>
  pipe(
    String.replace(/^[a-z]+:\/\/[^/]*|[?#].*$/gu, "")(address),
    String.split("/"),
    Array.map((step) => (/^[a-z]*(?:-[a-z]+)*$/u.test(step) ? step : "…")),
    Array.join("/"),
  );

/**
 * Notes that a request has come to nothing. The parts of a page fail with it,
 * and only the first is kept. If the database is what does not work, the log
 * of the program is all that there is.
 */
export const note = Effect.fn("Mistakes.note")(
  function* (trace: string, method: string, address: string) {
    const { transaction } = yield* Database;
    const occasion = yield* Occasion;
    yield* transaction(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const lately = yield* writer.$count(mistakes, gt(mistakes.createdAt, sql`now() - interval '1 minute'`));
        if (lately >= mostInAMinute) return;
        yield* writer
          .insert(mistakes)
          .values({ trace, method, path: outlineOf(address), occasion })
          .onConflictDoNothing();
      }),
    );
  },
  (noting) => Effect.ignore(Effect.timeout(noting, "2 seconds")),
);
