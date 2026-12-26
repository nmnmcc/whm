/**
 * What extensions cost customers beside what they cost the operator, and the
 * rules that make the one from the other. A rule stays with its extension, so
 * that its prices can follow once a registrar asks something else.
 */
import { and, count, desc, eq, ilike, inArray, isNull, lt, max, sql } from "drizzle-orm";
import { Array, Effect, HashMap, Option, Predicate, Record, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { type Asked, Kind, marginOf, mostUsed, type PriceRule, stepsOf, type Yearly } from "#domain/Costs";
import { NotFound } from "#domain/Errors";
import type {
  CostChange,
  CostChangeFilter,
  CostState,
  ExtensionEntry,
  ExtensionLook,
  ExtensionOffers,
  ExtensionPricing,
  PriceProposal,
  UnsoldExtension,
} from "#domain/ExtensionPrices";
import { type ExtensionStarts, overYears, type WantedExtensions } from "#domain/Extensions";
import type { RegistrarName } from "#domain/Modules";
import { convert } from "#domain/Money";
import { type OwnAmount, worth } from "#domain/OwnAmount";
import { pageOf, size } from "#domain/Page";
import type { CurrencyCode, Extension } from "#domain/Text";
import { type DomainExtra, LiveDomainStatus } from "#domain/Vocabulary";

import * as Costs from "./Costs.ts";
import * as Currencies from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { last } from "./database/Position.ts";
import { costChanges, domainExtras, domains, registrarCosts, tldPrices, tlds } from "./database/schema/index.ts";
import { containing } from "./database/Search.ts";
import * as Extensions from "./Extensions.ts";
import { refuse } from "./Ledger.ts";
import { audit, operation } from "./Operation.ts";
import * as Taxes from "./Taxes.ts";

/** What is needed to compare costs with prices. */
const books = Effect.gen(function* () {
  const currencies = yield* Currencies.list;
  const own = yield* Currencies.standard;
  const contained = yield* Taxes.inDomains;
  return { currencies, own, contained, exchange: Currencies.exchange(currencies) };
});
type Books = Effect.Success<typeof books>;
type Currency = Books["own"];

const each = <A>(of: (kind: Kind) => A): Readonly<Record<Kind, A>> => ({
  register: of("register"),
  transfer: of("transfer"),
  renew: of("renew"),
  redemption: of("redemption"),
});

const nothing: Yearly = each(() => null);

/** An extension with what everyone pays for it, and what the operator does. */
interface Subject {
  readonly tld: Extension;
  /** What its registrar asks. */
  readonly asked: { readonly costs: Asked } | null;
  /** What staff have entered for it. */
  readonly cost: OwnAmount | null;
  readonly prices: ReadonlyArray<
    Pick<typeof tldPrices.$inferSelect, "currency" | "register" | "renew" | "transfer" | "years">
  >;
  readonly fees: ReadonlyArray<{ readonly currency: CurrencyCode; readonly redemption: Amount.Amount | null }>;
}

/** What a year costs the operator. The registrar knows it better than staff do. */
const costsIn = ({ exchange, own }: Books, { asked, cost }: Pick<Subject, "asked" | "cost">, to: Currency): Yearly => {
  if (Predicate.isNotNull(asked)) return each((kind) => exchange(asked.costs[kind], to));
  const year = Predicate.isNull(cost) ? null : worth(cost, own, to);
  return { register: year, transfer: year, renew: year, redemption: null };
};

const isKnown = (costs: Yearly): boolean => Array.some(Kind.literals, (kind) => Predicate.isNotNull(costs[kind]));

/** What a year costs, for so many years at once. A redemption is paid once. */
const lasting = (yearly: Yearly, years: number): Yearly => ({
  ...yearly,
  ...Option.match(Array.last(overYears(yearly, years)), { onNone: () => ({}), onSome: Struct.omit(["years"]) }),
});

const pricesIn = (
  { fees, prices }: Pick<Subject, "fees" | "prices">,
  currency: CurrencyCode,
  years: number,
): Yearly => ({
  ...nothing,
  ...Option.match(
    Array.findFirst(prices, (price) => price.currency === currency && price.years === years),
    { onNone: () => ({}), onSome: Struct.pick(["register", "transfer", "renew"]) },
  ),
  redemption: Option.match(
    Array.findFirst(fees, (fee) => fee.currency === currency),
    { onNone: () => null, onSome: Struct.get("redemption") },
  ),
});

/** What is left of a price, if both it and its cost are known. */
const leftOf = ({ contained }: Books, price: Amount.Amount | null, cost: Amount.Amount | null) =>
  Predicate.isNull(price) || Predicate.isNull(cost) ? null : marginOf(price, cost, contained);

const marginsOf = (all: Books, prices: Yearly, costs: Yearly): Yearly =>
  each((kind) => leftOf(all, prices[kind], costs[kind]));

/**
 * What a rule makes of the costs in one currency. A price whose cost nobody
 * knows stays as it is, and so does a higher one if prices are only raised.
 */
const madeIn = (all: Books, rule: PriceRule, subject: Subject, to: Currency) => {
  const costs = costsIn(all, subject, to);
  const steps = each((kind) => {
    const cost = costs[kind];
    return Predicate.isNull(cost) ? null : stepsOf(cost, rule, { own: all.own, to, contained: all.contained });
  });
  const settled = (made: Amount.Amount | null, before: Amount.Amount | null, isOpen: boolean) => {
    if (Predicate.isNull(made)) return isOpen ? before : null;
    return rule.onlyRaises && Predicate.isNotNull(before) ? Amount.max(made, before) : made;
  };
  const year = each((kind) => steps[kind]?.price ?? null);
  const { redemption: fee } = pricesIn(subject, to.code, 1);
  return {
    currency: to.code,
    steps,
    prices: Array.map(overYears(year, rule.years), ({ years, ...made }) => {
      const before = pricesIn(subject, to.code, years);
      return {
        years,
        // A new domain is renewed in the years after its first.
        register: settled(made.register, before.register, costs.register === null || costs.renew === null),
        transfer: settled(made.transfer, before.transfer, costs.transfer === null),
        renew: settled(made.renew, before.renew, costs.renew === null),
      };
    }),
    redemption: rule.redemption ? settled(year.redemption, fee, costs.redemption === null) : fee,
  };
};

/** What a year costs of what a rule has made. */
const yearIn = ({ prices, redemption }: ReturnType<typeof madeIn>): Yearly => ({
  ...nothing,
  ...Option.match(Array.head(prices), {
    onNone: () => ({}),
    onSome: Struct.pick(["register", "transfer", "renew"]),
  }),
  redemption,
});

const forEveryone = { where: { groupId: { isNull: true as const } } };

/** Extensions that are sold here, in the order of the store. */
const soldAmong = Effect.fnUntraced(function* (extensions: ReadonlyArray<Extension>) {
  const { read } = yield* Database;
  return yield* read.query.tlds.findMany({
    columns: { tld: true, cost: true, rule: true },
    with: { asked: { columns: { costs: true } }, prices: forEveryone, fees: forEveryone },
    where: { tld: { in: [...extensions] } },
    orderBy: { position: "asc", tld: "asc" },
  });
});

/** Extensions that are sold here or that a registrar has. */
const subjectsOf = Effect.fnUntraced(function* ({ extensions, registrar }: Omit<ExtensionPricing, "rule">) {
  const { read } = yield* Database;
  const sold = yield* soldAmong(extensions);
  const others = Array.difference(extensions, Array.map(sold, Struct.get("tld")));
  const found =
    Predicate.isNull(registrar) || Array.isReadonlyArrayEmpty(others)
      ? []
      : yield* read.query.registrarCosts.findMany({
          where: { registrar, tld: { in: others } },
          orderBy: { tld: "asc" },
        });
  if (found.length < others.length) return yield* new NotFound();
  return {
    sold,
    unsold: Array.map(found, ({ costs, tld }): Subject => ({
      tld,
      asked: { costs },
      cost: null,
      prices: [],
      fees: [],
    })),
  };
});

/** How many domains customers have with each extension. */
const held = Database.use(({ read }) =>
  read
    .select({ tld: domains.extension, domains: count() })
    .from(domains)
    .where(inArray(domains.status, LiveDomainStatus.literals))
    .groupBy(domains.extension),
).pipe(
  Effect.map((found) => {
    const all = HashMap.fromIterable(Array.map(found, (one) => [one.tld, one.domains] as const));
    return (extension: Extension) => Option.getOrElse(HashMap.get(all, extension), () => 0);
  }),
);

/** How many domains with each extension have each extra. */
const heldExtras = Database.use(({ read }) =>
  read
    .select({ tld: domains.extension, extra: domainExtras.extra, domains: count() })
    .from(domainExtras)
    .innerJoin(domains, eq(domains.id, domainExtras.domainId))
    .where(and(eq(domainExtras.status, "active"), inArray(domains.status, LiveDomainStatus.literals)))
    .groupBy(domains.extension, domainExtras.extra),
).pipe(
  Effect.map((found) => {
    const all = HashMap.fromIterable(Array.map(found, (one) => [`${one.tld} ${one.extra}`, one.domains] as const));
    return (extension: Extension, extra: DomainExtra) =>
      Option.getOrElse(HashMap.get(all, `${extension} ${extra}`), () => 0);
  }),
);

/** A registrar has each extension once. */
const keyOf = ({ registrar, tld }: { readonly registrar: string | null; readonly tld: string }) =>
  `${registrar} ${tld}`;

/** All extensions in the order of the store. */
export const list = Effect.fn("ExtensionPrices.list")(function* ({ currency, years = 1 }: ExtensionLook) {
  const { read } = yield* Database;
  const all = yield* books;
  const to = yield* Currencies.chosen(currency);
  const domainsWith = yield* held;
  const extrasWith = yield* heldExtras;
  const where = { currency: to.code, groupId: { isNull: true as const } };
  const found = yield* read.query.tlds.findMany({
    with: {
      asked: { columns: { costs: true } },
      categories: { columns: { id: true }, orderBy: { position: "asc", id: "asc" } },
      prices: { where: { ...where, years } },
      fees: { where },
    },
    orderBy: { position: "asc", tld: "asc" },
  });
  const changed = yield* read
    .select({ registrar: costChanges.registrar, tld: costChanges.tld, changedAt: max(costChanges.changedAt) })
    .from(costChanges)
    .groupBy(costChanges.registrar, costChanges.tld);
  const changeOf = HashMap.fromIterable(Array.map(changed, (one) => [keyOf(one), one.changedAt] as const));
  return Array.map(found, ({ categories, registrar, rule, tld, ...subject }): ExtensionEntry => {
    const prices = pricesIn(subject, to.code, years);
    const costs = lasting(costsIn(all, subject, to), years);
    const had = (extra: DomainExtra) => ({
      price: subject.fees[0]?.[extra] ?? null,
      domains: extrasWith(tld, extra),
    });
    return {
      extension: tld,
      registrar,
      ...Struct.pick(subject, ["acceptanceRequired", "authCodeRequired", "isOnSale", "label"]),
      categories: Array.map(categories, Struct.get("id")),
      prices,
      costs,
      margins: marginsOf(all, prices, costs),
      changedAt: Option.getOrNull(HashMap.get(changeOf, keyOf({ registrar, tld }))),
      rule,
      domains: domainsWith(tld),
      extras: { idProtection: had("idProtection"), records: had("records"), forwards: had("forwards") },
    };
  });
});

/** What is known about the costs of extensions, and the taxes that prices contain. */
export const state = Effect.gen(function* () {
  return { registrars: yield* Costs.registrarsAsked, taxes: yield* Taxes.inDomains } satisfies CostState;
}).pipe(Effect.withSpan("ExtensionPrices.state"));

/** What a registrar has that is not sold here. */
export const unsold = Effect.fn("ExtensionPrices.unsold")(function* (registrar: RegistrarName) {
  const { read } = yield* Database;
  const all = yield* books;
  const found = yield* read
    .select({ tld: registrarCosts.tld, costs: registrarCosts.costs })
    .from(registrarCosts)
    .leftJoin(tlds, eq(tlds.tld, registrarCosts.tld))
    .where(and(eq(registrarCosts.registrar, registrar), isNull(tlds.tld)))
    .orderBy(registrarCosts.tld);
  return Array.map(found, ({ costs, tld }): UnsoldExtension => ({
    extension: tld,
    costs: costsIn(all, { asked: { costs }, cost: null }, all.own),
  }));
});

/** The rule that most extensions have. */
const mostRule = Database.use(({ read }) =>
  read.query.tlds.findMany({ columns: { rule: true }, where: { rule: { isNotNull: true } } }),
).pipe(Effect.map((found) => mostUsed(Array.flatMap(found, ({ rule }) => Array.fromNullishOr(rule)))));

/** What registrars ask for some extensions, whether these are here or not. */
const askedFor = Effect.fnUntraced(function* (extensions: ReadonlyArray<Extension>) {
  const { read } = yield* Database;
  const found = yield* read.query.registrarCosts.findMany({
    where: { tld: { in: [...extensions] } },
    orderBy: { registrar: "asc" },
  });
  return (extension: Extension) => Array.filter(found, ({ tld }) => tld === extension);
});

/** What is known about extensions that somebody thinks of taking up. */
export const offers = Effect.fn("ExtensionPrices.offers")(function* ({ extensions }: WantedExtensions) {
  const all = yield* books;
  const here = Array.map(yield* soldAmong(extensions), Struct.get("tld"));
  const askedOf = yield* askedFor(extensions);
  return {
    rule: yield* mostRule,
    extensions: Array.map(extensions, (extension) => ({
      extension,
      isHere: Array.contains(here, extension),
      registrars: Array.map(askedOf(extension), ({ costs, registrar }) => ({
        registrar,
        costs: costsIn(all, { asked: { costs }, cost: null }, all.own),
      })),
    })),
  } satisfies ExtensionOffers;
});

/** What registrars have changed, the latest first. */
export const changes = Effect.fn("ExtensionPrices.changes")(function* (filter: CostChangeFilter) {
  const { read } = yield* Database;
  const all = yield* books;
  const domainsWith = yield* held;
  const { before, registrar, search, show } = filter;
  const found = yield* read
    .select(Struct.pick(costChanges, ["id", "registrar", "tld", "kind", "before", "after", "changedAt"]))
    .from(costChanges)
    .leftJoin(tlds, eq(tlds.tld, costChanges.tld))
    .where(
      and(
        registrar === undefined ? undefined : eq(costChanges.registrar, registrar),
        search === undefined || search === "" ? undefined : ilike(costChanges.tld, containing(search)),
        show === "all" ? undefined : sql`${tlds.tld} is not null`,
        before === undefined ? undefined : lt(costChanges.id, before),
      ),
    )
    .orderBy(desc(costChanges.id))
    .limit(size + 1);
  const sold = yield* soldAmong(Array.dedupe(Array.map(found, Struct.get("tld"))));
  const context = { own: all.own, to: all.own, contained: all.contained };
  return pageOf(
    Array.map(found, ({ after, before: was, kind, tld, ...change }): CostChange => {
      const subject = Array.findFirst(sold, (one) => one.tld === tld);
      const cost = all.exchange(after, all.own);
      const price = Option.match(subject, {
        onNone: () => null,
        onSome: (one) => pricesIn(one, all.own.code, 1)[kind],
      });
      const rule = Option.match(subject, { onNone: () => null, onSome: Struct.get("rule") });
      return {
        ...change,
        extension: tld,
        isSold: Option.isSome(subject),
        kind,
        before: all.exchange(was, all.own),
        after: cost,
        price,
        margin: leftOf(all, price, cost),
        byRule: Predicate.isNull(rule) || Predicate.isNull(cost) ? null : stepsOf(cost, rule, context).price,
        domains: domainsWith(tld),
      };
    }),
  );
});

/** What a rule would make of the prices of some extensions, in the order of the store. */
export const propose = Effect.fn("ExtensionPrices.propose")(function* (input: ExtensionPricing) {
  const all = yield* books;
  const { own } = all;
  const domainsWith = yield* held;
  const { sold, unsold: fresh } = yield* subjectsOf(input);
  return Array.map([...sold, ...fresh], (subject): PriceProposal => {
    const costs = costsIn(all, subject, own);
    const made = madeIn(all, input.rule, subject, own);
    const [before, after] = [pricesIn(subject, own.code, 1), yearIn(made)];
    return {
      extension: subject.tld,
      steps: made.steps,
      before,
      after,
      marginsBefore: marginsOf(all, before, costs),
      marginsAfter: marginsOf(all, after, costs),
      others: Array.flatMap(all.currencies, (to) =>
        to.code === own.code ? [] : [{ currency: to.code, prices: yearIn(madeIn(all, input.rule, subject, to)) }],
      ),
      domains: domainsWith(subject.tld),
    };
  });
});

/** Makes the prices of extensions by their rules, in every currency. Those of customer groups stay as they are. */
const make = Effect.fnUntraced(function* (
  given: ReadonlyArray<{ readonly subject: Subject; readonly rule: PriceRule }>,
) {
  const writer = yield* Writer;
  const all = yield* books;
  const known = Array.filter(given, ({ subject }) => isKnown(costsIn(all, subject, all.own)));
  const made = Array.flatMap(known, ({ rule, subject }) =>
    Array.map(all.currencies, (to) => ({ tld: subject.tld, rule, ...madeIn(all, rule, subject, to) })),
  );
  const extensions = Array.map(known, ({ subject }) => subject.tld);
  yield* writer.delete(tldPrices).where(and(inArray(tldPrices.tld, extensions), isNull(tldPrices.groupId)));
  yield* Extensions.putPrices(
    Array.flatMap(made, ({ currency, prices, tld }) => Array.map(prices, (price) => ({ ...price, tld, currency }))),
  );
  yield* Extensions.putFees(
    Array.flatMap(made, ({ currency, redemption, rule, steps, tld }) =>
      rule.redemption && Predicate.isNotNull(steps.redemption) ? [{ tld, currency, fees: { redemption } }] : [],
    ),
  );
  if (extensions.length > 0) yield* audit({ _tag: "PricesAdopted", extensions: extensions.length });
});

const currenciesOf = ({ asked }: Subject): ReadonlyArray<CurrencyCode> =>
  Predicate.isNull(asked)
    ? []
    : Array.flatMap(Kind.literals, (kind) => Array.fromNullishOr(asked.costs[kind]?.currency));

/** Refuses costs in a currency that has no rate here, as prices could not be made from them. */
const checkRates = Effect.fnUntraced(function* (subjects: ReadonlyArray<Subject>) {
  const codes = Array.map(yield* Currencies.list, Struct.get("code"));
  if (!Array.every(Array.flatMap(subjects, currenciesOf), (code) => Array.contains(codes, code))) {
    return yield* refuse("currency_without_rate");
  }
  return yield* Effect.void;
});

/**
 * Gives extensions a rule and makes their prices by it. Those that are not on
 * sale yet come to the end of the store.
 */
export const price = Effect.fn("ExtensionPrices.price")(function* (input: ExtensionPricing) {
  const writer = yield* Writer;
  const wanted = inArray(tlds.tld, [...input.extensions]);
  yield* writer.select({ tld: tlds.tld }).from(tlds).where(wanted).for("update");
  const { sold, unsold: fresh } = yield* subjectsOf(input);
  const subjects: ReadonlyArray<Subject> = [...sold, ...fresh];
  yield* checkRates(subjects);
  yield* Effect.forEach(
    Array.chunksOf(fresh, Extensions.atOnce),
    (some) =>
      writer
        .insert(tlds)
        .values(Array.map(some, ({ tld }) => ({ tld, registrar: input.registrar, position: last(tlds.position) }))),
    { discard: true },
  );
  yield* writer.update(tlds).set({ rule: input.rule }).where(wanted);
  return yield* make(Array.map(subjects, (subject) => ({ subject, rule: input.rule })));
});

/** Takes up some extensions, which come to the end of the store. */
export const start = Effect.fn("ExtensionPrices.start")(function* ({ extensions }: ExtensionStarts) {
  const writer = yield* Writer;
  const { currencies, own } = yield* books;
  const rule = yield* mostRule;
  const askedOf = yield* askedFor(Array.map(extensions, Struct.get("extension")));
  const begun = Array.map(extensions, ({ categories = [], cost = null, extension, prices, registrar }) => {
    const found = askedOf(extension);
    const at = registrar === undefined ? (found[0]?.registrar ?? null) : registrar;
    const asked = Option.getOrNull(Array.findFirst(found, (one) => one.registrar === at));
    const subject: Subject = { tld: extension, asked, cost, prices: [], fees: [] };
    return { registrar: at, categories, prices, subject };
  });
  const byRule = Array.filter(begun, ({ prices }) => prices === undefined);
  yield* checkRates(Array.map(byRule, Struct.get("subject")));
  yield* writer.insert(tlds).values(
    Array.map(begun, ({ prices, registrar, subject: { cost, tld } }) => ({
      tld,
      registrar,
      cost,
      rule: prices === undefined ? rule : null,
      position: last(tlds.position),
    })),
  );
  yield* Effect.forEach(begun, ({ categories, subject: { tld } }) => Extensions.putInto([tld], categories), {
    discard: true,
  });
  yield* Extensions.putPrices(
    Array.flatMap(begun, ({ prices, subject: { tld } }) =>
      prices === undefined || !Array.some(Record.values(prices), Predicate.isNotNull)
        ? []
        : Array.flatMap(currencies, (to) => {
            const year = Record.map(prices, (amount) => (Predicate.isNull(amount) ? null : convert(amount, own, to)));
            return Array.map(overYears(year, rule.years), (made) => ({ ...made, tld, currency: to.code }));
          }),
    ),
  );
  yield* Effect.forEach(begun, ({ subject: { tld } }) => audit({ _tag: "RecordSaved", record: "tld", name: tld }), {
    discard: true,
  });
  if (Array.isReadonlyArrayNonEmpty(byRule)) yield* make(Array.map(byRule, ({ subject }) => ({ subject, rule })));
});

/**
 * Asks a registrar what it wants for each extension, and has those prices
 * follow whose rules say so.
 */
export const follow = Effect.fn("ExtensionPrices.follow")(function* (registrar: RegistrarName) {
  const found = yield* Costs.listOf(registrar);
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const changed = yield* Costs.note(registrar, found);
      const following = yield* writer
        .select({ tld: tlds.tld, rule: tlds.rule })
        .from(tlds)
        .where(
          and(
            eq(tlds.registrar, registrar),
            inArray(tlds.tld, changed),
            sql`(${tlds.rule} ->> 'isAutomatic')::boolean`,
          ),
        )
        .for("update");
      if (Array.isReadonlyArrayEmpty(following)) return;
      const subjects = yield* soldAmong(Array.map(following, Struct.get("tld")));
      yield* make(
        Array.flatMap(subjects, ({ rule, ...subject }) => (Predicate.isNull(rule) ? [] : [{ subject, rule }])),
      );
    }),
  );
});
