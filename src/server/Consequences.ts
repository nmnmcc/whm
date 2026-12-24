/**
 * What an operation would bring with it. It is done as in earnest and then
 * taken back, so nobody writes down a second time what follows from what, and
 * what the rules forbid is refused here too.
 */
import { Array, Data, Deferred, Effect, HashMap, Number, Option, Order, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { Consequence, type Consequences } from "#domain/Consequences";
import type { CustomerId, ServiceId } from "#domain/Ids";
import type { Job } from "#domain/Job";

import * as Ahead from "./Ahead.ts";
import { Database } from "./database/Database.ts";
import * as Jobs from "./Jobs.ts";
import { balanceOf } from "./Ledger.ts";
import { accountMoney, Herald, operation, withAccount } from "./Operation.ts";
import { ofInvoice, ofService, serviceName } from "./Reference.ts";

/** Ends the transaction, so that nothing of it stays. */
class Undone extends Data.TaggedError("Undone") {}

const mailsOf = (count: number): Consequences => (count === 0 ? [] : [{ _tag: "Mails", count }]);

const dayIn = (days: Ahead.Days, id: ServiceId) => Option.getOrNull(HashMap.get(days, id));

/** The services that are suspended on another day than before. */
const suspensions = Effect.fnUntraced(function* (before: Ahead.Days, after: Ahead.Days) {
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

/** What a customer has to pay, as far as it is on invoices. */
const owedBy = Effect.fnUntraced(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  return yield* read.query.invoices.findMany({
    ...ofInvoice,
    columns: { ...ofInvoice.columns, credit: true, paid: true, payable: true },
    where: { customerId, status: "unpaid" },
    orderBy: { id: "asc" },
  });
});

/** The invoices that were withdrawn or reduced since. */
const reliefs = Effect.fnUntraced(function* (before: Effect.Success<ReturnType<typeof owedBy>>) {
  const { read } = yield* Database;
  const now = yield* read.query.invoices.findMany({
    where: { id: { in: Array.map(before, Struct.get("id")) } },
    columns: { id: true, status: true, payable: true },
  });
  return yield* Effect.forEach(
    Array.flatMap(before, ({ credit, paid, payable, ...invoice }) => {
      const after = Array.findFirst(now, ({ id }) => id === invoice.id);
      if (Option.isNone(after)) return [];
      const isWhole = after.value.status === "cancelled";
      const by = isWhole ? balanceOf({ credit, paid, payable }) : Amount.subtract(payable, after.value.payable);
      return by > 0 ? [{ invoice, by, isWhole }] : [];
    }),
    ({ by, ...relief }) =>
      Effect.map(accountMoney(by), (money): Consequence => ({ _tag: "Relief", by: money, ...relief })),
  );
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
        const owed = yield* owedBy(customerId);
        yield* work;
        const moved = yield* suspensions(before, yield* Ahead.suspensionsOf(customerId));
        const relieved = yield* reliefs(owed);
        yield* Database.use(({ hold }) => hold);
        const count = Array.length(Array.filter(yield* Ref.get(ordered), ({ _tag }) => _tag === "Mail"));
        yield* Deferred.succeed(found, [...relieved, ...mailsOf(count), ...moved]);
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
  return [...Array.filter(all, Consequence.guards.Relief), ...mailsOf(count), ...Array.sort(suspended, byDay)];
};
