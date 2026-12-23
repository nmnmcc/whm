/**
 * What an operation would bring with it. It is done as in earnest and then
 * taken back, so nobody writes down a second time what follows from what, and
 * what the rules forbid is refused here too.
 */
import { Array, Data, Deferred, Effect, HashMap, Number, Option, Order, Ref, Struct } from "effect";

import { Consequence, type Consequences } from "#domain/Consequences";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { Job } from "#domain/Job";

import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import * as Jobs from "./Jobs.ts";
import { Herald, operation, withAccount } from "./Operation.ts";
import { ofService, serviceName } from "./Reference.ts";

/** Ends the transaction, so that nothing of it stays. */
class Undone extends Data.TaggedError("Undone") {}

const mailsOf = (count: number): Consequences => (count === 0 ? [] : [{ _tag: "Mails", count }]);

const dayIn = (days: Ahead.Suspensions, id: ServiceId) => Option.getOrNull(HashMap.get(days, id));

/** The services that are suspended on another day than before. */
const suspensions = Effect.fnUntraced(function* (before: Ahead.Suspensions, after: Ahead.Suspensions) {
  const { read } = yield* Database;
  const moved = Array.filter(
    Array.dedupe([...HashMap.keys(before), ...HashMap.keys(after)]),
    (id) => dayIn(before, id) !== dayIn(after, id),
  );
  if (Array.isReadonlyArrayEmpty(moved)) return [];
  const services = yield* read.query.services.findMany({
    ...ofService,
    where: { id: { in: moved } },
    orderBy: { id: "asc" },
  });
  return Array.map(services, (service): Consequence => ({
    _tag: "Suspension",
    service: serviceName(service),
    from: dayIn(before, service.id),
    to: dayIn(after, service.id),
  }));
});

/** What would come of something that is done to the account of a customer. */
export const foreseen = Effect.fn("Consequences.foreseen")(function* <A, E, R>(
  customerId: CustomerId,
  work: Effect.Effect<A, E, R>,
) {
  const found = yield* Deferred.make<Consequences>();
  const ordered = yield* Ref.make<ReadonlyArray<Job>>([]);
  const jobs = yield* Jobs.make({
    ...(yield* Jobs.Jobs),
    offer: (job) => Ref.update(ordered, Array.append(job)),
  });
  yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        // What a lost race has ordered is not ordered again.
        yield* Ref.set(ordered, []);
        const before = yield* Ahead.suspensionsOf(customerId);
        yield* work;
        const moved = yield* suspensions(before, yield* Ahead.suspensionsOf(customerId));
        yield* Database.use(({ hold }) => hold);
        const count = Array.length(Array.filter(yield* Ref.get(ordered), ({ _tag }) => _tag === "Mail"));
        yield* Deferred.succeed(found, [...mailsOf(count), ...moved]);
        return yield* new Undone();
      }),
    ),
  ).pipe(
    Effect.provideService(Jobs.Jobs, jobs),
    // Nobody hears of what does not happen.
    Effect.provideService(Herald, Herald.of({ tell: () => Effect.void })),
    Effect.catchTag("Undone", () => Effect.void),
  );
  return yield* Deferred.await(found);
});

/** What is suspended first comes first. */
const byDay = Order.mapInput(
  Order.String,
  ({ from, to }: Extract<Consequence, { readonly _tag: "Suspension" }>) => from ?? to ?? "",
);

/** What several operations bring with them, each of which is on an account of its own. */
export const together = (found: ReadonlyArray<Consequences>): Consequences => {
  const all = Array.flatten(found);
  const suspended = Array.filter(all, Consequence.guards.Suspension);
  const count = Number.sumAll(Array.map(Array.filter(all, Consequence.guards.Mails), Struct.get("count")));
  return [...mailsOf(count), ...Array.sort(suspended, byDay)];
};
