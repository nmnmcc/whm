/**
 * Lets one process at a time work on something outside of a transaction, such
 * as the account of a service at its panel. Two calls that overlap could leave
 * it in a state that the records do not know.
 */
import { and, eq, sql } from "drizzle-orm";
import { Effect } from "effect";

import { Database, Writer } from "./database/Database.ts";
import { leases } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { unreachable } from "./modules/ModuleError.ts";
import { first } from "./Operation.ts";

const take = Effect.fnUntraced(function* (subject: string) {
  const { transaction } = yield* Database;
  const lease = yield* transaction(
    Writer.use((writer) =>
      first(
        writer
          .insert(leases)
          .values({ subject, holder: sql`uuidv7()`, until: sql`now() + interval '20 minutes'` })
          .onConflictDoUpdate({
            target: leases.subject,
            set: { holder: sql`excluded.holder`, until: sql`excluded.until` },
            setWhere: sql`${leases.until} < now()`,
          })
          .returning(),
      ),
    ),
  );
  return lease ?? (yield* refuse("action_in_progress"));
});

const giveBack = ({ subject, holder }: typeof leases.$inferSelect) =>
  Database.use(({ transaction }) =>
    transaction(
      Writer.use((writer) => writer.delete(leases).where(and(eq(leases.subject, subject), eq(leases.holder, holder)))),
    ),
  ).pipe(Effect.orDie);

/** Runs an effect unless one for the same subject is running. It must end before the lease does. */
export const exclusively =
  (subject: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      take(subject),
      () =>
        Effect.timeoutOrElse(effect, {
          duration: "15 minutes",
          orElse: () => unreachable("It took longer than 15 minutes."),
        }),
      giveBack,
    );
