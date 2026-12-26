/**
 * The currencies on offer, and amounts that the operator sets once for
 * everyone, such as a fee, in the currency of a customer.
 */
import { and, type Column, count, eq, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Number, Option, Predicate, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { type Cost, inCurrency } from "#domain/Costs";
import { type CurrencyEdit, type CurrencyInput, type ExchangeView, mostRepriced } from "#domain/Currencies";
import { Refused } from "#domain/Errors";
import { UnitPrice } from "#domain/Metering";
import { convert, type Quoted } from "#domain/Money";
import { converting, inAnother, type OwnAmount, worth } from "#domain/OwnAmount";
import { PaidCycle } from "#domain/Prices";
import * as Rate from "#domain/Rate";
import type { CurrencyCode } from "#domain/Text";

import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { bank, ExchangeRates } from "./modules/ExchangeRates.ts";
import { asked, audit, first, inquiry, KeptSettings, known, Office, office, operation } from "./Operation.ts";
import * as OwnAmounts from "./OwnAmounts.ts";
import * as Settings from "./Settings.ts";

const { currencies, prices, tldFees, tldPrices, usagePrices } = tables;

/** The currency in which the operator thinks. */
export const standard = Database.use(({ read }) =>
  known(read.query.currencies.findFirst({ where: { isDefault: true } })),
);

/** What an amount in the default currency is in another one. */
export const local = (amount: OwnAmount, currency: Quoted) =>
  Effect.map(standard, (own) => worth(amount, own, currency));

/** What a fee or commission on an amount is. A fixed one is set in the operator's currency. */
export const charge = (self: Charge, amount: Amount.Amount, currency: Quoted) =>
  Charge.match(self, {
    Share: ({ rate }) => Effect.succeed(Rate.of(amount, rate)),
    Fixed: (fixed) => local(fixed.amount, currency),
  });

/** All currencies, the default one first. */
export const list = remembering<ReadonlyArray<typeof currencies.$inferSelect>>()(
  "list",
  Database.use(({ read }) => read.query.currencies.findMany({ orderBy: { isDefault: "desc", code: "asc" } })).pipe(
    Effect.orDie,
    Effect.withSpan("Currencies.list"),
  ),
);

type Currency = Effect.Success<typeof list>[number];

/** The currency in which somebody wants to see prices, if it is on offer, or else the default one. */
export const chosen = Effect.fn("Currencies.chosen")(function* (wanted: CurrencyCode | undefined) {
  const all = yield* list;
  const found = Option.orElse(
    Array.findFirst(all, ({ code }) => code === wanted),
    () => Array.head(all),
  );
  return yield* known(Effect.succeed(Option.getOrUndefined(found)));
});

/** Those beside the default one. */
export const others = Effect.map(
  list,
  Array.filter(({ isDefault }) => !isDefault),
);

/** What something from outside costs in one of the currencies. Nothing if it has no cost, or no rate for its currency. */
export const exchange =
  (all: ReadonlyArray<Currency>) =>
  (cost: Cost | null, to: Quoted): Amount.Amount | null =>
    Predicate.isNull(cost)
      ? null
      : Option.match(
          Array.findFirst(all, ({ code }) => code === cost.currency),
          { onNone: () => null, onSome: (from) => inCurrency(cost, from, to) },
        );

export const add = Effect.fn("Currencies.add")(function* (input: CurrencyInput) {
  const writer = yield* Writer;
  yield* writer.insert(currencies).values(input);
  yield* audit({ _tag: "RecordSaved", record: "currency", name: input.code });
});

export const edit = Effect.fn("Currencies.edit")(function* (code: CurrencyCode, { decimals, rate }: CurrencyEdit) {
  const writer = yield* Writer;
  yield* asked(
    first(
      writer
        .update(currencies)
        .set({ decimals, rate: sql`case when ${currencies.isDefault} then 1 else ${rate}::float8 end` })
        .where(eq(currencies.code, code))
        .returning({ code: currencies.code }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "currency", name: code });
});

/** Deletes a currency without customers and prices. */
export const remove = Effect.fn("Currencies.remove")(function* (code: CurrencyCode) {
  const writer = yield* Writer;
  yield* asked(first(writer.delete(currencies).where(eq(currencies.code, code)).returning({ code: currencies.code })));
  yield* audit({ _tag: "RecordDeleted", record: "currency", name: code });
});

/**
 * Makes another currency the one in which the operator thinks. The rates are
 * told in it from then on, and the fees that the operator has set are
 * converted, so that nobody is charged anything else than before.
 */
export const makeStandard = Effect.fn("Currencies.makeStandard")(function* (code: CurrencyCode) {
  const writer = yield* Writer;
  const all = yield* writer.select().from(currencies).orderBy(currencies.code).for("update");
  const find = (matches: (currency: (typeof all)[number]) => boolean) =>
    Effect.succeed(Option.getOrUndefined(Array.findFirst(all, matches)));
  const next = yield* asked(find((currency) => currency.code === code));
  const before = yield* known(find(({ isDefault }) => isDefault));
  if (next.isDefault) return;

  yield* writer.update(currencies).set({ isDefault: false }).where(eq(currencies.code, before.code));
  yield* writer
    .update(currencies)
    .set({ rate: sql`${currencies.rate} / ${next.rate}::float8`, isDefault: sql`${currencies.code} = ${code}` });

  const converted = (amount: Amount.Amount) => convert(amount, before, next);
  // Every step of a price by use has one in the default currency, from which all others are made.
  const byUse = yield* writer.select().from(usagePrices).where(eq(usagePrices.currency, before.code));
  if (Array.isReadonlyArrayNonEmpty(byUse)) {
    yield* writer
      .insert(usagePrices)
      .values(
        Array.map(byUse, (row) => ({
          ...row,
          currency: code,
          price: UnitPrice.make(converted(Amount.Amount.make(row.price))),
        })),
      )
      .onConflictDoNothing();
  }
  yield* Settings.restate((settings) =>
    Effect.orDie(Effect.fromOption(inAnother(KeptSettings)(settings, converting(before, next)))),
  );
  yield* OwnAmounts.convertAll(before, next);
  yield* audit({ _tag: "RecordSaved", record: "currency", name: code });
});

/** What an amount in the default currency becomes in another, rounded as `convert` rounds it. Nothing stays nothing. */
const following = (amount: Column, from: Quoted, to: Quoted) =>
  sql`round((${amount} * ${to.rate}::float8 * ${10 ** (to.decimals - from.decimals)}::float8)::numeric)::bigint`;

/** Whether a row is about the same as another one, whose parts may be absent. */
const same = (...pairs: ReadonlyArray<readonly [Column, Column]>) =>
  and(...Array.map(pairs, ([left, right]) => sql`${left} is not distinct from ${right}`));

/** Whether any amount of a row is not yet what it becomes. */
const differs = (from: Quoted, to: Quoted, ...pairs: ReadonlyArray<readonly [Column, Column]>) =>
  or(...Array.map(pairs, ([own, base]) => sql`${own} is distinct from ${following(base, from, to)}`));

/** Makes the prices in a currency from those in the default one, and answers how many changed. */
const follow = Effect.fnUntraced(function* (from: Quoted, to: Quoted) {
  const writer = yield* Writer;
  const product = alias(prices, "base");
  const domain = alias(tldPrices, "base");
  const fees = alias(tldFees, "base");
  const use = alias(usagePrices, "base");
  const changed = yield* Effect.all([
    writer
      .update(prices)
      .set({ price: following(product.price, from, to), setupFee: following(product.setupFee, from, to) })
      .from(product)
      .where(
        and(
          eq(prices.currency, to.code),
          eq(product.currency, from.code),
          eq(product.cycle, prices.cycle),
          same([product.productId, prices.productId], [product.valueId, prices.valueId]),
          differs(from, to, [prices.price, product.price], [prices.setupFee, product.setupFee]),
        ),
      )
      .returning({ id: prices.id }),
    writer
      .update(tldPrices)
      .set({
        register: following(domain.register, from, to),
        transfer: following(domain.transfer, from, to),
        renew: following(domain.renew, from, to),
      })
      .from(domain)
      .where(
        and(
          eq(tldPrices.currency, to.code),
          eq(domain.currency, from.code),
          eq(domain.tld, tldPrices.tld),
          eq(domain.years, tldPrices.years),
          same([domain.groupId, tldPrices.groupId]),
          differs(
            from,
            to,
            [tldPrices.register, domain.register],
            [tldPrices.transfer, domain.transfer],
            [tldPrices.renew, domain.renew],
          ),
        ),
      )
      .returning({ id: tldPrices.id }),
    writer
      .update(tldFees)
      .set({
        idProtection: following(fees.idProtection, from, to),
        records: following(fees.records, from, to),
        forwards: following(fees.forwards, from, to),
        grace: following(fees.grace, from, to),
        redemption: following(fees.redemption, from, to),
      })
      .from(fees)
      .where(
        and(
          eq(tldFees.currency, to.code),
          eq(fees.currency, from.code),
          eq(fees.tld, tldFees.tld),
          same([fees.groupId, tldFees.groupId]),
          differs(
            from,
            to,
            [tldFees.idProtection, fees.idProtection],
            [tldFees.records, fees.records],
            [tldFees.forwards, fees.forwards],
            [tldFees.grace, fees.grace],
            [tldFees.redemption, fees.redemption],
          ),
        ),
      )
      .returning({ id: tldFees.id }),
    writer
      .update(usagePrices)
      .set({ price: following(use.price, from, to) })
      .from(use)
      .where(
        and(
          eq(usagePrices.currency, to.code),
          eq(use.currency, from.code),
          eq(use.productId, usagePrices.productId),
          eq(use.metric, usagePrices.metric),
          eq(use.fromQuantity, usagePrices.fromQuantity),
          differs(from, to, [usagePrices.price, use.price]),
        ),
      )
      .returning({ id: usagePrices.productId }),
  ]);
  return Number.sumAll(Array.map(changed, (rows) => rows.length));
});

/**
 * Asks the central bank which rates it has published last, and notes them beside the currencies. Nothing costs anything
 * else by that.
 */
export const lookUp = Effect.gen(function* () {
  if (Array.isReadonlyArrayEmpty(yield* inquiry(others))) return;
  const { latest } = yield* ExchangeRates;
  const { today } = yield* office;
  const { day, rates } = yield* latest.pipe(Modules.logged(bank, "rates", today, Modules.nothing));
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* Effect.forEach(
        yield* writer.select({ code: currencies.code }).from(currencies).orderBy(currencies.code).for("update"),
        ({ code }) => {
          const published = Option.getOrNull(HashMap.get(rates, code));
          return writer
            .update(currencies)
            .set({ published, publishedOn: Predicate.isNull(published) ? null : day })
            .where(eq(currencies.code, code));
        },
        { discard: true },
      );
    }),
  );
}).pipe(Effect.withSpan("Currencies.lookUp"));

/** What one unit of the default currency is worth in another by the bank. Nothing if it has no rate for one of them. */
const byBank =
  (own: Pick<Currency, "published">) =>
  ({ published }: Pick<Currency, "published">): number | null =>
    Predicate.isNull(own.published) || Predicate.isNull(published) ? null : published / own.published;

/**
 * Takes the rates that the central bank has published last for the currencies that have one; the others keep theirs.
 * Prices that follow the rates are made anew, also if the rates are those of the last time, as they may have been changed
 * by hand since.
 */
export const takeRates = Effect.gen(function* () {
  const writer = yield* Writer;
  const { settings } = yield* Office;
  const all = yield* writer.select().from(currencies).orderBy(currencies.code).for("update");
  const own = yield* known(Effect.succeed(Option.getOrUndefined(Array.findFirst(all, Struct.get("isDefault")))));
  const { publishedOn: day } = own;
  if (Predicate.isNull(day)) return yield* new Refused({ rule: "currency_not_published" });
  const rateOf = byBank(own);
  const taken = Array.filterMap(all, (currency) => {
    const rate = rateOf(currency);
    return currency.isDefault || Predicate.isNull(rate) ? Result.failVoid : Result.succeed({ before: currency, rate });
  });
  const changed = Array.filter(taken, ({ before, rate }) => rate !== before.rate);
  yield* Effect.forEach(
    changed,
    ({ before, rate }) => writer.update(currencies).set({ rate }).where(eq(currencies.code, before.code)),
    { discard: true },
  );
  const followed = settings.pricesFollowRates
    ? Number.sumAll(yield* Effect.forEach(taken, ({ before, rate }) => follow(own, { ...before, rate })))
    : 0;
  if (Array.isReadonlyArrayNonEmpty(changed) || followed > 0) {
    yield* audit({ _tag: "ExchangeRatesTaken", day, pricesFollowed: settings.pricesFollowRates });
  }
  return undefined;
}).pipe(Effect.withSpan("Currencies.takeRates"));

/** The products whose shortest cycle would have another price by other rates of some currencies. */
const repriced = Effect.fnUntraced(function* (own: Currency, next: ReadonlyArray<Currency>) {
  if (Array.isReadonlyArrayEmpty(next)) return [];
  const { read } = yield* Database;
  const found = yield* read.query.products.findMany({
    where: { status: { ne: "retired" } },
    columns: { id: true, name: true },
    with: { prices: { columns: { currency: true, cycle: true, price: true } } },
    orderBy: { position: "asc" },
  });
  return Array.flatMap(found, ({ id, name, prices: listed }) => {
    const priceIn = (cycle: PaidCycle, code: CurrencyCode) =>
      Array.findFirst(listed, (one) => one.cycle === cycle && one.currency === code);
    const shortest = Array.findFirst(PaidCycle.literals, (cycle) =>
      Option.map(priceIn(cycle, own.code), ({ price }) => ({ cycle, price })),
    );
    return Array.flatMap(Array.fromOption(shortest), ({ cycle, price }) => {
      const changes = Array.flatMap(next, (currency) =>
        Array.flatMap(Array.fromOption(priceIn(cycle, currency.code)), (now) => {
          const then = convert(price, own, currency);
          const { code, decimals } = currency;
          return then === now.price
            ? []
            : [
                {
                  now: { amount: now.price, currency: { code, decimals } },
                  next: { amount: then, currency: { code, decimals } },
                },
              ];
        }),
      );
      return Array.isReadonlyArrayEmpty(changes) ? [] : [{ productId: id, name, cycle, changes }];
    });
  });
});

/** The currencies with the rates that the bank has for them, and what would cost something else by these. */
export const exchangeView = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { customers } = tables;
  const all = yield* list;
  const own = yield* standard;
  const rateOf = byBank(own);
  const paying = yield* read
    .select({ currency: customers.currency, count: count() })
    .from(customers)
    .groupBy(customers.currency);
  const next = Array.filterMap(all, (currency) => {
    const rate = rateOf(currency);
    return currency.isDefault || Predicate.isNull(rate) ? Result.failVoid : Result.succeed({ ...currency, rate });
  });
  const changing = settings.pricesFollowRates ? yield* repriced(own, next) : [];
  return {
    currencies: Array.map(all, ({ code, decimals, isDefault, rate, ...currency }) => ({
      code,
      decimals,
      isDefault,
      rate,
      customers: Option.match(
        Array.findFirst(paying, (one) => one.currency === code),
        { onNone: () => 0, onSome: Struct.get("count") },
      ),
      published: isDefault ? null : rateOf(currency),
    })),
    publishedOn: own.publishedOn,
    prices: Array.take(changing, mostRepriced),
    repriced: changing.length,
  } satisfies ExchangeView;
}).pipe(Effect.withSpan("Currencies.exchangeView"));
