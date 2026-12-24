/**
 * What the tests of a plugin need: the systems that its modules speak to,
 * played by functions, the services that wsctl gives a module, a database with
 * the tables of wsctl and of the plugin, and what wsctl asks of modules: an
 * invoice to be paid, an account to be made on a server (`Panels`), and a
 * domain to be registered (`Registrars`).
 *
 * @since 0.1.0
 */
import { fileURLToPath } from "node:url";

import { NodeServices } from "@effect/platform-node";
import { PgliteClient } from "@effect/sql-pglite";
import { Array, Context, DateTime, Effect, Layer, MutableHashMap, Option, pipe, Record, Schema, String } from "effect";

import type { Address } from "#domain/Address";
import { Amount } from "#domain/Amount";
import { ActivityId, CustomerId, InvoiceId } from "#domain/Ids";
import type { Money } from "#domain/Money";
import { read, type VatNumber } from "#domain/TaxId";
import { CurrencyCode, Email } from "#domain/Text";
import { Database, Queries, Writer } from "#server/database/Database";
import { extensions } from "#server/database/Pglite";
import * as PgliteMigrations from "#server/database/PgliteMigrations";
import { currencies } from "#server/database/schema/catalog";
import { customers, users } from "#server/database/schema/customers";
import type { Gateway, Holder, Payable, Processor, Visitor } from "#server/modules/Gateway";
import { type Placed, verifyArea } from "#server/Places";
import { problems } from "#server/plugins/Loader";

import { type Heard, tell } from "./Activity.ts";
import type { GatewayKind, Kind, Settings } from "./Kinds.ts";
import type { Plugin } from "./Plugin.ts";
import { type Received, type Reply, services, simulate } from "./Systems.ts";

export * as Panels from "./PlayedPanels.ts";
export * as Registrars from "./PlayedRegistrars.ts";
export * from "./Systems.ts";

const migrated = Layer.effectDiscard(PgliteMigrations.migrations).pipe(
  Layer.provideMerge(PgliteClient.layer({ extensions })),
  Layer.provide(NodeServices.layer),
);

/** The tables of wsctl, made when the first test needs them. A copy of them opens in a fraction of the time that they take. */
const tables = Layer.build(migrated).pipe(
  Effect.flatMap((context) => Context.get(context, PgliteClient.PgliteClient).dumpDataDir("none")),
  Effect.scoped,
  Effect.orDie,
  Effect.uninterruptible,
  Effect.cached,
  Effect.runSync,
);

/**
 * A database in memory, which a test gives the modules that it opens, with
 * the tables of wsctl, and with those that the migrations in a folder make,
 * such as `new URL("../drizzle", import.meta.url)`.
 *
 * @since 0.1.0
 */
export const database = (migrations?: URL): Layer.Layer<Database> => {
  const added =
    migrations === undefined ? Effect.void : PgliteMigrations.migrate({ migrationsFolder: fileURLToPath(migrations) });
  const copied = Effect.map(tables, (loadDataDir) => PgliteClient.layer({ extensions, loadDataDir }));
  return Database.layer.pipe(
    Layer.provide(Layer.merge(Layer.effect(Queries, PgliteMigrations.drizzle), Layer.effectDiscard(added))),
    Layer.provide(Layer.merge(Layer.unwrap(copied), NodeServices.layer)),
    Layer.orDie,
  );
};

/**
 * An amount in a currency with so many decimals.
 *
 * @since 0.1.0
 */
export const money = (amount: number, code: string, decimals: number): Money => ({
  amount: Amount.make(amount),
  currency: { code: CurrencyCode.make(code), decimals },
});

/**
 * A customer, for whom a payment method can be kept.
 *
 * @since 0.1.0
 */
export const holder: Holder = {
  id: CustomerId.make("019b3a5e-0000-7000-8000-000000000007"),
  name: "Ada",
  email: Email.make("ada@example.com"),
  language: "en",
  country: null,
};

/**
 * An invoice of 123.45 dollars to be paid by its customer.
 *
 * @since 0.1.0
 */
export const payable: Payable = {
  payableId: InvoiceId.make("019b3a5e-0000-7000-8000-00000000002a"),
  number: "2026-0042",
  amount: money(123_45, "USD", 2),
  description: "Invoice 2026-0042",
  payer: holder,
  holder,
  returnUrl: new URL("https://my.example.com/invoices/42/return"),
  cancelUrl: new URL("https://my.example.com/invoices/42"),
  notifyUrl: new URL("https://my.example.com/api/gateways/any/notifications"),
};

/**
 * Adds a customer to the `database` of a test, to try what a plugin keeps of them. What its `holds` does is then done in a `transaction`, as wsctl does
 * it when an account is erased or joined with another.
 *
 * **Example** (Two customers)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Tables } from "@nmnmcc/wsctl/plugin"
 * import { customer, database } from "@nmnmcc/wsctl/plugin/testing"
 * import { Effect } from "effect"
 *
 * const counted = Effect.gen(function* () {
 *   yield* customer("Ada Lovelace")
 *   yield* customer("Grace Hopper")
 *   const { read } = yield* Tables.Database
 *   return yield* read.$count(Tables.customers)
 * })
 *
 * deepStrictEqual(await Effect.runPromise(counted.pipe(Effect.provide(database()))), 2)
 * ```
 *
 * @since 0.1.0
 */
export const customer = Effect.fnUntraced(function* (name: string) {
  const { transaction } = yield* Database;
  const { code, decimals } = payable.amount.currency;
  return yield* transaction(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.insert(currencies).values({ code, decimals }).onConflictDoNothing();
      const email = Email.make(`customer${yield* writer.$count(customers)}@example.com`);
      const person = { email, name, language: "en" } as const;
      const [owner] = yield* writer.insert(users).values(person).returning();
      const [added] = yield* writer
        .insert(customers)
        .values({ ...person, currency: code, ownerId: yield* Effect.fromNullishOr(owner?.id) })
        .returning({ id: customers.id });
      return yield* Effect.fromNullishOr(added?.id);
    }),
  );
}, Effect.orDie);

/**
 * An address as wsctl keeps one. One whose area its country does not have
 * stops the test.
 *
 * @since 0.1.0
 */
export const placed = (address: Address): Effect.Effect<Placed<Address>> => Effect.orDie(verifyArea(address));

/**
 * Someone at a computer, and someone at a telephone.
 *
 * @since 0.1.0
 */
export const computer: Visitor = {
  ip: "203.0.113.7",
  userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
};
export const telephone: Visitor = {
  ip: "203.0.113.8",
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
};

/**
 * Answers by method and path, and by the name of the request for an API that
 * has one address and names what it is asked in the body, as `{"…Request": …}`.
 * Of several for the same request each is given once, and the last one from then on.
 *
 * @since 0.1.0
 */
export type Answers = Readonly<Record<string, Array.NonEmptyReadonlyArray<Reply> | Reply>>;

const commandOf = ({ body, method, url }: Pick<Received, "body" | "method" | "url">): string =>
  Option.match(String.match(/^\{"(\w+Request)":/)(body), {
    onNone: () => `${method} ${url.pathname}`,
    onSome: ([, name]) => `${method} ${url.pathname} ${name}`,
  });

/** What a request said, apart from its path: in the address, in a form or in JSON. */
const parametersOf = ({ body, headers, url }: Received): Effect.Effect<Readonly<Record<string, Schema.Json>>> =>
  headers["content-type"] === "application/json"
    ? Effect.orDie(Schema.decodeEffect(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json)))(body))
    : Effect.succeed(Record.fromEntries([...url.searchParams, ...new URLSearchParams(body)]));

const missing = () => Effect.die("The gateway has no such function.");

/**
 * A gateway with every function. A test that calls one that the gateway lacks
 * is wrong.
 *
 * @since 0.1.0
 */
export const complete = (gateway: Gateway): Required<Processor> => ({
  element: "Stripe",
  currencies: [],
  isTest: false,
  keepsFromHolder: false,
  chargesAbsentOnly: false,
  paysFromKept: false,
  trial: missing(),
  checkout: missing,
  notified: missing,
  returned: missing,
  charge: missing,
  refund: missing,
  forget: missing,
  keep: missing,
  kept: missing,
  change: missing,
  answer: missing,
  accept: missing,
  disputesPage: new URL("https://pay.example/disputes"),
  balance: missing(),
  ...gateway,
});

/**
 * A payment provider whose system has an answer for each request, and the
 * requests that it was sent so far.
 *
 * @since 0.1.0
 */
export const play = Effect.fnUntraced(function* (kind: GatewayKind, settings: Schema.Json, answers: Answers) {
  const given = MutableHashMap.empty<string, number>();
  const { http, received } = yield* simulate((request) => {
    const command = commandOf(request);
    const count = Option.getOrElse(MutableHashMap.get(given, command), () => 0);
    MutableHashMap.set(given, command, count + 1);
    const known = pipe(
      Record.get(answers, command),
      Option.map(Array.ensure),
      Option.flatMap((replies) => Array.get(replies, Math.min(count, replies.length - 1))),
    );
    return Option.getOrElse(known, () => ({ status: 404, body: `{"error":{"type":"nobody expected ${command}"}}` }));
  });
  const context = yield* Layer.build(services(http));
  const open = (others: Schema.Json) => Effect.provide(kind.open(others), context);
  const opened = yield* open(settings);
  return {
    gateway: complete(opened),
    /** What the gateway offers, which may be less than every function. */
    offered: opened,
    /** Opens the same provider once more, as wsctl does each time that it needs it. */
    open: (others: Schema.Json) => Effect.map(open(others), complete),
    received,
    calls: Effect.flatMap(
      received,
      Effect.forEach((request) =>
        Effect.map(parametersOf(request), (parameters) => [commandOf(request), parameters] as const),
      ),
    ),
  };
});

/**
 * A VAT number as wsctl reads it from what someone entered.
 *
 * @since 0.1.0
 */
export const vatNumber = (text: string): VatNumber => Option.getOrThrow(read(text));

/**
 * A module of any kind, opened with `settings` and the services that wsctl
 * gives it, whose system answers with `answer`.
 *
 * @since 0.1.0
 */
export const open = Effect.fnUntraced(function* <Opened>(
  kind: Kind<Settings, Opened>,
  settings: Schema.Json,
  answer: (received: Received) => Reply | Effect.Effect<Reply> = () => ({ status: 500, body: null }),
) {
  const { http, received } = yield* simulate(answer);
  const opened = yield* Effect.provide(kind.open(settings), yield* Layer.build(services(http)));
  return {
    opened,
    received,
    calls: Effect.map(
      received,
      Array.map(({ method, url }) => `${method} ${url.pathname}`),
    ),
  };
});

/**
 * Tells a plugin of an activity, as wsctl does once the operation that did it
 * is done. Whatever system the plugin asks then answers with `answer`.
 *
 * **Example** (A plugin that greets those who open an account)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert"
 * import { Http, Plugin } from "@nmnmcc/wsctl/plugin"
 * import { database, hear, ok } from "@nmnmcc/wsctl/plugin/testing"
 * import { Effect } from "effect"
 *
 * const greeter = Plugin.make({
 *   name: "greeter",
 *   texts: { en: { about: "Greets new customers." } },
 *   provides: {},
 *   listens: {
 *     AccountCreated: ({ customerId }) =>
 *       Effect.gen(function* () {
 *         const { verifying } = yield* Http.Http
 *         yield* Effect.orDie(verifying.post(`https://greetings.example/${customerId}`))
 *       })
 *   }
 * })
 *
 * const told = await Effect.runPromise(
 *   hear(greeter, { _tag: "AccountCreated" }, () => ok("")).pipe(Effect.provide(database()))
 * )
 *
 * deepStrictEqual(told.length, 1)
 * ```
 *
 * @since 0.1.0
 */
export const hear = Effect.fnUntraced(function* (
  { listens = {} }: Plugin,
  activity: Heard["activity"],
  answer: (received: Received) => Reply | Effect.Effect<Reply> = () => ({ status: 500, body: null }),
) {
  const { http, received } = yield* simulate(answer);
  yield* tell(listens, activity._tag, {
    id: ActivityId.make("019b3a5e-0000-7000-8000-0000000000ac"),
    at: yield* DateTime.now,
    activity,
    customerId: holder.id,
    userId: null,
    actor: "system",
    actorId: null,
  }).pipe(Effect.provide(yield* Layer.build(services(http))));
  return yield* received;
}, Effect.scoped);

/**
 * What keeps a plugin from loading, as wsctl checks it: its words in every
 * language, its names, and the settings of its modules. A plugin that loads
 * has none.
 *
 * @since 0.1.0
 */
export const problemsOf = (plugin: Plugin): ReadonlyArray<string> => problems(plugin);
