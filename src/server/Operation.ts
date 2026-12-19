/**
 * One operation of the business: a transaction, the rules of the operator as
 * they are when it begins, and who performs it.
 *
 * Locks are taken in one order, so that no two operations wait for each
 * other: a customer, a promotion, products, servers, the invoice counter.
 * Whatever belongs to a customer is changed under the lock of the customer,
 * which makes changes to one account happen one after the other. A change
 * requires `Account`, and only `withAccount` provides it.
 */
import { eq } from "drizzle-orm";
import { Array, Context, DateTime, Effect, Option, Predicate, Schema, Struct } from "effect";

import { type CalendarDate, ofInstant } from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import { Settings } from "#domain/Settings";

import { Actor, columns } from "./Actor.ts";
import { Database, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";

/** The rules of the operator and the day, as they were when the operation began. */
export class Office extends Context.Service<
  Office,
  { readonly settings: Settings; readonly today: CalendarDate; readonly now: DateTime.Utc }
>()("whm/server/Office") {}

const settingsKey = "settings";

const decodeSettings = (stored: ReadonlyArray<{ readonly value: Schema.Json }>) =>
  Schema.decodeUnknownEffect(Settings)(
    Option.match(Array.head(stored), { onNone: () => ({}), onSome: Struct.get("value") }),
  ).pipe(Effect.orDie);

const officeOf = (settings: Settings) =>
  Effect.map(DateTime.now, (now) =>
    Office.of({ settings, now, today: ofInstant(DateTime.setZone(now, settings.timeZone)) }),
  );

/** The rules and the day for someone who only reads. */
export const office = Database.use(({ read }) =>
  read
    .select({ value: tables.settings.value })
    .from(tables.settings)
    .where(eq(tables.settings.key, settingsKey))
    .pipe(Effect.orDie, Effect.flatMap(decodeSettings), Effect.flatMap(officeOf)),
);

export const operation = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { transaction } = yield* Database;
    const rules = yield* office;
    return yield* transaction(Effect.provideService(effect, Office, rules));
  });

/** The first row of a query for something that must exist. */
export const one = <A, E, R>(query: Effect.Effect<ReadonlyArray<A>, E, R>): Effect.Effect<A, E | NotFound, R> =>
  Effect.flatMap(query, (rows) => Effect.mapError(Effect.fromOption(Array.head(rows)), () => new NotFound()));

/** What a query for something that must exist finds. */
export const found = <A, E, R>(query: Effect.Effect<A | undefined, E, R>): Effect.Effect<A, E | NotFound, R> =>
  Effect.filterOrFail(query, Predicate.isNotUndefined, () => new NotFound());

/** The customer whose record the operation has locked, as it was then. */
export class Account extends Context.Service<
  Account,
  { readonly customer: typeof tables.customers.$inferSelect; readonly currency: typeof tables.currencies.$inferSelect }
>()("whm/server/Account") {}

/** Runs an effect on the locked account of a customer. An operation locks one customer only. */
export const withAccount =
  (id: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | NotFound | Failure, Writer | Exclude<R, Account>> =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const customer = yield* one(
        writer.select().from(tables.customers).where(eq(tables.customers.id, id)).for("update"),
      );
      const currency = yield* one(
        writer.select().from(tables.currencies).where(eq(tables.currencies.code, customer.currency)),
      );
      return yield* Effect.provideService(effect, Account, { customer, currency });
    });

/** Writes into the audit log what the operation does, and whom it concerns. */
export const audit = Effect.fn("audit")(function* (message: string, customerId: CustomerId | null = null) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  yield* writer.insert(tables.activities).values({ ...columns(actor), customerId, message });
});

/** Writes into the audit log what the operation does to the account. */
export const auditAccount = (message: string) => Effect.flatMap(Account, ({ customer }) => audit(message, customer.id));
