/** The time of a world, which can be set forward. What is due meanwhile is done. */
import { Clock, Duration, Effect, MutableRef, Schedule, Schema } from "effect";
import { SqlClient } from "effect/sql";

import * as Automation from "#server/Automation";
import * as Campaigns from "#server/Campaigns";
import * as Daily from "#server/Daily";
import * as Registration from "#server/Registration";

/* oxlint-disable effecttsgo/global-date, effecttsgo/global-date-in-effect -- This is the clock that the others read. */
const actual = Date.now;
const ahead = MutableRef.make(0);

/**
 * Sets the clock of this thread. Effect reads it and so does the database,
 * which runs in the same thread: both ask `Date.now`.
 */
export const set = (then: number) =>
  Effect.sync(() => {
    MutableRef.set(ahead, then - actual());
    Date.now = () => actual() + MutableRef.get(ahead);
  });
/* oxlint-enable effecttsgo/global-date, effecttsgo/global-date-in-effect */

const Due = Schema.Tuple([Schema.Struct({ count: Schema.Int })]);

/** Waits until nothing is left to do for now. What failed is tried again later, as ever. */
export const settled = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const [{ count }] = yield* Effect.flatMap(
    sql`SELECT count(*)::int AS count FROM jobs WHERE state = 'pending' AND visible_at <= now()`,
    Schema.decodeUnknownEffect(Due),
  );
  return count === 0;
}).pipe(Effect.orDie, Effect.repeat({ until: (isSettled) => isSettled, schedule: Schedule.spaced("10 millis") }));

export const wait = (took: Duration.Duration) =>
  Effect.flatMap(Clock.currentTimeMillis, (now) => set(now + Duration.toMillis(took)));

/** Lets a day pass, with the work that it brings. */
export const passDay = Effect.gen(function* () {
  yield* wait(Duration.days(1));
  yield* Automation.run;
  yield* Daily.orderOnTime;
  yield* Registration.orderSyncs;
  yield* Campaigns.advance;
  yield* settled;
});
