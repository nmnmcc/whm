/**
 * The currencies on offer, and amounts that the operator sets once for
 * everyone, such as a fee, in the currency of a customer.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, Option, Predicate } from "effect";

import type * as Amount from "#domain/Amount";
import { Charge } from "#domain/Charge";
import { type Cost, inCurrency, Markup } from "#domain/Costs";
import type { CurrencyEdit, CurrencyInput } from "#domain/Currencies";
import { convert, type Quoted } from "#domain/Money";
import * as Rate from "#domain/Rate";
import type { CurrencyCode } from "#domain/Text";

import { remembering } from "./database/Changes.ts";
import { Database, Writer } from "./database/Database.ts";
import { affiliates, currencies } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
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
  const agreed = yield* writer
    .select({ id: affiliates.id, commission: affiliates.commission })
    .from(affiliates)
    .where(sql`${affiliates.commission} ->> '_tag' = 'Fixed'`)
    .for("update");
  yield* Effect.forEach(
    agreed,
    ({ id, commission }) =>
      writer
        .update(affiliates)
        .set({ commission: chargeIn(commission) })
        .where(eq(affiliates.id, id)),
    { discard: true },
  );
  yield* audit({ _tag: "RecordSaved", record: "currency", name: code });
});
