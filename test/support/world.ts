/**
 * A whole installation for one test: an empty database, a clock that stands
 * still, and a panel, a registrar and a payment processor that are played in
 * memory. Jobs wait until the test has them done.
 */
import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { assert } from "@effect/vitest";
import { sql } from "drizzle-orm";
import {
  Array,
  ConfigProvider,
  Context,
  DateTime,
  Effect,
  FileSystem,
  HashMap,
  HashSet,
  Layer,
  Option,
  Redacted,
  Ref,
  Result,
  Schema,
} from "effect";
import { Kdf } from "effect/crypto";
import { Headers, HttpClient } from "effect/http";
import { RateLimiter } from "effect/persistence";
import { TestClock } from "effect/testing";

import * as Amount from "#domain/Amount";
import { CalendarDate } from "#domain/CalendarDate";
import * as CalendarDates from "#domain/CalendarDate";
import type { Cart, CartDomain, CartProduct } from "#domain/Cart";
import type { Recurring } from "#domain/Cycle";
import type { Information } from "#domain/Domains";
import {
  type AddonId,
  type CustomerId,
  type DomainId,
  type InvoiceId,
  PayableId,
  type ProductId,
  type ServiceId,
} from "#domain/Ids";
import { type Job, taskOf } from "#domain/Job";
import type { Message } from "#domain/Message";
import type { MachineAction } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Phone } from "#domain/Phone";
import { PaidCycle } from "#domain/Prices";
import * as Rate from "#domain/Rate";
import type { Registrant } from "#domain/Registrant";
import type { Settings } from "#domain/Settings";
import { CountryCode, CurrencyCode, Email, Extension, HostName, Slug } from "#domain/Text";
import { Actor, system } from "#server/Actor";
import { Storage } from "#server/Attachments";
import * as Daily from "#server/Daily";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Printer } from "#server/documents/Printer";
import { Printable } from "#server/documents/Sheet";
import * as Fulfilment from "#server/Fulfilment";
import { Jobs, make as makeJobs } from "#server/Jobs";
import * as Ledger from "#server/Ledger";
import { Mailboxes } from "#server/mail/Mailboxes";
import { type Letter, Mailer, type Route } from "#server/mail/Mailer";
import * as Modules from "#server/Modules";
import * as Authority from "#server/modules/Authority";
import * as Gateway from "#server/modules/Gateway";
import { banktransfer } from "#server/modules/gateways/BankTransfer";
import { Http } from "#server/modules/Http";
import { ModuleError, refused } from "#server/modules/ModuleError";
import * as Panel from "#server/modules/Panel";
import * as Registrar from "#server/modules/Registrar";
import { StandardRates } from "#server/modules/StandardRates";
import { known, first, operation, withAccount } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Payments from "#server/Payments";
import { Postman } from "#server/Postman";
import { Passwords } from "#server/security/Passwords";
import { Vault } from "#server/security/Vault";
import { Site } from "#server/Site";
import * as Worker from "#server/Worker";

import * as TestDatabase from "./database.ts";

export const usd = CurrencyCode.make("USD");
export const dollars = (cents: number): Money => ({
  amount: Amount.Amount.make(cents),
  currency: { code: usd, decimals: 2 },
});

export interface PanelAccount {
  readonly domain: string | null;
  readonly package: string;
  readonly password: string;
  readonly isSuspended: boolean;
  /** What only accounts have that wsctl did not make. */
  readonly email?: Email;
  readonly since?: CalendarDate;
  readonly reseller?: string;
}

interface RegisteredDomain {
  readonly expiresOn: CalendarDate;
  readonly nameservers: ReadonlyArray<HostName>;
  readonly isLocked: boolean;
  readonly status: Information["status"];
}

interface Waiting {
  readonly id: string | undefined;
  readonly job: Job;
}

interface MailboxContent {
  readonly validity: bigint;
  readonly mails: ReadonlyArray<{ readonly uid: number; readonly bytes: Uint8Array }>;
  /** Whether nothing can be deleted there. */
  readonly keeps: boolean;
}

/** What is outside of wsctl, as a test sees and changes it. */
export class Outside extends Context.Service<
  Outside,
  {
    readonly accounts: Ref.Ref<HashMap.HashMap<string, PanelAccount>>;
    readonly domains: Ref.Ref<HashMap.HashMap<HostName, RegisteredDomain>>;
    /** The tax numbers that the authority knows. */
    readonly taxIds: Ref.Ref<HashSet.HashSet<string>>;
    /** The tax rates that are published. */
    readonly rates: Ref.Ref<HashMap.HashMap<CountryCode, Rate.Rate>>;
    /** What every other system answers as long as it is set. */
    readonly trouble: Ref.Ref<ModuleError | undefined>;
    /** The calls that cost money or change something, in their order. */
    readonly calls: Ref.Ref<ReadonlyArray<string>>;
    readonly waiting: Ref.Ref<ReadonlyArray<Waiting>>;
    readonly mails: Ref.Ref<ReadonlyArray<Message>>;
    /** What the mail server took. */
    readonly letters: Ref.Ref<ReadonlyArray<Letter>>;
    /** The ways on which they went there, and those that were tried. Without one it is that of the environment. */
    readonly routes: Ref.Ref<ReadonlyArray<Route | null>>;
    /** What the mail server answers to letters for some addresses. */
    readonly returned: Ref.Ref<HashMap.HashMap<string, ModuleError>>;
    readonly mailbox: Ref.Ref<MailboxContent>;
  }
>()("wsctl/test/Outside") {
  static readonly layer = Layer.effect(
    this,
    Effect.all({
      accounts: Ref.make(HashMap.empty<string, PanelAccount>()),
      domains: Ref.make(HashMap.empty<HostName, RegisteredDomain>()),
      taxIds: Ref.make(HashSet.empty<string>()),
      rates: Ref.make(HashMap.empty<CountryCode, Rate.Rate>()),
      trouble: Ref.make<ModuleError | undefined>(undefined),
      calls: Ref.make<ReadonlyArray<string>>([]),
      waiting: Ref.make<ReadonlyArray<Waiting>>([]),
      mails: Ref.make<ReadonlyArray<Message>>([]),
      letters: Ref.make<ReadonlyArray<Letter>>([]),
      routes: Ref.make<ReadonlyArray<Route | null>>([]),
      returned: Ref.make(HashMap.empty<string, ModuleError>()),
      mailbox: Ref.make<MailboxContent>({ validity: 1n, mails: [], keeps: false }),
    }),
  );
}

type Outer = Outside["Service"];

/** Notes a call, which fails if there is trouble. */
const called = ({ calls, trouble }: Outer, call: string) =>
  Effect.gen(function* () {
    const error = yield* Ref.get(trouble);
    if (error !== undefined) return yield* error;
    return yield* Ref.update(calls, Array.append(call));
  });

const putAccount = ({ accounts }: Outer, username: string, account: PanelAccount) =>
  Ref.update(accounts, HashMap.set(username, account));

const changeAccount = Effect.fnUntraced(function* (
  outside: Outer,
  call: string,
  account: Panel.Account,
  values: Partial<PanelAccount>,
) {
  yield* called(outside, `${call} ${account.domain}`);
  const before = HashMap.get(yield* Ref.get(outside.accounts), account.username);
  if (Option.isNone(before)) return yield* refused("There is no such account.");
  return yield* putAccount(outside, account.username, { ...before.value, ...values });
});

/** A panel that keeps its accounts outside, with the plan of the product unless an option chooses another. */
const played = (outside: Outer, plan: string): Panel.Panel => ({
  create: (account) =>
    Effect.gen(function* () {
      yield* called(outside, `create ${account.domain}`);
      yield* putAccount(outside, account.username, {
        domain: account.domain,
        package: account.options["package"] ?? plan,
        password: Redacted.value(account.password),
        isSuspended: false,
      });
      return { username: account.username, data: { home: `/home/${account.username}` } };
    }),
  suspend: (account) => changeAccount(outside, "suspend", account, { isSuspended: true }),
  unsuspend: (account) => changeAccount(outside, "unsuspend", account, { isSuspended: false }),
  terminate: (account) =>
    Effect.andThen(
      called(outside, `terminate ${account.domain}`),
      Ref.update(outside.accounts, HashMap.remove(account.username)),
    ),
  change: (account) => changeAccount(outside, "change", account, { package: account.options["package"] ?? plan }),
  setPassword: (account) => changeAccount(outside, "password", account, { password: Redacted.value(account.password) }),
});

/** Virtual machines, which can also be started, shut down, restarted and reinstalled. */
const machines = (outside: Outer) =>
  Panel.define("proxmox", {
    usernameLength: 8,
    reservedPrefixes: [],
    test: () => called(outside, "test"),
    open: (_, { guest }) => {
      const acting = (action: MachineAction) => (account: Panel.Account) => changeAccount(outside, action, account, {});
      return {
        ...played(outside, guest),
        usage: () =>
          Effect.succeed({ diskMegabytes: 1536.4, diskLimit: 20_480, trafficMegabytes: null, trafficLimit: null }),
        act: {
          start: acting("start"),
          shutdown: acting("shutdown"),
          reboot: acting("reboot"),
          reinstall: acting("reinstall"),
        },
      };
    },
  });

const panel = (outside: Outer) =>
  Panel.define("cpanel", {
    usernameLength: 8,
    reservedPrefixes: ["test"],
    test: () => called(outside, "test"),
    signIn: ({ username }) => Effect.as(called(outside, `sign in ${username}`), new URL("https://whm.example/session")),
    accounts: () =>
      Effect.andThen(
        called(outside, "list"),
        Effect.map(Ref.get(outside.accounts), (all) =>
          Array.map(Array.fromIterable(all), ([username, account]): Panel.Listed => ({
            id: username,
            username,
            domain: Option.getOrNull(Schema.decodeUnknownOption(HostName)(account.domain)),
            name: "",
            company: "",
            email: account.email ?? null,
            plan: account.package,
            ip: "",
            suspended: account.isSuspended,
            since: account.since ?? null,
            reseller: account.reseller ?? null,
            data: {},
          })),
        ),
      ),
    open: (_, { package: plan }) => played(outside, plan),
  });

const inYears = (day: CalendarDate, years: number) =>
  CalendarDates.addMonths(day, 12 * years, CalendarDates.dayOfMonth(day));

const putDomain = ({ domains }: Outer, name: HostName, domain: RegisteredDomain) =>
  Ref.update(domains, HashMap.set(name, domain));

const findDomain = ({ domains }: Outer, name: HostName) =>
  Effect.flatMap(Ref.get(domains), (all) =>
    Option.match(HashMap.get(all, name), {
      onNone: () => refused("There is no such domain."),
      onSome: Effect.succeed,
    }),
  );

const changeDomain = Effect.fnUntraced(function* (
  outside: Outer,
  call: string,
  name: HostName,
  values: Partial<RegisteredDomain>,
) {
  yield* called(outside, `${call} ${name}`);
  yield* putDomain(outside, name, { ...(yield* findDomain(outside, name)), ...values });
});

const beginDomain = Effect.fnUntraced(function* (
  outside: Outer,
  call: string,
  { name, nameservers, years }: Registrar.Registration,
  status: RegisteredDomain["status"],
) {
  yield* called(outside, `${call} ${name}`);
  const now = yield* DateTime.now;
  const today = CalendarDates.ofInstant(DateTime.setZone(now, DateTime.zoneMakeNamedUnsafe("UTC")));
  yield* putDomain(outside, name, { expiresOn: inYears(today, years), nameservers, isLocked: true, status });
});

const registrar = (outside: Outer) =>
  Registrar.define("namesilo", () => ({
    check: (names) =>
      Effect.gen(function* () {
        yield* called(outside, "check");
        const all = yield* Ref.get(outside.domains);
        return Array.map(names, (name) => ({ name, isAvailable: !HashMap.has(all, name), isPremium: false }));
      }),
    register: (registration) => beginDomain(outside, "register", registration, "active"),
    transfer: (registration) => beginDomain(outside, "transfer", registration, "pending_transfer"),
    renew: (name, years, expiresOn) =>
      changeDomain(outside, `renew ${years}`, name, { expiresOn: inYears(expiresOn, years) }),
    find: (name) => findDomain(outside, name),
    setNameservers: (name, nameservers) => changeDomain(outside, "nameservers", name, { nameservers }),
    setLock: (name, isLocked) => changeDomain(outside, "lock", name, { isLocked }),
    authCode: (name) => Effect.as(findDomain(outside, name), Redacted.make("secret")),
  }));

const paidAt = ({ payableId, amount }: Gateway.Payable, reference: string): Gateway.Event => ({
  _tag: "Paid",
  payableId,
  reference,
  amount,
  fee: null,
  kept: null,
});

/** What a processor says in a notification. */
export const Reported = Schema.fromJsonString(
  Schema.Array(
    Schema.Union([
      Schema.TaggedStruct("Paid", {
        payableId: PayableId,
        reference: Schema.String,
        amount: Money,
        fee: Schema.NullOr(Money),
        kept: Schema.Null,
      }),
      Schema.TaggedStruct("Pending", { payableId: PayableId, reference: Schema.String }),
      Schema.TaggedStruct("Failed", { payableId: PayableId, reference: Schema.String, reason: Schema.String }),
      Schema.TaggedStruct("Refunded", { payment: Schema.String, reference: Schema.String, amount: Money }),
    ]),
  ),
);

const gateway = (outside: Outer) =>
  Gateway.define("stripe", () => ({
    trial: called(outside, "trial"),
    checkout: ({ number }) =>
      Effect.as(called(outside, `checkout ${number}`), {
        _tag: "Redirect",
        url: new URL(`https://pay.example/${number}`),
      }),
    // Someone who comes back without a session has not paid yet.
    returned: (payable, { session }) =>
      Effect.as(called(outside, `return ${payable.number}`), session === undefined ? [] : [paidAt(payable, session)]),
    notified: ({ body, headers }) =>
      headers["signature"] === "right"
        ? Effect.orDie(Schema.decodeEffect(Reported)(body))
        : refused("The signature is wrong."),
    // A bank takes some days for what it is asked.
    charge: (payable, token) =>
      Effect.as(called(outside, `charge ${payable.number}`), [
        Redacted.value(token) === "bank"
          ? { _tag: "Pending", payableId: payable.payableId, reference: `charge-${payable.number}` }
          : paidAt(payable, `charge-${payable.number}`),
      ]),
    refund: (payment, amount, key) =>
      Effect.as(called(outside, `refund ${payment}`), [
        { _tag: "Refunded", payment, reference: `back-${key}`, amount },
      ]),
    forget: (token) => called(outside, `forget ${Redacted.value(token)}`),
  }));

const authority = (outside: Outer) =>
  Authority.define("vies", () => ({
    check: ({ text }, asker) =>
      Effect.gen(function* () {
        yield* called(outside, `check ${text}`);
        return HashSet.has(yield* Ref.get(outside.taxIds), text)
          ? { isValid: true, name: "Ada Ltd", address: "Main street 1", reference: asker === null ? "" : asker.text }
          : Authority.notFound;
      }),
  }));

const mailer = (outside: Outer) => {
  const { letters, returned, routes } = outside;
  return Mailer.of({
    check: ({ from }) => called(outside, `check ${from}`),
    send: (route, letter) =>
      Effect.gen(function* () {
        yield* Ref.update(routes, Array.append(route));
        const answer = HashMap.get(yield* Ref.get(returned), letter.recipient);
        if (Option.isSome(answer)) return yield* answer.value;
        return yield* Ref.update(letters, Array.append(letter));
      }),
  });
};

/** Gives out no more than two mails at a time, so that a test sees what becomes of the others. */
const mailboxes = (outside: Outer) =>
  Mailboxes.of({
    open: ({ as, hostname }) =>
      Effect.gen(function* () {
        yield* called(outside, `open ${as?.user} at ${hostname}`);
        const { mails, validity } = yield* Ref.get(outside.mailbox);
        return {
          validity,
          waiting: Array.map(Array.take(mails, 2), ({ bytes, uid }) => ({ uid, size: bytes.length })),
          isMore: mails.length > 2,
          read: (wanted, bytes) =>
            Option.match(
              Array.findFirst(mails, ({ uid }) => uid === wanted),
              {
                onNone: () => refused("There is no such mail."),
                onSome: (mail) => Effect.succeed(mail.bytes.slice(0, bytes)),
              },
            ),
          remove: (done) =>
            Effect.gen(function* () {
              if ((yield* Ref.get(outside.mailbox)).keeps) return yield* refused("Nothing is deleted here.");
              return yield* Ref.update(outside.mailbox, (content) => ({
                ...content,
                mails: Array.filter(content.mails, ({ uid }) => uid !== done),
              }));
            }),
        };
      }),
  });

const jobs = ({ waiting }: Outer) =>
  makeJobs({
    offer: (job, options) =>
      Ref.update(waiting, (all) =>
        options !== undefined && Array.some(all, ({ id }) => id === options.id)
          ? all
          : Array.append(all, { id: options?.id, job }),
      ),
    take: () => () => Effect.die("Tests have jobs done with `work`."),
  });

/** Tests that need another system play it with `simulate`. */
const unplayed = HttpClient.make(() => Effect.die("Nothing outside has a part in the test."));

const absent = { open: () => Effect.die("This module has no part in the test.") };

const outer = Layer.mergeAll(
  Layer.effect(
    Panel.Panels,
    Effect.map(Outside, (outside) => {
      const other = { ...absent, usernameLength: 8, reservedPrefixes: [], test: () => Effect.void };
      return {
        cpanel: panel(outside),
        directadmin: other,
        hestiacp: other,
        hetzner: other,
        interworx: other,
        plesk: other,
        proxmox: machines(outside),
        pterodactyl: other,
        solusvm2: other,
        virtualizor: other,
      };
    }),
  ),
  Layer.effect(
    Registrar.Registrars,
    Effect.map(Outside, (outside) => ({ namesilo: registrar(outside), namecheap: absent, resellerclub: absent })),
  ),
  Layer.effect(
    Gateway.Gateways,
    Effect.map(Effect.all([Outside, banktransfer]), ([outside, transfer]) => ({
      stripe: gateway(outside),
      paypal: absent,
      banktransfer: transfer,
    })),
  ),
  Layer.effect(
    Authority.Authorities,
    Effect.map(Outside, (outside) => ({ vies: authority(outside), hmrc: absent })),
  ),
  Layer.effect(
    StandardRates,
    Effect.map(Outside, (outside) => ({
      on: (day) => Effect.andThen(called(outside, `rates ${day}`), Ref.get(outside.rates)),
    })),
  ),
  Layer.effect(Jobs, Effect.flatMap(Outside, jobs)),
  Layer.effect(Mailer, Effect.map(Outside, mailer)),
  Layer.effect(Mailboxes, Effect.map(Outside, mailboxes)),
  Layer.succeed(Http, Http.of({ verifying: unplayed, trusting: unplayed })),
  Layer.effect(
    Postman,
    Effect.map(Outside, ({ mails }) => ({ deliver: ({ message }) => Ref.update(mails, Array.append(message)) })),
  ),
);

const config = ConfigProvider.layer(
  ConfigProvider.fromEnv({
    env: { WSCTL_SECRET_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=", WSCTL_URL: "https://my.example" },
  }),
);

/** Checks some of the values of a record. */
export const isWith = (record: object | undefined, values: Readonly<Record<string, unknown>>) =>
  assert.deepInclude<Readonly<Record<string, unknown>>>({ ...record }, values);

/** The day on which every test begins. */
export const begin = CalendarDate.make("2025-01-15");

/** Makes it noon of a day. */
export const setDay = (day: string) =>
  TestClock.setTime(DateTime.toEpochMillis(DateTime.makeUnsafe(`${day}T12:00:00Z`)));

/** Changes rules of the operator. The others are those of a new installation. */
export const setRules = (rules: Partial<typeof Settings.Encoded>) =>
  operation(
    Writer.use((writer) =>
      writer
        .insert(tables.settings)
        .values({ key: "settings", value: rules })
        .onConflictDoUpdate({ target: tables.settings.key, set: { value: rules } }),
    ),
  );

const furnish = Effect.gen(function* () {
  yield* setDay(begin);
  const vault = yield* Vault;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer.insert(tables.currencies).values([
        { code: usd, decimals: 2, isDefault: true },
        { code: CurrencyCode.make("JPY"), decimals: 0, rate: 150 },
      ]);
      yield* writer.insert(tables.productGroups).values({ name: { en: "Hosting" }, slug: Slug.make("hosting") });
      yield* writer.insert(tables.servers).values({
        name: "One",
        module: "cpanel",
        hostname: HostName.make("one.example.net"),
        username: "root",
        secret: yield* vault.seal("server", Redacted.make("token")),
        nameservers: [],
      });
      yield* writer.insert(tables.tlds).values({ tld: Extension.make(".com"), registrar: "namesilo" });
      const price = Amount.Amount.make(1200);
      yield* writer.insert(tables.tldPrices).values({
        tld: Extension.make(".com"),
        currency: usd,
        years: 1,
        register: price,
        transfer: price,
        renew: price,
      });
    }),
  );
  yield* Modules.saveGateway({
    name: "stripe",
    enabled: true,
    settings: { secretKey: Redacted.make("sk"), webhookSecret: Redacted.make("whsec"), saveCards: true },
  });
  yield* Modules.saveRegistrar({
    name: "namesilo",
    enabled: true,
    settings: { apiKey: Redacted.make("key"), sandbox: false },
  });
  // Both were tried, which is no concern of any test.
  yield* Outside.use(({ calls }) => Ref.set(calls, []));
});

/**
 * The connections live in real time. Otherwise each day that a test skips
 * would run their timers once for every minute of it.
 */
const database = Layer.effectContext(TestClock.withLive(Layer.build(TestDatabase.layer)));

const limits = Layer.effectContext(
  TestClock.withLive(Layer.build(RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)))),
);

/** Every test keeps files in a directory of its own. */
const storage = Layer.unwrap(
  Effect.gen(function* () {
    const files = yield* FileSystem.FileSystem;
    const env = { WSCTL_DATA_DIR: yield* files.makeTempDirectoryScoped() };
    return Layer.provide(Storage.layer, ConfigProvider.layer(ConfigProvider.fromEnv({ env })));
  }),
).pipe(Layer.provide(NodeServices.layer));

export const Printed = Schema.fromJsonString(Printable);

/** Leaves sheets as they are, so that a test can read what would be on the paper. */
const printer = Layer.succeed(
  Printer,
  Printer.of({
    print: (printable) =>
      Effect.map(Effect.orDie(Schema.encodeEffect(Printed)(printable)), (json) => new TextEncoder().encode(json)),
  }),
);

/** Hashes that are cheap to make. */
const passwords = Passwords.layerOf(Kdf.argon2id({ memory: 64, passes: 1, parallelism: 1 }));

export const layer = Layer.effectDiscard(furnish).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      outer,
      Fulfilment.layer,
      Vault.layer,
      Site.layer,
      passwords,
      limits,
      storage,
      printer,
      Layer.succeed(Actor, system),
    ).pipe(Layer.provide(config), Layer.provideMerge(Layer.mergeAll(Outside.layer, database, NodeCrypto.layer))),
  ),
);

/** Has an operation done on the account of a customer. */
export const onAccount = <A, E, R>(id: CustomerId, effect: Effect.Effect<A, E, R>) =>
  operation(withAccount(id)(effect));

export const addCustomer = (name = "Ada Lovelace", values: Partial<typeof tables.customers.$inferInsert> = {}) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const count = yield* writer.$count(tables.customers);
      return yield* known(
        first(
          writer
            .insert(tables.customers)
            .values({
              email: Email.make(`customer${count}@example.com`),
              name,
              currency: usd,
              language: "en",
              ...values,
            })
            .returning(),
        ),
      );
    }),
  );

export const addGroup = (name: string, values: Partial<typeof tables.customerGroups.$inferInsert>) =>
  operation(
    Writer.use((writer) =>
      known(
        first(
          writer
            .insert(tables.customerGroups)
            .values({ name, discount: Rate.zero, ...values })
            .returning({ id: tables.customerGroups.id }),
        ),
      ),
    ),
  );

export interface Plan {
  readonly prices: Readonly<Partial<Record<PaidCycle, number>>>;
  readonly setup?: typeof tables.products.$inferInsert.setup;
  readonly package?: string;
  readonly values?: Partial<typeof tables.products.$inferInsert>;
}

const pricesOf = (prices: Plan["prices"]) =>
  Array.filterMap(PaidCycle.literals, (cycle) =>
    prices[cycle] === undefined
      ? Result.failVoid
      : Result.succeed({ currency: usd, cycle, price: Amount.Amount.make(prices[cycle]), setupFee: Amount.zero }),
  );

/** Puts a product on sale that the panel sets up when it is paid. */
export const addProduct = ({ prices, setup = "payment", package: plan = "starter", values = {} }: Plan) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const group = yield* known(writer.query.productGroups.findFirst());
      const count = yield* writer.$count(tables.products);
      const product = yield* known(
        first(
          writer
            .insert(tables.products)
            .values({
              groupId: group.id,
              name: { en: `Plan ${count + 1}` },
              slug: Slug.make(`plan-${count + 1}`),
              kind: "hosting",
              module: "cpanel",
              moduleSettings: {
                package: plan,
                dedicatedIp: false,
                reseller: false,
                resellerAccounts: null,
                resellerDiskGigabytes: null,
                resellerTrafficGigabytes: null,
                oversell: false,
                keepDns: false,
              },
              payType: "recurring",
              setup,
              ...values,
            })
            .returning(),
        ),
      );
      const rows = Array.map(pricesOf(prices), (price) => ({ ...price, productId: product.id }));
      if (rows.length > 0) yield* writer.insert(tables.prices).values(rows);
      return product.id;
    }),
  );

/** Lets two products be exchanged for each other. */
export const makeExchangeable = (one: ProductId, other: ProductId) =>
  operation(
    Writer.use((writer) =>
      writer.insert(tables.productUpgrades).values([
        { productId: one, upgradeId: other },
        { productId: other, upgradeId: one },
      ]),
    ),
  );

export const registrant: Registrant = {
  givenName: "Ada",
  familyName: "Lovelace",
  organization: "",
  email: Email.make("ada@example.com"),
  phone: Phone.make("+442079460000"),
  address: {
    country: CountryCode.make("GB"),
    area: "",
    locality: "London",
    district: "",
    postcode: "W1J 5RX",
    sortingCode: "",
    lines: ["12 St James's Square"],
  },
};

export const cartProduct = (productId: ProductId, cycle: Recurring = "monthly"): CartProduct => ({
  productId,
  cycle,
  domain: HostName.make("example.com"),
  choices: [],
  addons: [],
});

export const cartDomain = (name: string, values: Partial<CartDomain> = {}): CartDomain => ({
  name: HostName.make(name),
  kind: "register",
  years: 1,
  authCode: null,
  idProtection: false,
  nameservers: [],
  ...values,
});

/** Orders what is in a cart. */
export const order = (id: CustomerId, cart: Partial<Cart>, referrer: string | null = null) =>
  onAccount(
    id,
    Orders.place({
      cart: { products: [], domains: [], promotion: null, ...cart },
      registrant,
      gateway: null,
      notes: "",
      referrer,
    }),
  );

/** Pays an amount of an invoice, or what is left to pay. Answers whether the payment was new. */
export const pay = (invoice: Pick<Ledger.Invoice, "customerId" | "id">, reference: string, amount?: number) =>
  onAccount(
    invoice.customerId,
    Effect.gen(function* () {
      const now = yield* Ledger.invoiceOf(invoice.id);
      return yield* Ledger.receive(now, {
        gateway: "test",
        reference,
        amount: amount === undefined ? Ledger.balanceOf(now) : Amount.Amount.make(amount),
      });
    }),
  );

/** What the processor says in a notification. */
export const tell = Effect.fnUntraced(function* (...events: typeof Reported.Type) {
  const body = yield* Schema.encodeEffect(Reported)(events);
  yield* Payments.notified("stripe", { headers: Headers.fromInput({ signature: "right" }), body }, "192.0.2.1");
});

export const invoiceNow = (id: InvoiceId) =>
  Database.use(({ read }) => known(read.query.invoices.findFirst({ where: { id }, with: { items: true } })));

export const serviceNow = (id: ServiceId) =>
  Database.use(({ read }) => known(read.query.services.findFirst({ where: { id } })));

export const domainNow = (id: DomainId) =>
  Database.use(({ read }) => known(read.query.domains.findFirst({ where: { id } })));

export const creditOf = (id: CustomerId) =>
  Database.use(({ read }) =>
    Effect.map(known(read.query.customers.findFirst({ where: { id } })), ({ credit }): number => credit),
  );

/** The unpaid invoices of a customer, the oldest first. */
export const unpaid = (customerId: CustomerId) =>
  Database.use(({ read }) =>
    read.query.invoices.findMany({
      where: { customerId, status: "unpaid" },
      with: { items: true },
      orderBy: { id: "asc" },
    }),
  );

/** The jobs that wait, by the names under which people read about them. */
export const waiting = Outside.use(({ waiting: all }) =>
  Effect.map(Ref.get(all), (found) =>
    Array.map(
      Array.filter(found, ({ job }) => job._tag !== "Mail"),
      ({ job }) => taskOf(job),
    ),
  ),
);

/** Has the waiting jobs done, and those that follow from them. A job that shall be tried again later is dropped. */
export const work: Effect.Effect<void, never, Outside | Effect.Services<ReturnType<typeof Worker.handle>>> = Effect.gen(
  function* () {
    const { waiting: all } = yield* Outside;
    const next = yield* Ref.modify(all, (jobsNow) => [Array.head(jobsNow), Array.drop(jobsNow, 1)] as const);
    if (Option.isNone(next)) return;
    yield* Effect.exit(Worker.handle(next.value.job, 1));
    yield* Effect.suspend(() => work);
  },
);

/** Does the work of a day with everything that follows from it. */
export const liveThrough = (day: string) =>
  Effect.gen(function* () {
    yield* setDay(day);
    assert.strictEqual(yield* Daily.run, 0);
    yield* work;
  });

export const mailsOf = (tag: Message["_tag"]) =>
  Outside.use(({ mails }) => Effect.map(Ref.get(mails), (all) => Array.filter(all, ({ _tag }) => _tag === tag).length));

/** Orders a product, pays for it and has it set up. */
export const running = (customerId: CustomerId, productId: ProductId, cart: Partial<Cart> = {}, cycle?: Recurring) =>
  Effect.gen(function* () {
    const { invoice, order: placed } = yield* order(customerId, { products: [cartProduct(productId, cycle)], ...cart });
    if (invoice.status === "unpaid") yield* pay(invoice, `order-${placed.number}`);
    yield* work;
    const { read } = yield* Database;
    const service = yield* known(read.query.services.findFirst({ where: { orderId: placed.id } }));
    assert.strictEqual(service.status, "active");
    return service;
  });

/** A running virtual machine of a new customer, on a server of its own. */
export const runningMachine = Effect.gen(function* () {
  yield* operation(
    Effect.gen(function* () {
      const vault = yield* Vault;
      const writer = yield* Writer;
      yield* writer.insert(tables.servers).values({
        name: "Machines",
        module: "proxmox",
        hostname: HostName.make("pve.example.net"),
        username: "root@pam!billing",
        secret: yield* vault.seal("server", Redacted.make("token")),
        nameservers: [],
      });
    }),
  );
  const { id: customerId } = yield* addCustomer();
  const product = yield* addProduct({
    prices: { monthly: 1000 },
    values: {
      module: "proxmox",
      moduleSettings: {
        node: "pve1",
        guest: "lxc",
        template: "local:vztmpl/debian-12.tar.zst",
        clone: null,
        cores: 2,
        memoryMegabytes: 2048,
        diskGigabytes: 20,
        storage: "local-zfs",
        bridge: "vmbr0",
        cloudInit: false,
        start: true,
      },
    },
  });
  const { id } = yield* running(customerId, product);
  return { customerId, id };
});

/** Puts an add-on on sale for a product. */
export const addAddon = (productId: ProductId, price: number, setupFee: number, cycle: PaidCycle = "monthly") =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { id } = yield* known(
        first(
          writer
            .insert(tables.addons)
            .values({ name: { en: "Backups" } })
            .returning({ id: tables.addons.id }),
        ),
      );
      const addonId: AddonId = id;
      yield* writer.insert(tables.addonProducts).values({ addonId, productId });
      yield* writer.insert(tables.prices).values({
        addonId,
        currency: usd,
        cycle,
        price: Amount.Amount.make(price),
        setupFee: Amount.Amount.make(setupFee),
      });
      return addonId;
    }),
  );

export const addPayMethod = (customerId: CustomerId, token = "card") =>
  operation(
    Writer.use((writer) =>
      writer.insert(tables.payMethods).values({ customerId, gateway: "stripe", token, label: "4242", isDefault: true }),
    ),
  );

/** The domain of a test that has one. */
export const onlyDomain = Database.use(({ read }) => known(read.query.domains.findFirst()));

export const unreachable = new ModuleError({ reason: "Unreachable", detail: "No answer." });

/** Leaves the mark of a process that began to work on something some minutes ago and did not finish. */
export const leaveLease = (subject: string, minutesAgo: number) =>
  operation(
    Writer.use((writer) =>
      writer
        .insert(tables.leases)
        .values({ subject, holder: sql`uuidv7()`, until: sql`now() + make_interval(mins => ${20 - minutesAgo})` })
        .onConflictDoUpdate({ target: tables.leases.subject, set: { until: sql`excluded.until` } }),
    ),
  );
