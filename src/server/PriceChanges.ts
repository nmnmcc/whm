/**
 * New prices, for the store or for what customers have already. A change is planned for a day. From then on every period
 * that begins costs the new price, so that nobody pays more for what is paid already, and customers can be told before.
 * Until it begins it can be withdrawn.
 */
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  Array,
  Effect,
  HashMap,
  Iterable,
  Number,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Result,
  Struct,
} from "effect";

import { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import type { MailState } from "#domain/Campaigns";
import * as Cycle from "#domain/Cycle";
import { agree, type Agreed } from "#domain/Discount";
import type { CustomerId, DomainId, MailId, PriceChangeId, ProductId, ServiceId } from "#domain/Ids";
import type { Currency, Quoted } from "#domain/Money";
import { pageOf, size } from "#domain/Page";
import {
  changed,
  earliestOf,
  PriceChange,
  type PriceChangeChoices,
  type PriceChangeCounts,
  type PriceChangeEntry,
  type PriceChangeOrder,
  type PriceChangePreview,
  type PriceChangeState,
  type PriceChangeTerms,
  type PriceChangeView,
  PricedServiceStatus,
  type PriceStep,
  Repriced,
  type RepricedEntry,
  type RepricedFilter,
  type RepricedItem,
  type RepricedState,
  Unmoved,
} from "#domain/PriceChanges";
import type { CustomerName, DomainName } from "#domain/Reference";
import type { CurrencyCode, Extension } from "#domain/Text";
import { OpenDomainStatus } from "#domain/Vocabulary";

import { actingAdmin } from "./Actor.ts";
import * as Announcements from "./Announcements.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { after, given } from "./database/Search.ts";
import { mailKept } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, known, Office, officeWording } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import * as Products from "./Products.ts";
import * as Receipts from "./Receipts.ts";
import { ofCustomer, ofPayer, ofProduct, ofService, serviceName } from "./Reference.ts";
import { lastStart } from "./Renewals.ts";

const { admins, currencies, customers, domains, priceChanges, priceNotices, repricedItems: items, services } = tables;

/** What can be chosen. */
export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  return {
    products: yield* read.query.products.findMany({
      columns: { id: true, name: true },
      orderBy: { position: "asc", id: "asc" },
    }),
    extensions: Array.map(
      yield* read.query.tlds.findMany({ columns: { tld: true }, orderBy: { position: "asc", tld: "asc" } }),
      Struct.get("tld"),
    ),
    currencies: yield* read.query.currencies.findMany({
      columns: { code: true, decimals: true },
      orderBy: { isDefault: "desc", code: "asc" },
    }),
    noticeDays: settings.priceNoticeDays,
  } satisfies PriceChangeChoices;
}).pipe(Effect.withSpan("PriceChanges.choices"));

/** A service or a domain that a change is asked about, as far as that decides what becomes of its price. */
interface Held {
  readonly what:
    | { readonly serviceId: ServiceId; readonly domainId: null }
    | { readonly serviceId: null; readonly domainId: DomainId };
  readonly customerId: CustomerId;
  /** The currency of its customer. */
  readonly money: Quoted;
  /** The cycle of a service or the years of a domain, for which it is paid at once. */
  readonly term: Cycle.Recurring | number;
  readonly months: number;
  readonly quantity: number;
  readonly now: Agreed;
  /** What it costs by the list of now. Nothing if it is not sold like this. */
  readonly listed: Agreed | null;
  readonly isPremium: boolean;
  readonly isPlanned: boolean;
  readonly isPromoted: boolean;
  /** The first day of a period that costs the new price, if there will be one. */
  readonly firstOn: CalendarDate.CalendarDate | null;
}

/** The same with what becomes of its price. */
interface Moved extends Held {
  readonly next: Agreed;
  readonly firstOn: CalendarDate.CalendarDate;
}

const quoted = Struct.pick(currencies, ["code", "decimals", "rate"]);

/** A list of which nothing is chosen leaves nothing out. */
const oneOf = (column: Parameters<typeof inArray>[0], chosen: ReadonlyArray<string>) =>
  chosen.length === 0 ? undefined : inArray(column, [...chosen]);

/** Which services or domains a change is asked about. */
const scopeOf = (change: PriceChange): Repriced =>
  PriceChange.match(change, {
    Held: ({ of }) => of,
    Product: ({ productId }) => Repriced.cases.Services.make({ products: [productId], cycles: [], statuses: [] }),
  });

const ofServices = ({ products, statuses }: Extract<Repriced, { _tag: "Services" }>) =>
  and(
    isNotNull(services.nextInvoice),
    oneOf(services.productId, products),
    oneOf(services.status, statuses.length === 0 ? PricedServiceStatus.literals : statuses),
  );

const ofDomains = ({ extensions, statuses }: Extract<Repriced, { _tag: "Domains" }>) =>
  and(
    oneOf(domains.extension, extensions),
    oneOf(domains.status, statuses.length === 0 ? OpenDomainStatus.literals : statuses),
  );

/** The first day of a period on a day or after it, if there is one before billing stops. */
const firstFrom = (
  day: CalendarDate.CalendarDate,
  start: CalendarDate.CalendarDate,
  next: (start: CalendarDate.CalendarDate) => Option.Option<CalendarDate.CalendarDate>,
  limits: ReadonlyArray<CalendarDate.CalendarDate | null> = [],
): CalendarDate.CalendarDate | null =>
  pipe(
    Iterable.unfold(Option.some(start), (from) => Option.map(from, (begins) => [begins, next(begins)] as const)),
    Iterable.findFirst((begins) => begins >= day),
    Option.filter((begins) => begins <= lastStart(limits, begins)),
    Option.getOrNull,
  );

/** What services cost by the list of now. Those that are alike are looked up once. */
const listedServices = Effect.fnUntraced(function* (
  found: ReadonlyArray<
    Pick<typeof services.$inferSelect, "choices" | "cycle" | "productId" | "quantity"> & Pick<Held, "money">
  >,
) {
  const wording = yield* officeWording;
  const kinds = Array.dedupe(
    Array.flatMap(found, ({ choices: chosen, cycle, money, productId, quantity }) =>
      productId === null ? [] : [{ choices: chosen, currency: money.code, cycle, productId, quantity }],
    ),
  );
  const sold = yield* Effect.forEach(Array.dedupe(Array.map(kinds, Struct.get("currency"))), (currency) =>
    Effect.map(
      Pricing.findProducts(Array.dedupe(Array.map(kinds, Struct.get("productId"))), currency),
      Array.map((product) => [{ currency, productId: product.id }, product] as const),
    ),
  );
  const products = HashMap.fromIterable(Array.flatten(sold));
  const prices = yield* Effect.forEach(kinds, ({ currency, productId, ...kind }) =>
    Option.match(HashMap.get(products, { currency, productId }), {
      onNone: () => Effect.succeedNone,
      onSome: (product) =>
        Pricing.list(product, { wording, seesHidden: true }, { ...kind, has: kind.choices }).pipe(
          Effect.map(({ fees }) => Option.some([{ currency, productId, ...kind }, agree(fees.price)] as const)),
          // It is not sold like this any more.
          Effect.catchTag("Refused", () => Effect.succeedNone),
        ),
    }),
  );
  return HashMap.fromIterable(Array.getSomes(prices));
});

const heldServices = Effect.fnUntraced(function* (
  scope: Extract<Repriced, { _tag: "Services" }>,
  day: CalendarDate.CalendarDate,
) {
  const { read } = yield* Database;
  const parents = alias(services, "parents");
  const found = yield* read
    .select({
      id: services.id,
      ...Struct.pick(services, [
        "customerId",
        "productId",
        "cycle",
        "quantity",
        "choices",
        "promotionId",
        "anchorDay",
        "nextInvoice",
        "completesOn",
        "endsOn",
      ]),
      now: services.recurringAmount,
      money: quoted,
      parentEndsOn: parents.endsOn,
      isPlanned: sql<boolean>`${exists(
        read
          .select({ one: sql`1` })
          .from(items)
          .where(and(eq(items.serviceId, services.id), eq(items.state, "planned"))),
      )}`,
    })
    .from(services)
    .innerJoin(customers, eq(customers.id, services.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .leftJoin(parents, eq(parents.id, services.parentId))
    .where(ofServices(scope))
    .orderBy(services.id);
  const listed = yield* listedServices(found);
  return Array.flatMap(found, (service): ReadonlyArray<Held> => {
    const { anchorDay, choices: chosen, completesOn, cycle, nextInvoice, productId, quantity } = service;
    if (!Cycle.isRecurring(cycle) || nextInvoice === null) return [];
    const price =
      productId === null
        ? Option.none()
        : HashMap.get(listed, { choices: chosen, currency: service.money.code, cycle, productId, quantity });
    return [
      {
        what: { serviceId: service.id, domainId: null },
        ...Struct.pick(service, ["customerId", "money", "quantity", "now", "isPlanned"]),
        term: cycle,
        months: Cycle.monthsOf(cycle),
        listed: Option.getOrNull(price),
        isPremium: false,
        isPromoted: Predicate.isNotNull(service.promotionId),
        firstOn: firstFrom(day, nextInvoice, (start) => Cycle.next(cycle, start, anchorDay), [
          completesOn,
          service.endsOn,
          service.parentEndsOn,
        ]),
      },
    ];
  });
});

const heldDomains = Effect.fnUntraced(function* (
  scope: Extract<Repriced, { _tag: "Domains" }>,
  day: CalendarDate.CalendarDate,
) {
  const { read } = yield* Database;
  const found = yield* read
    .select({
      id: domains.id,
      ...Struct.pick(domains, ["customerId", "extension", "years", "premium", "nextInvoice"]),
      now: domains.recurringAmount,
      money: quoted,
      groupId: customers.groupId,
      isPlanned: sql<boolean>`${exists(
        read
          .select({ one: sql`1` })
          .from(items)
          .where(and(eq(items.domainId, domains.id), eq(items.state, "planned"))),
      )}`,
    })
    .from(domains)
    .innerJoin(customers, eq(customers.id, domains.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(ofDomains(scope))
    .orderBy(domains.id);
  const buyers = Array.dedupe(Array.map(found, ({ groupId, money: { code } }) => ({ currency: code, groupId })));
  const offered = HashMap.fromIterable(
    yield* Effect.forEach(buyers, (buyer) =>
      Effect.map(Pricing.findExtensions(buyer), (extensions) => [buyer, extensions] as const),
    ),
  );
  const listedFor = (buyer: (typeof buyers)[number], extension: Extension, years: number) =>
    pipe(
      HashMap.get(offered, buyer),
      Option.flatMap(Array.findFirst(({ tld }) => tld === extension)),
      Option.flatMap(({ prices }) => Array.findFirst(prices, (price) => price.years === years)),
      Option.flatMap(({ renew }) => Option.fromNullishOr(renew)),
      Option.map(agree),
      Option.getOrNull,
    );
  return Array.map(found, ({ extension, groupId, id, nextInvoice, premium, years, ...domain }): Held => ({
    ...domain,
    what: { serviceId: null, domainId: id },
    term: years,
    months: 12 * years,
    quantity: 1,
    listed: listedFor({ currency: domain.money.code, groupId }, extension, years),
    isPremium: premium !== null,
    isPromoted: false,
    firstOn: firstFrom(day, nextInvoice, (start) => Option.some(CalendarDate.addYears(start, years))),
  }));
});

/** What a change makes of a price, or why it is not about it. */
type Asked = Agreed | Unmoved;

/** Changes what customers have: what is in another currency, for another time or at another price is left alone. */
const askedOfHeld =
  ({ currency, of, present, price }: Extract<PriceChange, { _tag: "Held" }>) =>
  (held: Held): Asked => {
    const terms: ReadonlyArray<Held["term"]> = Repriced.match(of, {
      Services: ({ cycles }) => cycles,
      Domains: ({ years }) => years,
    });
    if (held.money.code !== currency) return "currency";
    if (terms.length > 0 && !Array.contains(terms, held.term)) return "term";
    if (present === null ? held.now === 0 : held.now !== agree(present)) return "price";
    return changed(price, held.now);
  };

/** Changes a service by as much as its product: once for each that somebody has of it. */
const askedOfProduct =
  (
    { prices }: Extract<PriceChange, { _tag: "Product" }>,
    listed: ReadonlyArray<{ readonly currency: CurrencyCode; readonly cycle: string; readonly price: Amount }>,
  ) =>
  (held: Held): Asked => {
    const isOwn = (price: { readonly currency: CurrencyCode; readonly cycle: string }) =>
      price.currency === held.money.code && price.cycle === held.term;
    return pipe(
      Option.all([Array.findFirst(prices, isOwn), Array.findFirst(listed, isOwn)]),
      Option.match({
        onNone: () => held.now,
        onSome: ([next, now]) => agree(Amount.make(Math.max(0, held.now + (next.price - now.price) * held.quantity))),
      }),
    );
  };

/** What the store asks for a product now. */
const listedNow = (id: ProductId) =>
  Database.use(({ read }) =>
    read.query.prices.findMany({
      where: { productId: id },
      columns: { currency: true, cycle: true, price: true },
    }),
  );

/** What becomes of each price that a change is asked about. */
const reckon = Effect.fnUntraced(function* ({ change, day, sparesPromoted, sparesUnlisted }: PriceChangeTerms) {
  const scope = scopeOf(change);
  const isOnlyForStore = change._tag === "Product" && change.reach === "orders";
  const held = isOnlyForStore
    ? []
    : yield* Repriced.match(scope, {
        Services: (wanted) => heldServices(wanted, day),
        Domains: (wanted) => heldDomains(wanted, day),
      });
  const ask = change._tag === "Held" ? askedOfHeld(change) : askedOfProduct(change, yield* listedNow(change.productId));
  return Array.partition(
    Array.flatMap(held, (one): ReadonlyArray<Moved | Unmoved> => {
      const next = ask(one);
      if (Predicate.isString(next)) return [next];
      if (next === one.now) return [];
      if (one.isPremium) return ["premium"];
      if (one.isPlanned) return ["planned"];
      if (one.isPromoted ? sparesPromoted : sparesUnlisted && one.listed !== one.now)
        return [one.isPromoted ? "promoted" : "unlisted"];
      return one.firstOn === null ? ["ending"] : [{ ...one, next, firstOn: one.firstOn }];
    }),
    (one) => (Predicate.isString(one) ? Result.fail(one) : Result.succeed(one)),
  );
});

/** So many pay the same price for the same time. */
interface Paid extends Pick<Held, "money" | "months" | "now"> {
  readonly next: Agreed;
  readonly count: number;
}

const asMoney = ({ code, decimals }: Currency, price: Agreed) => ({
  amount: Amount.make(price),
  currency: { code, decimals },
});

/** What some prices come to by the month, before and after a change, in the default currency. */
const monthlyIn =
  (own: Quoted) =>
  (paid: ReadonlyArray<Paid>): PriceChangeEntry["monthly"] => {
    const sum = (which: "next" | "now") => ({
      amount: Amount.make(
        Math.round(
          Number.sumAll(
            Array.map(
              paid,
              ({ count: times, money: from, months, [which]: price }) =>
                (((price * times) / months) * own.rate * 10 ** (own.decimals - from.decimals)) / from.rate,
            ),
          ),
        ),
      ),
      currency: Struct.pick(own, ["code", "decimals"]),
    });
    return { now: sum("now"), next: sum("next") };
  };

/** The prices of now with what they become, the most frequent first. */
const stepsOf = Effect.map(Currencies.standard, (own) => (paid: ReadonlyArray<Paid>): ReadonlyArray<PriceStep> => {
  const monthly = monthlyIn(own);
  return pipe(
    Array.groupBy(paid, ({ money: { code }, months, next, now }) => `${code} ${months} ${now} ${next}`),
    Record.values,
    Array.map((alike) => ({
      months: alike[0].months,
      now: asMoney(alike[0].money, alike[0].now),
      next: asMoney(alike[0].money, alike[0].next),
      count: Number.sumAll(Array.map(alike, Struct.get("count"))),
      monthly: monthly(alike),
    })),
    Array.sortWith((step) => -step.count, Order.Number),
  );
});

const once = Array.map((moved: Moved): Paid => ({
  ...Struct.pick(moved, ["money", "months", "now", "next"]),
  count: 1,
}));

const byFirst = Order.mapInput(Order.String, ({ firstOn }: Moved) => firstOn);

/** The first and the last day on which one of them costs the new price for the first time. */
const beginsOf = (sorted: ReadonlyArray<{ readonly firstOn: CalendarDate.CalendarDate }>) =>
  Array.isReadonlyArrayNonEmpty(sorted) ? { first: sorted[0].firstOn, last: Array.lastNonEmpty(sorted).firstOn } : null;

/** What a query of items asks for to name them. */
const named = {
  customer: ofCustomer,
  service: ofService,
  domain: { columns: { id: true, name: true } },
} as const;

/** Something that gets another price, by name. It is a service or a domain, as the database sees to it. */
const itemFrom = ({
  customer,
  domain,
  firstOn,
  months,
  next,
  now,
  service,
}: Pick<Moved, "firstOn" | "months" | "next" | "now"> & {
  readonly customer: typeof CustomerName.Type & { readonly money: Currency };
  readonly service: Parameters<typeof serviceName>[0] | null;
  readonly domain: typeof DomainName.Type | null;
}): ReadonlyArray<RepricedItem> => {
  const { money: own, ...owner } = customer;
  const price = { customer: owner, months, now: asMoney(own, now), next: asMoney(own, next), firstOn };
  if (service !== null) return [{ ...price, what: { _tag: "Service", service: serviceName(service) } }];
  return domain === null ? [] : [{ ...price, what: { _tag: "Domain", domain } }];
};

/** So many are named before a change is planned. */
const shown = 10;

/** Names some of what gets another price. */
const naming = Effect.fnUntraced(function* (some: ReadonlyArray<Moved>) {
  const { read } = yield* Database;
  const those = <Key extends "domainId" | "serviceId">(which: Key) =>
    Array.filter(
      Array.map(some, ({ what }) => what[which]),
      Predicate.isNotNull,
    );
  const customer = { ...ofCustomer };
  const found = {
    services: yield* read.query.services.findMany({
      ...ofService,
      where: { id: { in: those("serviceId") } },
      with: { ...ofService.with, customer },
    }),
    domains: yield* read.query.domains.findMany({
      ...named.domain,
      where: { id: { in: those("domainId") } },
      with: { customer },
    }),
  };
  return Array.flatMap(some, (moved) => {
    const service = Option.getOrNull(Array.findFirst(found.services, ({ id }) => id === moved.what.serviceId));
    const domain = Option.getOrNull(Array.findFirst(found.domains, ({ id }) => id === moved.what.domainId));
    const owner = (service ?? domain)?.customer;
    if (owner === undefined) return [];
    return itemFrom({
      ...moved,
      customer: owner,
      service,
      domain: domain === null ? null : Struct.pick(domain, ["id", "name"]),
    });
  });
});

/** What a change would do. */
export const preview = Effect.fn("PriceChanges.preview")(function* (terms: PriceChangeTerms) {
  const [moved, reasons] = yield* reckon(terms);
  const paid = once(moved);
  const sorted = Array.sort(moved, byFirst);
  return {
    count: moved.length,
    customers: new Set(Array.map(moved, Struct.get("customerId"))).size,
    monthly: monthlyIn(yield* Currencies.standard)(paid),
    begins: beginsOf(sorted),
    prices: (yield* stepsOf)(paid),
    unmoved: Array.filterMap(Unmoved.literals, (reason) => {
      const number = Array.filter(reasons, (one) => one === reason).length;
      return number === 0 ? Result.failVoid : Result.succeed({ reason, count: number });
    }),
    items: yield* naming(Array.take(sorted, shown)),
  } satisfies PriceChangePreview;
});

/** Whether the store gets new prices by a change, and not only what customers have. */
const isForStore = (change: PriceChange): change is Extract<PriceChange, { _tag: "Product" }> =>
  change._tag === "Product" && change.reach !== "services";

/** So many are asked for, or written, at once. */
const most = 1000;

/** Has nobody invoice some customers until the operation ends, in an order that is always the same, so that no two wait for each other. */
const lock = Effect.fnUntraced(function* (ids: ReadonlyArray<CustomerId>) {
  const writer = yield* Writer;
  yield* Effect.forEach(
    Array.chunksOf(ids, most),
    (some) =>
      writer
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.id, some))
        .orderBy(customers.id)
        .for("update"),
    { discard: true },
  );
});

/** Writes down for each customer how many of their prices a change is about, or was. */
const auditEach = (
  _tag: "PriceChangeWithdrawn" | "PricesChanged",
  { change, day }: Pick<PriceChangeTerms, "change" | "day">,
  owners: ReadonlyArray<CustomerId>,
) =>
  Effect.forEach(
    Record.values(Array.groupBy(owners, (id) => id)),
    (own) => audit({ _tag, of: scopeOf(change)._tag, count: own.length, day }, own[0]),
    { discard: true },
  );

/** Tells the customers of a change, each in one mail. */
const tell = Effect.fnUntraced(function* (changeId: PriceChangeId) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now: noticedAt } = yield* Office;
  const mails = yield* writer
    .insert(priceNotices)
    .select(
      read
        .select({
          changeId: items.changeId,
          customerId: items.customerId,
          mailId: sql<MailId>`uuidv7()`.as("mail_id"),
        })
        .from(items)
        .where(and(eq(items.changeId, changeId), eq(items.state, "planned")))
        .groupBy(items.changeId, items.customerId),
    )
    .returning({ customerId: priceNotices.customerId, mailId: priceNotices.mailId });
  yield* Effect.forEach(
    mails,
    ({ customerId, mailId }) => mailKept(mailId, customerId, { _tag: "PricesChanged", customerId, changeId }),
    { discard: true },
  );
  yield* writer.update(priceChanges).set({ noticedAt }).where(eq(priceChanges.id, changeId));
});

/** Whether something is to be done for a change today: to tell customers of it, or to put its prices into the store. */
const isDue = (today: CalendarDate.CalendarDate) =>
  and(
    isNull(priceChanges.withdrawnAt),
    or(
      and(isNull(priceChanges.noticedAt), lte(priceChanges.noticeOn, today)),
      and(isNull(priceChanges.listedAt), isListing, lte(priceChanges.day, today)),
    ),
  );

/** The same as `isForStore`, of a row. */
const isListing = sql`${priceChanges.change} ->> '_tag' = 'Product' and ${priceChanges.change} ->> 'reach' <> 'services'`;

/** The changes for which something is to be done today. */
export const due = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return yield* read.select({ id: priceChanges.id }).from(priceChanges).where(isDue(today)).orderBy(priceChanges.id);
});

/** Does for a change what is to be done today. */
export const advance = Effect.fn("PriceChanges.advance")(function* (id: PriceChangeId) {
  const writer = yield* Writer;
  const { now: listedAt, today } = yield* Office;
  const change = yield* first(
    writer
      .select()
      .from(priceChanges)
      .where(and(eq(priceChanges.id, id), isDue(today)))
      .for("update"),
  );
  if (change === undefined) return;
  if (change.noticeOn !== null && change.noticedAt === null && change.noticeOn <= today) yield* tell(id);
  if (isForStore(change.change) && change.listedAt === null && change.day <= today) {
    yield* Products.reprice(change.change.productId, change.change.prices);
    yield* writer.update(priceChanges).set({ listedAt }).where(eq(priceChanges.id, id));
  }
  // From now on it is known, by a mail or in the store.
  yield* Announcements.release({ _tag: "PriceChange", id });
});

/** A change without the prices of the store that it leaves as they are. A price that is not there yet is none to change. */
const essential = Effect.fnUntraced(function* (change: PriceChange) {
  if (change._tag === "Held") return change;
  const listed = yield* listedNow(change.productId);
  const prices = yield* Effect.filter(change.prices, ({ currency, cycle, price }) =>
    Option.match(
      Array.findFirst(listed, (one) => one.currency === currency && one.cycle === cycle),
      { onNone: () => refuse("cycle_not_offered"), onSome: (now) => Effect.succeed(now.price !== price) },
    ),
  );
  return Array.isReadonlyArrayNonEmpty(prices) ? { ...change, prices } : yield* refuse("price_change_empty");
});

/** Plans a change, and does at once what is to be done today. */
export const plan = Effect.fn("PriceChanges.plan")(function* ({
  change: wanted,
  count: expected,
  notice,
  ...rest
}: PriceChangeOrder) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now: createdAt, settings, today } = yield* Office;
  if (rest.day < earliestOf({ today, days: settings.priceNoticeDays }, notice))
    return yield* refuse("price_notice_short");
  const terms = { ...rest, change: yield* essential(wanted) };
  const scope = scopeOf(terms.change);
  const owners = yield* Repriced.match(scope, {
    Services: (some) =>
      Effect.map(
        read.selectDistinct({ id: services.customerId }).from(services).where(ofServices(some)),
        Array.map(Struct.get("id")),
      ),
    Domains: (some) =>
      Effect.map(
        read.selectDistinct({ id: domains.customerId }).from(domains).where(ofDomains(some)),
        Array.map(Struct.get("id")),
      ),
  });
  yield* lock(Array.sort(owners, Order.String));
  const [moved] = yield* reckon(terms);
  if (moved.length !== expected) return yield* refuse("price_change_outdated");
  if (Array.isReadonlyArrayEmpty(moved) && !isForStore(terms.change)) return yield* refuse("price_change_empty");
  const { id } = yield* known(
    first(
      writer
        .insert(priceChanges)
        .values({
          change: terms.change,
          day: terms.day,
          monthly: monthlyIn(yield* Currencies.standard)(once(moved)),
          noticeOn: notice?.on ?? null,
          reason: notice?.reason ?? {},
          adminId: yield* actingAdmin,
          createdAt,
        })
        .returning({ id: priceChanges.id }),
    ),
  );
  yield* Effect.forEach(
    // Lists begin with the newest record, and here with what gets its new price first.
    Array.chunksOf(Array.reverse(Array.sort(moved, byFirst)), most),
    (some) =>
      writer.insert(items).values(
        Array.map(some, ({ what, ...one }) => ({
          changeId: id,
          ...what,
          ...Struct.pick(one, ["customerId", "now", "next", "months", "firstOn"]),
        })),
      ),
    { discard: true },
  );
  yield* auditEach("PricesChanged", terms, Array.map(moved, Struct.get("customerId")));
  yield* advance(id);
  return id;
});

/** Whether there is something of a change in a state. */
const hasItems = (read: Database["Service"]["read"], state: RepricedState) =>
  exists(
    read
      .select({ one: sql`1` })
      .from(items)
      .where(and(eq(items.changeId, priceChanges.id), eq(items.state, state))),
  );

/** The state of a change, which follows from its day and from what became of its prices. */
const stateOf = Effect.gen(function* () {
  const { read } = yield* Database;
  const { today } = yield* Office;
  return sql<PriceChangeState>`case when ${priceChanges.withdrawnAt} is not null then 'withdrawn'
    when ${priceChanges.day} > ${today} and not ${hasItems(read, "applied")} then 'planned'
    when ${hasItems(read, "planned")} or (${isListing} and ${priceChanges.listedAt} is null) then 'running'
    else 'done' end`;
});

/** Withdraws a change that has not begun. What was planned is not any more, and the customers can be told of another one. */
export const withdraw = Effect.fn("PriceChanges.withdraw")(function* (id: PriceChangeId) {
  const { read } = yield* Database;
  const writer = yield* Writer;
  const { now: withdrawnAt } = yield* Office;
  const change = yield* asked(first(writer.select().from(priceChanges).where(eq(priceChanges.id, id)).for("update")));
  const owners = yield* read.selectDistinct({ id: items.customerId }).from(items).where(eq(items.changeId, id));
  yield* lock(Array.sort(Array.map(owners, Struct.get("id")), Order.String));
  const [now] = yield* writer
    .select({ state: yield* stateOf })
    .from(priceChanges)
    .where(eq(priceChanges.id, id));
  yield* now?.state === "planned" ? Effect.void : refuse("price_change_begun");
  const dropped = yield* writer
    .update(items)
    .set({ state: "dropped" })
    .where(and(eq(items.changeId, id), eq(items.state, "planned")))
    .returning({ customerId: items.customerId });
  yield* writer.update(priceChanges).set({ withdrawnAt }).where(eq(priceChanges.id, id));
  yield* auditEach("PriceChangeWithdrawn", change, Array.map(dropped, Struct.get("customerId")));
});

/** The prices of some changes with what they become, by change. */
const paidIn = Effect.fnUntraced(function* (ids: ReadonlyArray<PriceChangeId>) {
  const { read } = yield* Database;
  return yield* read
    .select({
      changeId: items.changeId,
      money: quoted,
      months: items.months,
      now: items.now,
      next: items.next,
      count: count(),
    })
    .from(items)
    .innerJoin(customers, eq(customers.id, items.customerId))
    .innerJoin(currencies, eq(currencies.code, customers.currency))
    .where(inArray(items.changeId, [...ids]))
    .groupBy(items.changeId, currencies.code, items.months, items.now, items.next);
});

/** What became of the mails of some changes, by change. */
const mailsOf = Effect.fnUntraced(function* (ids: ReadonlyArray<PriceChangeId>) {
  const { read } = yield* Database;
  const states = read.$with("states").as(
    read
      .select({ changeId: priceNotices.changeId, state: (yield* Receipts.outcomeOf(priceNotices.mailId)).as("state") })
      .from(priceNotices)
      .where(inArray(priceNotices.changeId, [...ids])),
  );
  return yield* read
    .with(states)
    .select({ changeId: states.changeId, state: states.state, count: count() })
    .from(states)
    .groupBy(states.changeId, states.state);
});

type Row = Pick<typeof priceChanges.$inferSelect, "change" | "day" | "id" | "monthly"> & {
  readonly state: PriceChangeState;
};

/** The price that stands for a change: the only one of what customers have, or the first of a product. */
const theOne = (change: PriceChange, steps: ReadonlyArray<PriceStep>): Option.Option<PriceStep> =>
  PriceChange.match(change, {
    Held: () => (steps.length === 1 ? Array.head(steps) : Option.none()),
    Product: ({ prices: [{ currency, cycle, price }] }) =>
      Array.findFirst(
        steps,
        ({ months, next }) =>
          months === Cycle.monthsOf(cycle) && next.currency.code === currency && next.amount === price,
      ),
  });

/** The currency in which the prices of a change are told. */
const currencyOf = PriceChange.match({ Held: ({ currency }) => currency, Product: ({ prices }) => prices[0].currency });

/** What the list says of some changes. */
const entriesOf = Effect.fnUntraced(function* (rows: ReadonlyArray<Row>) {
  const { read } = yield* Database;
  const ids = Array.map(rows, Struct.get("id"));
  const steps = yield* stepsOf;
  const paid = yield* paidIn(ids);
  const mails = yield* mailsOf(ids);
  const told = yield* read
    .select(Struct.pick(currencies, ["code", "decimals"]))
    .from(currencies)
    .where(inArray(currencies.code, Array.dedupe(Array.map(rows, ({ change }) => currencyOf(change)))));
  const namedBy = ({ change }: Row) =>
    Repriced.match(scopeOf(change), { Services: ({ products }) => products, Domains: () => [] });
  const products = yield* read.query.products.findMany({
    ...ofProduct,
    where: { id: { in: Array.dedupe(Array.flatMap(rows, namedBy)) } },
    orderBy: { position: "asc", id: "asc" },
  });
  return yield* Effect.forEach(
    rows,
    Effect.fnUntraced(function* (row) {
      const { change } = row;
      const currency = yield* Effect.orDie(
        Effect.fromOption(Array.findFirst(told, ({ code }) => code === currencyOf(change))),
      );
      const own = Array.filter(paid, ({ changeId }) => changeId === row.id);
      return {
        ...Struct.pick(row, ["id", "change", "state", "day", "monthly"]),
        products: Array.filter(products, ({ id }) => Array.contains(namedBy(row), id)),
        count: Number.sumAll(Array.map(own, Struct.get("count"))),
        unreached: Number.sumAll(
          Array.map(
            Array.filter(
              mails,
              ({ changeId, state }) => changeId === row.id && (state === "failed" || state === "returned"),
            ),
            Struct.get("count"),
          ),
        ),
        currency,
        price: pipe(theOne(change, steps(own)), Option.map(Struct.pick(["now", "next"])), Option.getOrNull),
      } satisfies PriceChangeEntry;
    }),
  );
});

/** The changes, the newest first. */
export const list = Effect.fn("PriceChanges.list")(function* ({
  before,
  state: wanted,
}: {
  readonly before?: PriceChangeId;
  readonly state?: PriceChangeState;
}) {
  const { read } = yield* Database;
  const state = yield* stateOf;
  const { entries, isLast } = pageOf(
    yield* read
      .select({ ...Struct.pick(priceChanges, ["id", "change", "day", "monthly"]), state })
      .from(priceChanges)
      .where(
        and(
          before === undefined ? undefined : lt(priceChanges.id, before),
          wanted === undefined ? undefined : eq(state, wanted),
        ),
      )
      .orderBy(desc(priceChanges.id))
      .limit(size + 1),
  );
  return { entries: yield* entriesOf(entries), isLast };
});

const none: PriceChangeCounts = { planned: 0, running: 0, done: 0, withdrawn: 0 };

/** How many changes there are in each state. */
export const counts = Effect.gen(function* () {
  const { read } = yield* Database;
  const states = read.$with("states").as(read.select({ state: (yield* stateOf).as("state") }).from(priceChanges));
  const found = yield* read
    .with(states)
    .select({ state: states.state, number: count() })
    .from(states)
    .groupBy(states.state);
  return Array.reduce(found, none, (all, { number, state }): PriceChangeCounts => ({ ...all, [state]: number }));
}).pipe(Effect.withSpan("PriceChanges.counts"));

const unsettled: PriceChangeView["states"] = { planned: 0, applied: 0, dropped: 0 };
const unsent: PriceChangeView["mails"] = { waiting: 0, ordered: 0, sent: 0, returned: 0, failed: 0 };

export const view = Effect.fn("PriceChanges.view")(function* (id: PriceChangeId) {
  const { read } = yield* Database;
  const row = yield* asked(
    first(
      read
        .select({
          change: priceChanges,
          admin: admins.name,
          state: yield* stateOf,
        })
        .from(priceChanges)
        .leftJoin(admins, eq(admins.id, priceChanges.adminId))
        .where(eq(priceChanges.id, id)),
    ),
  );
  const { admin, change, state } = row;
  const [entry] = yield* entriesOf([{ ...change, state }]);
  const [of] = yield* read
    .select({
      customers: countDistinct(items.customerId),
      first: sql<CalendarDate.CalendarDate | null>`min(${items.firstOn})`,
      last: sql<CalendarDate.CalendarDate | null>`max(${items.firstOn})`,
    })
    .from(items)
    .where(eq(items.changeId, id));
  const owners = of?.customers ?? 0;
  const settled = yield* read
    .select({ state: items.state, number: count() })
    .from(items)
    .where(eq(items.changeId, id))
    .groupBy(items.state);
  const mails = Array.reduce(yield* mailsOf([id]), unsent, (all, mail): PriceChangeView["mails"] => ({
    ...all,
    [mail.state]: mail.count,
  }));
  return {
    ...(yield* known(Effect.succeed(entry))),
    customers: owners,
    begins: of === undefined || of.first === null || of.last === null ? null : { first: of.first, last: of.last },
    prices: (yield* stepsOf)(yield* paidIn([id])),
    notice: change.noticeOn === null ? null : { on: change.noticeOn, reason: change.reason },
    states: Array.reduce(settled, unsettled, (all, { number, state: each }): PriceChangeView["states"] => ({
      ...all,
      [each]: number,
    })),
    mails:
      change.noticeOn === null || change.noticedAt !== null || change.withdrawnAt !== null
        ? mails
        : { ...mails, waiting: owners },
    admin,
    ...Struct.pick(change, ["createdAt", "noticedAt", "listedAt", "withdrawnAt"]),
  } satisfies PriceChangeView;
});

/** The services and domains of a change, those that get their new price first before the others. */
export const entries = Effect.fn("PriceChanges.entries")(function* (
  changeId: PriceChangeId,
  { before, mail: wanted, state }: RepricedFilter,
) {
  const { read } = yield* Database;
  const change = yield* asked(
    read.query.priceChanges.findFirst({ where: { id: changeId }, columns: { noticeOn: true, noticedAt: true } }),
  );
  const outcome = yield* Receipts.outcomeOf(priceNotices.mailId);
  const mailed = (customerId: SQLWrapper) =>
    read
      .select({ one: sql`1` })
      .from(priceNotices)
      .where(and(eq(priceNotices.changeId, changeId), eq(priceNotices.customerId, customerId), eq(outcome, wanted)));
  const { entries: found, isLast } = pageOf(
    yield* read.query.repricedItems.findMany({
      where: {
        changeId,
        id: after(before),
        state: given(state),
        RAW: ({ customerId }) => given(wanted === undefined ? undefined : exists(mailed(customerId))),
      },
      with: named,
      orderBy: { id: "desc" },
      limit: size + 1,
    }),
  );
  const mails = yield* read
    .select({ customerId: priceNotices.customerId, state: outcome })
    .from(priceNotices)
    .where(
      and(
        eq(priceNotices.changeId, changeId),
        inArray(priceNotices.customerId, Array.dedupe(Array.map(found, Struct.get("customerId")))),
      ),
    );
  const mailOf = (customerId: CustomerId): MailState | null =>
    Option.match(
      Array.findFirst(mails, (mail) => mail.customerId === customerId),
      {
        onNone: () => (change.noticeOn !== null && change.noticedAt === null ? "waiting" : null),
        onSome: Struct.get("state"),
      },
    );
  return {
    isLast,
    entries: Array.flatMap(found, (item) =>
      Array.map(itemFrom(item), (own): RepricedEntry => ({
        ...own,
        id: item.id,
        state: item.state,
        mail: mailOf(item.customerId),
      })),
    ),
  };
});

/** A service with what else a mail says of its price. */
const ofTold = {
  columns: { ...ofService.columns, cycle: true },
  with: { product: { columns: { ...ofProduct.columns, taxable: true } } },
} as const;

/** What a customer is told of a change, as long as it is planned: the services and domains that get another price. */
export const toldOf = Effect.fn("PriceChanges.toldOf")(function* (changeId: PriceChangeId, customerId: CustomerId) {
  const { read } = yield* Database;
  const change = yield* asked(
    read.query.priceChanges.findFirst({ where: { id: changeId }, columns: { day: true, reason: true } }),
  );
  const own = yield* read.query.repricedItems.findMany({
    where: { changeId, customerId, state: "planned" },
    with: {
      customer: ofPayer,
      service: ofTold,
      domain: named.domain,
    },
    orderBy: { firstOn: "asc", id: "asc" },
  });
  return { ...change, items: yield* asked(Effect.succeed(Array.isReadonlyArrayNonEmpty(own) ? own : undefined)) };
});
