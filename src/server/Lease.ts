/**
 * Lets one process at a time work on something outside of a transaction, such
 * as the account of a service at its panel. Two calls that overlap could leave
 * it in a state that the records do not know.
 */
import { eq, gt, inArray, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import { Database, Writer } from "./database/Database.ts";
import { leases } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { unreachable } from "./modules/ModuleError.ts";

type Subjects = Array.NonEmptyReadonlyArray<string>;

/** Whoever is stopped before giving it back keeps others waiting for no longer. */
const term = sql`now() + interval '20 minutes'`;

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
            until: term,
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

type Taken = Effect.Success<ReturnType<typeof take>>;

const ofHolders = (taken: Taken) => inArray(leases.holder, Array.map(taken, Struct.get("holder")));

const giveBack = (taken: Taken) =>
  Database.use(({ transaction }) =>
    transaction(Writer.use((writer) => writer.delete(leases).where(ofHolders(taken)))),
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

/** Makes a lease last longer from time to time. It ends only if somebody else has it by now. */
const keep = (taken: Taken) =>
  Database.use(({ transaction }) =>
    transaction(Writer.use((writer) => writer.update(leases).set({ until: term }).where(ofHolders(taken)).returning())),
  ).pipe(
    Effect.map(Array.isReadonlyArrayNonEmpty),
    Effect.catchCause((cause) => Effect.as(Effect.logWarning("A lease was not made longer", cause), true)),
    Effect.delay("5 minutes"),
    Effect.repeat({ while: (isHeld) => isHeld }),
    Effect.andThen(refuse("action_in_progress")),
  );

/** The same for what may take hours. */
export const throughout =
  (subject: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(take([subject]), (taken) => Effect.raceFirst(effect, keep(taken)), giveBack);

/** Whether somebody works on a subject now. It is asked for together with what they work on, as both change at any time. */
export const isTaken = (subject: string) =>
  sql<boolean>`exists (select from ${leases} where ${eq(leases.subject, subject)} and ${gt(leases.until, sql`now()`)})`;
