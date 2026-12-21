/**
 * Lets one process at a time work on something outside of a transaction, such
 * as the account of a service at its panel. Two calls that overlap could leave
 * it in a state that the records do not know.
 */
import { inArray, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import { Database, Writer } from "./database/Database.ts";
import { leases } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { unreachable } from "./modules/ModuleError.ts";

type Subjects = Array.NonEmptyReadonlyArray<string>;

const take = Effect.fnUntraced(function* (subjects: Subjects) {
  const { transaction } = yield* Database;
  return yield* transaction(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const taken = yield* writer
        .insert(leases)
        .values(
          Array.map(subjects, (subject) => ({
            subject,
            holder: sql`uuidv7()`,
            until: sql`now() + interval '20 minutes'`,
          })),
        )
        .onConflictDoUpdate({
          target: leases.subject,
          set: { holder: sql`excluded.holder`, until: sql`excluded.until` },
          setWhere: sql`${leases.until} < now()`,
        })
        .returning({ holder: leases.holder });
      return taken.length === subjects.length ? taken : yield* refuse("action_in_progress");
    }),
  );
});

const giveBack = (taken: Effect.Success<ReturnType<typeof take>>) =>
  Database.use(({ transaction }) =>
    transaction(
      Writer.use((writer) =>
        writer.delete(leases).where(inArray(leases.holder, Array.map(taken, Struct.get("holder")))),
      ),
    ),
  ).pipe(Effect.orDie);

/**
 * Runs an effect unless one for the same subject, or for one of several, is running. It must end before the lease does.
 */
export const exclusively =
  (...subjects: Subjects) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      take(subjects),
      () =>
        Effect.timeoutOrElse(effect, {
          duration: "15 minutes",
          orElse: () => unreachable("It took longer than 15 minutes."),
        }),
      giveBack,
    );
