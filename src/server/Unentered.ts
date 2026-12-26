/**
 * What servers and registrars have and no record here knows. All of them are asked at once, and staff enter what belongs
 * to a customer: nothing is set up, registered or invoiced by it, but from then on it is billed.
 */
import { and, eq, isNull, or } from "drizzle-orm";
import { Array, Effect, HashSet, Option, Order, pipe, Record, Result, Schema, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree } from "#domain/Discount";
import { type NotFound, Refused } from "#domain/Errors";
import type { RegistrarName } from "#domain/Modules";
import { ownRegistrant, Registrant } from "#domain/Registrant";
import { extensionOf, likelyLanguage } from "#domain/Text";
import {
  type Entries,
  type EntriesResult,
  type Entry,
  type Hiding,
  Source,
  Thing,
  Unentered,
  type UnenteredView,
} from "#domain/Unentered";
import { DomainStatus } from "#domain/Vocabulary";

import * as Comparison from "./Comparison.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Entering from "./Entering.ts";
import { refuse } from "./Ledger.ts";
import * as Modules from "./Modules.ts";
import { type ModuleError, refusalOf } from "./modules/ModuleError.ts";
import type { Holding } from "./modules/Registrar.ts";
import { Account, asked, audit, inquiry, Office, operation, withAccount } from "./Operation.ts";
import { abilitiesOf } from "./plugins/Registry.ts";
import * as Pricing from "./Pricing.ts";
import { troubleOf } from "./Provisioning.ts";

const { putAside } = tables;

/** How many servers and registrars are asked at the same time. */
const atOnce = 8;

/** What a source has, or why it did not say. */
const heard = <R>(source: Source, telling: Effect.Effect<ReadonlyArray<Unentered>, ModuleError | Refused, R>) =>
  telling.pipe(
    Effect.map((found) => ({ found, silent: [] })),
    Effect.catchTag("ModuleError", (failure) =>
      Effect.succeed({ found: [], silent: [{ source, trouble: troubleOf(failure) }] }),
    ),
  );

const accountsOf = Effect.fnUntraced(
  function* (id: Effect.Success<typeof Comparison.listed>[number]) {
    const compared = yield* Comparison.view(id);
    const { module, name } = compared.server;
    if (compared._tag === "Unanswered") {
      return { found: [], silent: [{ source: Source.cases.Server.make({ id, name }), trouble: compared.trouble }] };
    }
    const { plans, stray } = compared;
    return {
      found: Array.map(stray, (one) =>
        Unentered.cases.Account.make({
          ...one,
          server: { id, name, module },
          productId: pipe(
            Array.findFirst(plans, (plan) => plan.name === one.account.plan),
            Option.map(Struct.get("productId")),
            Option.getOrNull,
          ),
        }),
      ),
      silent: [],
    };
    // A server that is removed at this moment has nothing any more.
  },
  Effect.catchTag("NotFound", () => Effect.succeed({ found: [], silent: [] })),
);

/** The domains of a registrar that no customer has here. One that has ended here is there again. */
const domainsOf = Effect.fnUntraced(function* (name: RegistrarName) {
  const { inventory } = yield* inquiry(Modules.registrar(name));
  const all: ReadonlyArray<Holding> =
    inventory === undefined
      ? []
      : yield* inventory.pipe(Modules.logged(name, "inventory", name, { customerId: null, matters: [] }));
  const { read } = yield* Database;
  const known = yield* inquiry(
    read.query.domains.findMany({
      columns: { name: true },
      where: {
        name: { in: Array.map(all, Struct.get("name")) },
        status: { notIn: [...DomainStatus.pick(["cancelled", "transferred_away"]).literals] },
      },
    }),
  );
  const ours = HashSet.fromIterable(Array.map(known, Struct.get("name")));
  return Array.flatMap(all, (holding) =>
    HashSet.has(ours, holding.name) ? [] : [Unentered.cases.Domain.make({ registrar: name, ...holding })],
  );
});

const registrarsThatTell = Effect.gen(function* () {
  return yield* Effect.filter(yield* Modules.registrarsInUse, (name) =>
    Effect.map(abilitiesOf(name), (abilities) => Array.contains(abilities ?? [], "inventory")),
  );
});

const thingOf = Unentered.match({
  Account: ({ account, server }) => Thing.cases.Account.make({ serverId: server.id, account: account.id }),
  Domain: ({ name, registrar }) => Thing.cases.Domain.make({ registrar, name }),
});

/** What staff can hide or enter, as the table of what is hidden has it. */
const rowOf = Thing.match({
  Account: ({ account, serverId }) => ({ serverId, registrar: null, name: account }),
  Domain: ({ name, registrar }) => ({ serverId: null, registrar, name }),
});

/** Asks all servers and registrars that can tell what they have. One that does not answer keeps nobody else from it. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const [servers, registrars] = yield* inquiry(Effect.all([Comparison.listed, registrarsThatTell]));
  const answers = yield* Effect.all(
    [
      ...Array.map(servers, accountsOf),
      ...Array.map(registrars, (name) => heard(Source.cases.Registrar.make({ name }), domainsOf(name))),
    ],
    { concurrency: atOnce },
  );
  const aside = yield* inquiry(read.query.putAside.findMany());
  const isHidden = (one: Unentered) => {
    const { name, registrar, serverId } = rowOf(thingOf(one));
    return Array.some(aside, (row) => row.name === name && row.registrar === registrar && row.serverId === serverId);
  };
  const [hidden, found] = Array.partition(
    Array.flatMap(answers, (answer): ReadonlyArray<Unentered> => answer.found),
    (one) => (isHidden(one) ? Result.succeed(one) : Result.fail(one)),
  );
  const products = yield* inquiry(
    read.query.products.findMany({
      columns: { id: true, name: true, module: true, payType: true },
      with: { prices: { columns: { cycle: true } } },
      orderBy: { position: "asc", id: "asc" },
    }),
  );
  const { now } = yield* inquiry(Office);
  const currency = yield* inquiry(Effect.map(Currencies.standard, Struct.pick(["code", "decimals"])));
  return {
    at: now,
    currency,
    found,
    hidden,
    silent: Array.flatMap(answers, Struct.get("silent")),
    products: Array.map(products, ({ id, module, name, payType, prices }) => ({
      id,
      name,
      module,
      cycles: payType === "recurring" ? Array.dedupe(Array.map(prices, Struct.get("cycle"))) : [payType],
    })),
  } satisfies UnenteredView;
}).pipe(Effect.withSpan("Unentered.view"));

/** Why something was not entered, or nothing if it was. */
type Outcome = Option.Option<Refused>;

/** A record that is not there any more keeps nothing else from being entered, and neither does a system that refuses. */
const settled = <A, R>(entering: Effect.Effect<A, ModuleError | NotFound | Refused, R>) =>
  entering.pipe(
    Effect.as<Outcome>(Option.none()),
    Effect.catchTags({
      Refused: (refused) => Effect.succeed<Outcome>(Option.some(refused)),
      NotFound: () => Effect.succeed<Outcome>(Option.some(new Refused({ rule: "reference_missing" }))),
      ModuleError: (error) => Effect.succeed<Outcome>(Option.some(refusalOf(error))),
    }),
  );

/** What everything that is entered begins with: it is paid for up to a day, and nothing of that is invoiced here. */
const paid = { firstAmount: Amount.zero, isInvoiced: false, gateway: null, notes: "" } as const;

const enterDomain = Effect.fnUntraced(function* ({
  customerId,
  name,
  nextDue,
  price,
  registrar: at,
}: Extract<Entry, { readonly _tag: "Domain" }>) {
  const registrar = yield* inquiry(Modules.registrar(at));
  const concern = { customerId, matters: [] };
  const { expiresOn, nameservers, status } = yield* registrar
    .find(name)
    .pipe(Modules.logged(at, "find", name, concern));
  const recorded =
    registrar.contacts === undefined
      ? Option.none()
      : Schema.decodeOption(Registrant)(
          (yield* registrar.contacts.get(name).pipe(Modules.logged(at, "contacts", name, concern))).registrant,
        );
  return yield* operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const { customer } = yield* Account;
        const { today } = yield* Office;
        if (customer.status === "closed") return yield* refuse("account_closed");
        // Whom the registry has says more than the account, but what it hides or lacks says nothing.
        const registrant = Option.orElse(recorded, () => ownRegistrant(customer));
        if (Option.isNone(registrant)) return yield* refuse("registrant_required");
        const extension = extensionOf(name);
        const listed = Option.isNone(extension)
          ? []
          : yield* Pricing.findExtensions(yield* Pricing.buyerOf(customer), [extension.value]);
        const usual = Array.findFirst(
          Array.flatMap(listed, ({ prices }) => prices),
          ({ years }) => years === 1,
        );
        const agreed = price ?? Option.getOrNull(Option.map(usual, Struct.get("renew")));
        if (agreed === null) return yield* refuse("domain_not_offered");
        return yield* Entering.enterDomain({
          ...paid,
          name,
          registrar: at,
          status,
          years: 1,
          agreed: agree(agreed),
          agreedExtras: [],
          expiresOn,
          nextDue: nextDue ?? expiresOn ?? CalendarDate.addYears(today, 1),
          registrant: registrant.value,
          language: likelyLanguage(name),
          nameservers,
          registeredOn: today,
        });
      }),
    ),
  );
});

/** A service of which no server tells, such as something that staff do by hand. */
const enterOther = ({
  customerId,
  cycle,
  domain,
  nextDue,
  price,
  productId,
}: Extract<Entry, { readonly _tag: "Other" }>) =>
  operation(
    withAccount(customerId)(
      Effect.gen(function* () {
        const { customer } = yield* Account;
        const { today } = yield* Office;
        if (customer.status === "closed") return yield* refuse("account_closed");
        const product = yield* asked(Pricing.findProduct(productId, customer.currency));
        const listed = yield* Pricing.list(product, yield* Pricing.buyerOf(customer), {
          choices: [],
          cycle,
          quantity: 1,
        });
        return yield* Entering.enterService({
          ...paid,
          item: { _tag: "Product", productId },
          quantity: 1,
          serverId: null,
          status: "active",
          domain,
          username: "",
          ip: "",
          billing: Cycle.isRecurring(cycle)
            ? {
                _tag: "Recurring",
                cycle,
                amount: agree(price ?? listed.fees.price),
                nextDue:
                  nextDue ?? CalendarDate.addMonths(today, Cycle.monthsOf(cycle), CalendarDate.dayOfMonth(today)),
                completesOn: null,
              }
            : { _tag: "Once", cycle },
          endsOn: null,
          overdueExempt: false,
          spareUntil: null,
          subscription: "",
          parentId: null,
          choices: listed.choices,
          registeredOn: today,
        });
      }),
    ),
  );

const together = (rows: ReadonlyArray<{ readonly name: string }>): string =>
  Array.join(Array.map(rows, Struct.get("name")), ", ");

/** Hides what is no customer's from the list, or shows it again. */
export const hide = Effect.fn("Unentered.hide")(function* ({ isHidden, things }: Hiding) {
  const writer = yield* Writer;
  const rows = Array.map(things, rowOf);
  if (isHidden) {
    const fresh = yield* writer.insert(putAside).values(rows).onConflictDoNothing().returning({ name: putAside.name });
    // Whoever hides what is hidden already has done nothing.
    if (Array.isReadonlyArrayNonEmpty(fresh)) yield* audit({ _tag: "UnenteredHidden", names: together(fresh) });
    return;
  }
  const isOneOf = Array.map(rows, ({ name, registrar, serverId }) =>
    and(
      eq(putAside.name, name),
      registrar === null ? isNull(putAside.registrar) : eq(putAside.registrar, registrar),
      serverId === null ? isNull(putAside.serverId) : eq(putAside.serverId, serverId),
    ),
  );
  const shown = yield* writer
    .delete(putAside)
    .where(or(...isOneOf))
    .returning({ name: putAside.name });
  if (Array.isReadonlyArrayNonEmpty(shown)) yield* audit({ _tag: "UnenteredShown", names: together(shown) });
});

/** What staff have entered something as, whether or not it is there. */
const nameOf = (entry: Entry): string =>
  entry._tag === "Account" ? entry.account : entry._tag === "Domain" ? entry.name : (entry.domain ?? "");

const calledIn = (entries: ReadonlyArray<Entry>, index: number): string =>
  Option.match(Array.get(entries, index), { onNone: () => "", onSome: nameOf });

/** Enters what staff have chosen, each on its own, and says what stays as it is. */
export const enter = Effect.fn("Unentered.enter")(function* ({ entries, hidden, ...options }: Entries) {
  const numbered = Array.map(entries, (entry, index) => ({ entry, index }));
  const accounts = Array.flatMap(numbered, ({ entry, index }) => (entry._tag === "Account" ? [{ entry, index }] : []));
  // Each server is asked once, whatever is entered of it.
  const ofServers = yield* Effect.forEach(
    Record.values(Array.groupBy(accounts, ({ entry }) => entry.serverId)),
    (some) =>
      Comparison.enterChosen(some[0].entry.serverId, Array.map(some, Struct.get("entry")), options).pipe(
        Effect.catchTags({
          Refused: (refused) => Effect.succeed(Array.map(some, (): Outcome => Option.some(refused))),
          NotFound: () =>
            Effect.succeed(Array.map(some, (): Outcome => Option.some(new Refused({ rule: "reference_missing" })))),
          ModuleError: (error) => Effect.succeed(Array.map(some, (): Outcome => Option.some(refusalOf(error)))),
        }),
        Effect.map((outcomes) => Array.zipWith(some, outcomes, ({ index }, outcome) => ({ index, outcome }))),
      ),
    { concurrency: atOnce },
  );
  const others = yield* Effect.forEach(numbered, ({ entry, index }) => {
    const answer = Effect.map((outcome: Outcome) => [{ index, outcome }]);
    if (entry._tag === "Account") return Effect.succeed([]);
    return entry._tag === "Domain" ? answer(settled(enterDomain(entry))) : answer(settled(enterOther(entry)));
  });
  const all = [...Array.flatten(ofServers), ...Array.flatten(others)];
  const left = Array.flatMap(all, ({ index, outcome }) =>
    Option.match(outcome, {
      onNone: () => [],
      onSome: ({ detail, rule }) => [
        { entry: index, name: calledIn(entries, index), rule, ...(detail === undefined ? {} : { detail }) },
      ],
    }),
  );
  if (Array.isReadonlyArrayNonEmpty(hidden)) yield* operation(hide({ things: hidden, isHidden: true }));
  return {
    entered: all.length - left.length,
    left: Array.sortWith(left, Struct.get("entry"), Order.Number),
  } satisfies EntriesResult;
});
