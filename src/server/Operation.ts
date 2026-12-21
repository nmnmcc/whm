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
import { Array, Cause, Context, DateTime, Effect, Option, Predicate, Schema, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { Address } from "#domain/Address";
import type * as Amount from "#domain/Amount";
import { type CalendarDate, ofInstant } from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import type { Person } from "#domain/Person";
import { Registrant } from "#domain/Registrant";
import { setting, Settings } from "#domain/Settings";

import { Actor, columns } from "./Actor.ts";
import { remembering } from "./database/Changes.ts";
import { Database, explain, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { KeptArea } from "./Places.ts";
import { wordingFor } from "./Wording.ts";

/** An address as it was saved, with its area known. */
const KeptAddress = Address.mapFields(Struct.assign({ area: KeptArea }));

/**
 * The rules as they are kept. The addresses in them were saved with their areas known, as only the rules that
 * `Settings` verifies are saved.
 */
export const KeptSettings = Settings.mapFields(
  Struct.assign({
    companyAddress: setting(Schema.NullOr(KeptAddress.mapFields(Struct.omit(["country"]))), null),
    domainContact: setting(Schema.NullOr(Registrant.mapFields(Struct.assign({ address: KeptAddress }))), null),
  }),
);
export type KeptSettings = typeof KeptSettings.Type;

/** The rules of the operator and the day, as they were when the operation began. */
export class Office extends Context.Service<
  Office,
  { readonly settings: KeptSettings; readonly today: CalendarDate; readonly now: DateTime.Utc }
>()("wsctl/server/Office") {}

/** Where the rules of the operator are stored. */
export const settingsKey = "settings";

export const decodeSettings = (stored: ReadonlyArray<{ readonly value: Schema.Json }>) =>
  Schema.decodeUnknownEffect(KeptSettings)(
    Option.match(Array.head(stored), { onNone: () => ({}), onSome: Struct.get("value") }),
  ).pipe(Effect.orDie);

const officeOf = (settings: KeptSettings) =>
  Effect.map(DateTime.now, (now) =>
    Office.of({ settings, now, today: ofInstant(DateTime.setZone(now, settings.timeZone)) }),
  );

const rules = remembering<KeptSettings>()(
  settingsKey,
  Database.use(({ read }) =>
    read
      .select({ value: tables.settings.value })
      .from(tables.settings)
      .where(eq(tables.settings.key, settingsKey))
      .pipe(Effect.orDie, Effect.flatMap(decodeSettings)),
  ),
);

/** The rules and the day for someone who only reads. */
export const office = Effect.flatMap(rules, officeOf);

export const operation = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { transaction } = yield* Database;
    return yield* transaction(Effect.provideService(effect, Office, yield* office));
  });

/** Runs an effect that only reads, with the rules of the operator as they are now. */
export const inquiry = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    return yield* Effect.provideService(effect, Office, yield* office).pipe(Effect.catch(explain));
  });

/** The first row of a query, if it has one. */
export const first = <A, E, R>(query: Effect.Effect<ReadonlyArray<A>, E, R>): Effect.Effect<A | undefined, E, R> =>
  Effect.map(query, (rows) => rows[0]);

/** What a query finds for someone who asked for it by its ID. */
export const asked = <A, E, R>(query: Effect.Effect<A | undefined, E, R>): Effect.Effect<A, E | NotFound, R> =>
  Effect.filterOrFail(query, Predicate.isNotUndefined, () => new NotFound());

/** One of the records that were found, for someone who asked for it by its ID. */
export const among = <A extends { readonly id: string }>(
  records: ReadonlyArray<A>,
  id: A["id"],
): Effect.Effect<A, NotFound> =>
  Array.findFirst(records, (record) => record.id === id).pipe(
    Effect.fromOption,
    Effect.mapError(() => new NotFound()),
  );

/** What a query finds because another record refers to it, or because it was just written. */
export const known = <A, E, R>(query: Effect.Effect<A | undefined, E, R>): Effect.Effect<A, E, R> =>
  Effect.filterOrElse(query, Predicate.isNotUndefined, () => Effect.die(new NotFound()));

/** The customer whose record the operation has locked, as it was then. */
export class Account extends Context.Service<
  Account,
  { readonly customer: typeof tables.customers.$inferSelect; readonly currency: typeof tables.currencies.$inferSelect }
>()("wsctl/server/Account") {}

/** Runs an effect on the locked account of a customer. An operation locks one customer only. */
export const withAccount =
  (id: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | NotFound | Failure, Writer | Exclude<R, Account>> =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const customer = yield* asked(
        first(writer.select().from(tables.customers).where(eq(tables.customers.id, id)).for("update")),
      );
      const currency = yield* known(writer.query.currencies.findFirst({ where: { code: customer.currency } }));
      return yield* Effect.provideService(effect, Account, { customer, currency });
    });

const accounts = remembering<Account["Service"], Failure | NotFound>();

/** Runs an effect that only reads on the account of a customer, without locking it. */
export const ofAccount =
  (id: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const { read } = yield* Database;
      const account = accounts(
        id,
        Effect.map(
          asked(read.query.customers.findFirst({ where: { id }, with: { money: true } })),
          ({ money, ...customer }) => ({ customer, currency: money }),
        ),
      );
      return yield* Effect.provideServiceEffect(effect, Account, account);
    });

type Concerned = Pick<typeof tables.activities.$inferInsert, "customerId" | "userId">;

const note = Effect.fn("audit")(function* (activity: Activity, concerned: Concerned) {
  const writer = yield* Writer;
  const actor = yield* Actor;
  yield* writer.insert(tables.activities).values({ ...columns(actor), ...concerned, activity });
});

/** Writes into the log what the operation does, and whose account it concerns. */
export const audit = (activity: Activity, customerId: CustomerId | null = null) => note(activity, { customerId });

/** Writes into the log what the operation does about someone who signs in, and in which account they are. */
export const auditPerson = (person: Person, activity: Activity, customerId: CustomerId | null = null) =>
  note(activity, { customerId, userId: person._tag === "User" ? person.id : null });

/** Writes into the log what the operation does to the account. */
export const auditAccount = (activity: Activity) =>
  Effect.flatMap(Account, ({ customer }) => audit(activity, customer.id));

/** How to speak to the customer. */
export const accountWording = Effect.gen(function* () {
  const { customer } = yield* Account;
  const { settings } = yield* Office;
  return wordingFor({ ...customer, region: customer.address?.country ?? null }, settings);
});

/** The operator's own language, for names that the log keeps. */
export const officeWording = Effect.map(Office, ({ settings }) =>
  wordingFor({ language: settings.language, region: settings.companyCountry, timeZone: null }, settings),
);

/** An amount in the currency of the account. */
export const accountMoney = (amount: Amount.Amount) =>
  Effect.map(Account, ({ currency: { code, decimals } }): Money => ({ amount, currency: { code, decimals } }));

/**
 * Lets something that is done again and again fail without harm to what is done beside it. What went wrong is in the
 * log of the program.
 */
export const onItsOwn = <A, E, R>(effect: Effect.Effect<A, E, R>, problem: string): Effect.Effect<void, never, R> =>
  effect.pipe(
    Effect.asVoid,
    Effect.catchCause((cause) => (Cause.hasInterruptsOnly(cause) ? Effect.interrupt : Effect.logError(problem, cause))),
  );
