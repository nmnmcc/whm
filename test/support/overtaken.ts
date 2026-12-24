/** Two who change something of the same person at once, in an order that a test can rely on. */
import { Deferred, Effect } from "effect";

import type { Person } from "#domain/Person";
import * as Logins from "#server/Logins";
import { operation } from "#server/Operation";

import * as TestDatabase from "./database.ts";

/**
 * Changes something of a person while somebody else is about to do something that waits for that. Answers what comes of
 * what they do.
 */
export const overtaken = <A, E, R, E2, R2>(
  person: Person,
  change: Effect.Effect<unknown, E, R>,
  waiting: Effect.Effect<A, E2, R2>,
) =>
  Effect.gen(function* () {
    const isHeld = yield* Deferred.make<void>();
    const isAwaited = yield* Deferred.make<void>();
    const changing = operation(
      Logins.hold(person).pipe(
        Effect.andThen(Deferred.succeed(isHeld, undefined)),
        Effect.andThen(Deferred.await(isAwaited)),
        Effect.andThen(change),
      ),
    );
    const begun = Effect.andThen(Deferred.await(isHeld), waiting);
    // A transaction sees the same list of who waits until its end, so somebody else has to look.
    const watching = Effect.andThen(TestDatabase.blocked, Deferred.succeed(isAwaited, undefined));
    const [came] = yield* Effect.all([begun, changing, Effect.andThen(Deferred.await(isHeld), watching)], {
      concurrency: "unbounded",
    });
    return came;
  });
