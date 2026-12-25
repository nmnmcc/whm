/** At what wsctl itself has failed, for the staff whom somebody tells the code of it. */
import { gt, sql } from "drizzle-orm";
import { Array, Effect, Option, pipe, type Redacted, String } from "effect";

import type { Device } from "#domain/Sessions";

import packageJson from "../../package.json" with { type: "json" };
import { Database, Writer } from "./database/Database.ts";
import { mistakes } from "./database/schema/index.ts";
import { Occasion } from "./Occasion.ts";
import * as Sessions from "./Sessions.ts";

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

/** A request that has come to nothing, and who sent it. */
interface Failed {
  readonly method: string;
  readonly address: string;
  readonly device: Device;
  /** From where, and with which session of a customer. */
  readonly ip: string;
  readonly token: Redacted.Redacted;
}

/**
 * Notes that a request has come to nothing. The parts of a page fail with it,
 * and only the first is kept. If the database is what does not work, the log
 * of the program is all that there is.
 */
export const note = Effect.fn("Mistakes.note")(
  function* (trace: string, { address, device, ip, method, token }: Failed) {
    const { transaction } = yield* Database;
    const occasion = yield* Occasion;
    // Finding out who it was can be what has failed.
    const session = yield* Effect.catchCause(Sessions.customerOf(token, ip), () => Effect.succeedNone);
    const customerId = Option.getOrNull(Option.map(session, ({ id }) => id));
    yield* transaction(
      Effect.gen(function* () {
        const writer = yield* Writer;
        const lately = yield* writer.$count(mistakes, gt(mistakes.createdAt, sql`now() - interval '1 minute'`));
        if (lately >= mostInAMinute) return;
        yield* writer
          .insert(mistakes)
          .values({
            trace,
            method,
            path: outlineOf(address),
            customerId,
            device,
            version: packageJson.version,
            occasion,
          })
          .onConflictDoNothing();
      }),
    );
  },
  (noting) => Effect.ignore(Effect.timeout(noting, "2 seconds")),
);
