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
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { Array, Context, DateTime, Effect, MutableRef, Option, Predicate, Ref, Schema, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { Address } from "#domain/Address";
import type * as Amount from "#domain/Amount";
import { type CalendarDate, ofInstant } from "#domain/CalendarDate";
import { Forbidden, NotFound } from "#domain/Errors";
import { type ActivityId, type CustomerId, HookId, type UserId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import type { Person } from "#domain/Person";
import { Registrant } from "#domain/Registrant";
import { companyCountry, setting, Settings } from "#domain/Settings";
import type { Email } from "#domain/Text";
import type { CustomerStatus } from "#domain/Vocabulary";
import { inEachLanguage } from "#localization/Catalogs";

import { Actor, type ActorKind, columns } from "./Actor.ts";
import { apart, remembering } from "./database/Changes.ts";
import { Database, explain, type Failure, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { following, Occasion } from "./Occasion.ts";
import { KeptArea, KeptCountry } from "./Places.ts";
import { wordingFor } from "./Wording.ts";

/** An address as it was saved, with an area of its country. */
const KeptAddress = Address.mapFields(Struct.assign({ country: KeptCountry, area: KeptArea }));

/** The rules as they are kept, which `Settings` saves only with the areas of their addresses known. */
export const KeptSettings = Settings.mapFields(
  Struct.assign({
    companyAddress: setting(Schema.NullOr(KeptAddress), null),
    domainContact: setting(Schema.NullOr(Registrant.to.mapFields(Struct.assign({ address: KeptAddress }))), null),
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

/** Until somebody has set it up, visitors only read what is to be done. */
const beforeInstallation: Partial<typeof Settings.Encoded> = {
  maintenance: true,
  maintenanceText: inEachLanguage(({ installation }) => installation.notSetUp),
};

/** The rules as `decodeSettings` reads them. */
export const storedSettings = { text: sql<string>`${tables.settings.value}::text` };

const SettingsText = Schema.fromJsonString(KeptSettings);

/** Every operation reads the rules, and they seldom change. So what the last text said is not found out again. */
const decoded = MutableRef.make<{ readonly text: string | null; readonly settings: KeptSettings } | null>(null);

export const decodeSettings = Effect.fnUntraced(function* (stored: ReadonlyArray<{ readonly text: string }>) {
  const text = Option.getOrNull(Option.map(Array.head(stored), Struct.get("text")));
  const before = MutableRef.get(decoded);
  if (before !== null && before.text === text) return before.settings;
  const settings =
    text === null
      ? yield* Schema.decodeEffect(KeptSettings)(beforeInstallation)
      : yield* Schema.decodeEffect(SettingsText)(text);
  MutableRef.set(decoded, { text, settings });
  return settings;
}, Effect.orDie);

const officeOf = (settings: KeptSettings) =>
  Effect.map(DateTime.now, (now) =>
    Office.of({ settings, now, today: ofInstant(DateTime.setZone(now, settings.timeZone)) }),
  );

const rules = remembering<KeptSettings>()(
  settingsKey,
  Database.use(({ read }) =>
    read
      .select(storedSettings)
      .from(tables.settings)
      .where(eq(tables.settings.key, settingsKey))
      .pipe(Effect.orDie, Effect.flatMap(decodeSettings)),
  ),
);

/** Rules that somebody would like to have. */
const Supposed = Context.Reference<KeptSettings | null>("wsctl/server/Supposed", { defaultValue: () => null });

/** The rules and the day for someone who only reads. */
export const office = Effect.flatMap(
  Effect.filterOrElse(Supposed, Predicate.isNotNull, () => rules),
  officeOf,
);

/**
 * Has someone who only reads find these rules instead of those that hold. What they see is for nobody else. Operations
 * go by the rules that hold, whoever begins them.
 */
export const supposing =
  (settings: KeptSettings) =>
  <A, E, R>(seeing: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    apart(Effect.provideService(seeing, Supposed, settings));

/** Something that the log got, with the hooks that wait for such events, if any do. */
export interface News {
  readonly id: ActivityId;
  readonly activity: Activity;
  readonly customerId: CustomerId | null;
  /** The person it concerns, who signs in. */
  readonly userId: UserId | null;
  readonly actor: ActorKind;
  readonly hooks: ReadonlyArray<HookId>;
}

/** What an operation has done so far, of which hooks and plugins may be told. */
export class Newsdesk extends Context.Service<Newsdesk, Ref.Ref<ReadonlyArray<News>>>()("wsctl/server/Newsdesk") {}

/** Has others told of what happened, in the same transaction. */
export class Herald extends Context.Service<
  Herald,
  { readonly tell: (news: News) => Effect.Effect<void, Failure, Writer | Office> }
>()("wsctl/server/Herald") {}

/** What the first change of a call has to note as well, for whoever makes sure that nothing is changed twice. */
export const Claim = Context.Reference<Effect.Effect<void, Failure, Writer>>("wsctl/server/Claim", {
  defaultValue: () => Effect.void,
});

/** Runs an effect in a transaction. When it ends and everything is as it will be, others are told of what it did. */
export const operation = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const { transaction } = yield* Database;
    const { tell } = yield* Herald;
    const occasion = yield* Occasion;
    return yield* transaction(
      Effect.gen(function* () {
        yield* yield* Claim;
        const desk = yield* Ref.make<ReadonlyArray<News>>([]);
        const result = yield* Effect.provideService(effect, Newsdesk, desk);
        yield* Effect.forEach(yield* Ref.get(desk), tell, { discard: true });
        return result;
      }).pipe(Effect.provideService(Office, yield* Effect.flatMap(rules, officeOf)), following(occasion)),
    );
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

type Stored = typeof tables.customers.$inferSelect;

/** A customer that is there. An erased account is no customer, and what it keeps belongs to the books. */
export type Customer = Omit<Stored, "email" | "ownerId" | "status"> & {
  readonly email: Email;
  readonly ownerId: UserId;
  readonly status: CustomerStatus;
};

/** The customer of an account, unless it was erased. */
export const customerOf = ({ email, ownerId, status, ...rest }: Stored): Customer | undefined =>
  email === null || ownerId === null || status === "erased" ? undefined : { ...rest, email, ownerId, status };

/** The customer of an account, which is not there once it was erased. */
export const present = (stored: Stored) => asked(Effect.succeed(customerOf(stored)));

/** The customer whose record the operation has locked, as it was then. */
export class Account extends Context.Service<
  Account,
  { readonly customer: Customer; readonly currency: typeof tables.currencies.$inferSelect }
>()("wsctl/server/Account") {}

/**
 * Locks the accounts of several customers, in the same order whoever needs them, so that no two operations wait for each
 * other. An operation on more than one account does this first.
 */
export const lockAccounts = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const writer = yield* Writer;
  const { customers } = tables;
  return yield* writer
    .select()
    .from(customers)
    .where(inArray(customers.id, [...ids]))
    .orderBy(customers.id)
    .for("update");
});

/** Runs an effect on the locked account of a customer. */
export const withAccount =
  (id: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | NotFound | Failure, Writer | Exclude<R, Account>> =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      const customer = yield* present(
        yield* asked(first(writer.select().from(tables.customers).where(eq(tables.customers.id, id)).for("update"))),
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
        Effect.flatMap(
          asked(read.query.customers.findFirst({ where: { id }, with: { money: true } })),
          ({ money, ...stored }) => Effect.map(present(stored), (customer) => ({ customer, currency: money })),
        ),
      );
      return yield* Effect.provideServiceEffect(effect, Account, account);
    });

const HookIds = Schema.Array(HookId);

type Concerned = Pick<typeof tables.activities.$inferInsert, "customerId" | "userId">;

/**
 * Writes into the log what the operation does, and whom it concerns. The
 * hooks that wait for that get to know of it, `hook` whatever it waits for,
 * and the plugins that listen for it.
 */
const note = Effect.fn("audit")(function* (activity: Activity, concerned: Concerned, hook?: HookId) {
  const writer = yield* Writer;
  // Such calls are refused before they come here. Were one forgotten, nothing would be changed all the same.
  const actor = yield* Actor.pipe(
    Effect.filterOrFail(
      (one) => one._tag !== "Admin" || one.errand?.mayChange !== false,
      () => new Forbidden({ why: "looks_only" }),
    ),
    Effect.orDie,
  );
  const { activities, hooks } = tables;
  const waiting = writer
    .select({ ids: sql`coalesce(jsonb_agg(${hooks.id}), '[]')` })
    .from(hooks)
    .where(
      or(
        and(hooks.enabled, sql`${hooks.events} ? ${activity._tag}`),
        hook === undefined ? undefined : eq(hooks.id, hook),
      ),
    );
  const { id, ids } = yield* known(
    first(
      writer
        .insert(activities)
        .values({ ...columns(actor), ...concerned, activity, occasion: yield* Occasion })
        .returning({ id: activities.id, ids: sql`(${waiting})` }),
    ),
  );
  const found = yield* Effect.orDie(Schema.decodeUnknownEffect(HookIds)(ids));
  const desk = yield* Newsdesk;
  const { customerId = null, userId = null } = concerned;
  yield* Ref.update(desk, Array.append({ id, activity, customerId, userId, actor, hooks: found }));
});

/** Writes into the log what the operation does, and whose account it concerns. A hook that is named is told of it. */
export const audit = (activity: Activity, customerId: CustomerId | null = null, hook?: HookId) =>
  note(activity, { customerId }, hook);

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
  wordingFor({ language: settings.language, region: companyCountry(settings), timeZone: null }, settings),
);

/** An amount in the currency of the account. */
export const accountMoney = (amount: Amount.Amount) =>
  Effect.map(Account, ({ currency: { code, decimals } }): Money => ({ amount, currency: { code, decimals } }));

/**
 * Lets something that is done again and again fail without harm to what is done beside it. What went wrong is in the
 * log of the program. Whoever is stopped comes to no handler, so an interruption that one sees is a failure as any
 * other: what a driver or a plugin gives has interrupted itself.
 */
export const onItsOwn = <A, E, R>(effect: Effect.Effect<A, E, R>, problem: string): Effect.Effect<void, never, R> =>
  effect.pipe(
    Effect.asVoid,
    Effect.catchCause((cause) => Effect.logError(problem, cause)),
  );
