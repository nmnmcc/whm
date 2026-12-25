/**
 * The currencies on offer, and amounts that the operator sets once for
 * everyone, such as a fee, in the currency of a customer.
 */
import { and, type Column, eq, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Array, Effect, HashMap, Number, Option, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { type Cost, inCurrency, Markup } from "#domain/Costs";
import type { CurrencyEdit, CurrencyInput } from "#domain/Currencies";
import { Refused } from "#domain/Errors";
import { UnitPrice } from "#domain/Metering";
import { convert, type Quoted } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { CurrencyCode } from "#domain/Text";

import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import {
  affiliates,
  currencies,
  prices,
  products,
  tldFees,
  tldPrices,
  tlds,
  usagePrices,
  ways,
} from "./database/schema/index.ts";
import * as Modules from "./Modules.ts";
import { bank, ExchangeRates } from "./modules/ExchangeRates.ts";
import { asked, audit, first, inquiry, known, Office, office, operation } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** The currency in which the operator thinks. */
export const standard = Database.use(({ read }) =>
  known(read.query.currencies.findFirst({ where: { isDefault: true } })),
);

/** An amount of the operator's currency in another one. */
export const local = (amount: Amount.Amount, currency: Quoted) =>
  Effect.map(standard, (own) => convert(amount, own, currency));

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
  const perhaps = (amount: Amount.Amount | null) => (Predicate.isNull(amount) ? null : converted(amount));
  const chargeIn = Charge.match({
    Share: (share): Charge => share,
    Fixed: (fixed): Charge => ({ ...fixed, amount: converted(fixed.amount) }),
  });
  const markupIn = Markup.match({
    Share: (share): Markup => share,
    Fixed: (fixed): Markup => ({ ...fixed, amount: converted(fixed.amount) }),
  });
  yield* Settings.change((settings) => ({
    ...settings,
    minimumPayout: converted(settings.minimumPayout),
    creditMinimum: perhaps(settings.creditMinimum),
    creditMaximum: perhaps(settings.creditMaximum),
    creditLimit: perhaps(settings.creditLimit),
    creditSteps: Array.map(settings.creditSteps, converted),
    commission: chargeIn(settings.commission),
    lateFee: Predicate.isNull(settings.lateFee)
      ? null
      : {
          ...settings.lateFee,
          fee: chargeIn(settings.lateFee.fee),
          minimum: perhaps(settings.lateFee.minimum),
        },
    premiumDomains: Predicate.isNull(settings.premiumDomains)
      ? null
      : {
          ranges: Array.map(settings.premiumDomains.ranges, ({ below, markup }) => ({
            below: converted(below),
            markup: markupIn(markup),
          })),
          beyond: markupIn(settings.premiumDomains.beyond),
        },
  }));
  // A limit that comes to less than the smallest coin would be none.
  const limitIn = (limit: Amount.Amount | null) =>
    Predicate.isNull(limit) ? null : Amount.max(converted(limit), Amount.Amount.make(1));
  const limited = yield* writer
    .select({ gateway: ways.gateway, minimum: ways.minimum, maximum: ways.maximum })
    .from(ways)
    .where(or(isNotNull(ways.minimum), isNotNull(ways.maximum)))
    .for("update");
  yield* Effect.forEach(
    limited,
    ({ gateway, maximum, minimum }) =>
      writer
        .update(ways)
        .set({ minimum: limitIn(minimum), maximum: limitIn(maximum) })
        .where(eq(ways.gateway, gateway)),
    { discard: true },
  );
  const agreed = yield* writer
    .select({ id: affiliates.id, commission: affiliates.commission })
    .from(affiliates)
    .where(isNotNull(affiliates.commission))
    .for("update");
  yield* Effect.forEach(
    agreed,
    ({ id, commission }) =>
      writer
        .update(affiliates)
        .set({ commission: commission === null ? null : chargeIn(commission) })
        .where(eq(affiliates.id, id)),
    { discard: true },
  );
  const ofProducts = yield* writer
    .select({ id: products.id, own: products.commission })
    .from(products)
    .where(isNotNull(products.commission))
    .for("update");
  yield* Effect.forEach(
    ofProducts,
    ({ id, own }) =>
      own?._tag === "Own"
        ? writer
            .update(products)
            .set({ commission: { ...own, commission: chargeIn(own.commission) } })
            .where(eq(products.id, id))
        : Effect.void,
    { discard: true },
  );
  const extensions = yield* writer
    .select({ tld: tlds.tld, cost: tlds.cost, rule: tlds.rule })
    .from(tlds)
    .where(or(isNotNull(tlds.cost), isNotNull(tlds.rule)))
    .for("update");
  yield* Effect.forEach(
    extensions,
    ({ cost, rule, tld }) =>
      writer
        .update(tlds)
        .set({
          cost: perhaps(cost),
          rule: Predicate.isNull(rule) ? null : { ...rule, markup: markupIn(rule.markup) },
        })
        .where(eq(tlds.tld, tld)),
    { discard: true },
  );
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

/** The rates that the central bank publishes today. */
const published = Effect.gen(function* () {
  const { latest } = yield* ExchangeRates;
  const { today } = yield* office;
  return yield* latest.pipe(Modules.logged(bank, "rates", today, Modules.nothing));
});

/**
 * Takes the rates of the central bank for the currencies that it publishes;
 * the others keep theirs. Prices that follow the rates are made anew, also
 * if the rates are those of the last time, as they may have been changed by
 * hand since.
 */
export const takeRates = Effect.gen(function* () {
  if (Array.isReadonlyArrayEmpty(yield* inquiry(others))) return;
  const { day, rates } = yield* published;
  yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { settings } = yield* Office;
      const all = yield* writer.select().from(currencies).orderBy(currencies.code).for("update");
      const own = yield* known(Effect.succeed(Option.getOrUndefined(Array.findFirst(all, Struct.get("isDefault")))));
      const base = HashMap.get(rates, own.code);
      if (Option.isNone(base)) return yield* new Refused({ rule: "currency_not_published" });
      const taken = yield* Effect.forEach(
        Array.filter(all, ({ isDefault }) => !isDefault),
        (currency) =>
          Option.match(HashMap.get(rates, currency.code), {
            onNone: () => Effect.succeed({ ...currency, isNew: false }),
            onSome: (euros) => {
              const rate = euros / base.value;
              return rate === currency.rate
                ? Effect.succeed({ ...currency, isNew: false })
                : Effect.as(writer.update(currencies).set({ rate }).where(eq(currencies.code, currency.code)), {
                    ...currency,
                    rate,
                    isNew: true,
                  });
            },
          }),
      );
      const followed = settings.pricesFollowRates
        ? Number.sumAll(yield* Effect.forEach(taken, (currency) => follow(own, currency)))
        : 0;
      if (Array.some(taken, Struct.get("isNew")) || followed > 0) {
        yield* audit({ _tag: "ExchangeRatesTaken", day, pricesFollowed: settings.pricesFollowRates });
      }
      return undefined;
    }),
  );
}).pipe(Effect.withSpan("Currencies.takeRates"));
