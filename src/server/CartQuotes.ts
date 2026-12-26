/** What a cart costs, as whoever wants it reads that: what is paid now, what is paid again and again, and all of a year. */
import { Array, Effect, Option, Order, pipe, Predicate, Record, Result, Struct } from "effect";

import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import * as Cycle from "#domain/Cycle";
import { agree, type Agreed, due } from "#domain/Discount";
import type { Reason, Refused } from "#domain/Errors";
import type { ProductId } from "#domain/Ids";
import type { Currency } from "#domain/Money";
import type { CartQuote } from "#domain/Store";
import * as Tax from "#domain/Tax";
import { counted } from "#localization/Counted";

import * as CustomFields from "./CustomFields.ts";
import { Office } from "./Operation.ts";
import * as Payments from "./Payments.ts";
import * as Pricing from "./Pricing.ts";
import * as RegistryFields from "./RegistryFields.ts";
import type * as Renewals from "./Renewals.ts";

type Line = CartQuote["renewals"][number]["lines"][number];
type ProductLine = CartQuote["products"][number]["lines"][number];
type DomainLine = CartQuote["domains"][number]["lines"][number];

/** What of a price is due, and what the promotion takes off it. */
interface Cost {
  readonly price: Amount.Amount;
  readonly off: Amount.Amount;
}

/** What comes again and again of something that is ordered. Its renewals are counted from 1. */
interface Returning {
  readonly months: number;
  /** The last renewal, or none if it goes on until somebody ends it. */
  readonly last: number | null;
  readonly startOf: (renewal: number) => CalendarDate.CalendarDate;
  readonly costOf: (renewal: number) => Cost;
  /** The renewals from which on it may cost something else than before. */
  readonly changes: ReadonlyArray<number>;
}

/** Something that is ordered, with its lines before the promotion. What returns of it is what the first line is for. */
interface Entry<L extends Line = Line> {
  readonly lines: ReadonlyArray<L>;
  readonly off: Amount.Amount;
  readonly taxable: boolean;
  readonly returning: Returning | null;
}

/** So many services that are all alike, each of them an add-on if it is said which one. */
const serviceEntry = (
  addonId: ProductId | null,
  service: Pricing.PricedService,
  count: number,
  buyer: Pricing.Buyer,
  { domains, promotion }: Pick<Pricing.PricedCart, "domains" | "promotion">,
  today: CalendarDate.CalendarDate,
): Entry<ProductLine> => {
  const { anchorDay, cycle, domain, fees, firstDiscount, labels, lines, period, product, quantity } = service;
  const { currency, terms, wording } = buyer;
  const { format, messages, translate } = wording;
  const name = translate(product.name);
  const all = (amount: Amount.Amount) => Amount.times(amount, count);
  // A domain that comes with it has a line of its own.
  const isElsewhere = domain !== null && !Array.some(domains, ({ item }) => item.name === domain);
  const begins = period?.end ?? today;
  const isRenewed = Cycle.isRecurring(cycle) && product.periods !== 1;
  const last = product.periods === null ? null : product.periods - (period === undefined ? 0 : 1);
  /** What is paid once or never says how long it lasts, if it ends by itself. */
  const lasts =
    product.termDays === null
      ? messages.vocabulary.cycle[cycle]
      : format.span({ from: today, until: CalendarDate.addDays(today, product.termDays) });
  return {
    lines: Array.flatMap(lines, ({ amount, kind }) =>
      kind === "promo"
        ? []
        : kind === "setup"
          ? [{ addonId, name: messages.invoice.setupFee(name), details: [], cycle: "onetime", amount: all(amount) }]
          : [
              {
                addonId,
                cycle,
                name: counted(wording, name, quantity * count),
                details: [
                  ...(isElsewhere ? [format.host(domain)] : []),
                  period === undefined ? lasts : format.period(period),
                  ...labels,
                ],
                amount: all(amount),
              },
            ],
    ),
    off: all(firstDiscount),
    taxable: product.taxable,
    returning: isRenewed
      ? {
          months: Cycle.monthsOf(cycle),
          last,
          startOf: (renewal) => Cycle.after(cycle, begins, renewal - 1, Cycle.anchorFrom(begins, anchorDay)),
          costOf: (renewal) => {
            const off =
              promotion === undefined
                ? Amount.zero
                : Pricing.offRenewal(promotion, product, service, renewal, currency);
            const price = due(agree(fees.price), terms, product);
            const lowered = due(agree(Amount.subtract(fees.price, off)), terms, product);
            return { price: all(price), off: all(Amount.subtract(price, lowered)) };
          },
          changes: [
            ...(Predicate.isNullish(promotion?.renewals) ? [] : [promotion.renewals + 1]),
            ...(last === null ? [] : [last + 1]),
          ],
        }
      : null,
  };
};

/** A domain, and each of its extras. */
const domainEntries = (
  { extras, firstAmount, firstDiscount, item, line, period, recurringAmount }: Pricing.PricedDomain,
  { terms, wording }: Pricing.Buyer,
): ReadonlyArray<Entry<DomainLine>> => {
  const { format, messages } = wording;
  const { taxable } = line;
  const host = format.host(item.name);
  const every = (yearly: Agreed, times: number): Returning => ({
    months: 12 * item.years,
    last: null,
    startOf: (renewal) => CalendarDate.addYears(period.start, item.years * renewal),
    costOf: () => ({ price: Amount.times(due(yearly, terms, line), times), off: Amount.zero }),
    changes: [],
  });
  return [
    {
      lines: [
        {
          extra: null,
          name: host,
          details: [messages.invoice.forYears[item.kind](format.count(item.years))],
          amount: Amount.sum(firstAmount, firstDiscount),
        },
      ],
      off: firstDiscount,
      taxable,
      returning: every(recurringAmount, 1),
    },
    ...Array.map(extras, ({ extra, line: { amount }, recurringAmount: yearly }) => ({
      lines: [{ extra, name: messages.vocabulary.domainExtra[extra], details: [host], amount }],
      off: Amount.zero,
      taxable,
      returning: every(yearly, item.years),
    })),
  ];
};

/** What is renewed with the order. When that is due again is no matter of the order. */
const renewedEntry = ({
  amount,
  description,
  taxable,
}: Pick<Renewals.QuotedCart["renewedServices"][number]["line"], "amount" | "description" | "taxable">): Entry => ({
  lines: [{ name: description, details: [], amount }],
  off: Amount.zero,
  taxable,
  returning: null,
});

const linesOf = <L extends Line>(entries: ReadonlyArray<Entry<L>>): ReadonlyArray<L> =>
  Array.flatMap(entries, ({ lines }) => lines);

/** What is due with some renewals that come on the same day. */
const chargedFor = (costs: ReadonlyArray<Cost & Pick<Entry, "taxable">>): ReadonlyArray<Tax.Line> =>
  Array.map(costs, ({ off, price, taxable }) => ({ amount: Amount.subtract(price, off), taxable }));

/** What is paid again and again, from when on and until when, each time for everything that is renewed together. */
const laterOf = (entries: ReadonlyArray<Entry>, policy: Tax.Policy): CartQuote["later"] =>
  pipe(
    Array.flatMap(entries, ({ returning, taxable }) => (returning === null ? [] : [{ ...returning, taxable }])),
    Array.groupBy(({ months, startOf }) => `${months} ${startOf(1)}`),
    Record.values,
    Array.flatMap((together) => {
      const [{ months, startOf }] = together;
      const totalAt = (renewal: number) =>
        Tax.compute(
          policy,
          chargedFor(
            Array.flatMap(together, ({ costOf, last, taxable }) =>
              last !== null && renewal > last ? [] : [{ ...costOf(renewal), taxable }],
            ),
          ),
        ).total;
      const steps = pipe(
        [1, ...Array.flatMap(together, Struct.get("changes"))],
        Array.sortBy(Order.Number),
        Array.map((renewal) => ({ renewal, amount: totalAt(renewal) })),
        Array.dedupeAdjacentWith((one, other) => one.amount === other.amount),
      );
      return Array.flatMap(steps, ({ amount, renewal }, index) =>
        amount === 0
          ? []
          : [
              {
                months,
                from: startOf(renewal),
                until: pipe(
                  Array.get(steps, index + 1),
                  Option.map((following) => startOf(following.renewal - 1)),
                  Option.getOrNull,
                ),
                amount,
              },
            ],
      );
    }),
    Array.sortBy(
      Order.mapInput(Order.Number, ({ months }) => months),
      Order.mapInput(Order.String, ({ from }) => from),
    ),
  );

/** All that is paid for the periods that begin within a year, and when. */
const yearOf = (
  entries: ReadonlyArray<Entry>,
  { taxes, totals }: Pick<Renewals.QuotedCart, "taxes" | "totals">,
  { taxes: policy, wording }: Pricing.Buyer,
  today: CalendarDate.CalendarDate,
): CartQuote["year"] => {
  const end = CalendarDate.addYears(today, 1);
  const renewals = Array.flatMap(entries, ({ returning, taxable }, entry) =>
    returning === null
      ? []
      : Array.unfold(1, (renewal: number) => {
          const day = returning.startOf(renewal);
          return day >= end || (returning.last !== null && renewal > returning.last)
            ? Option.none()
            : Option.some([{ entry, day, taxable, ...returning.costOf(renewal) }, renewal + 1] as const);
        }),
  );
  const later = pipe(
    renewals,
    Array.groupBy(Struct.get("day")),
    Record.values,
    Array.map((together) => {
      const lines = chargedFor(together);
      return {
        day: together[0].day,
        total: Tax.compute(policy, lines).total,
        taxes: Tax.charges(policy, lines, wording.translate),
      };
    }),
    Array.sortBy(Order.mapInput(Order.String, ({ day }) => day)),
  );
  const payments = [{ day: today, total: totals.total, taxes }, ...later];
  const offLater = Amount.sumAll(Array.map(renewals, Struct.get("off")));
  return {
    items: Array.flatMap(entries, ({ lines }, entry) => {
      const again = Array.filter(renewals, (one) => one.entry === entry);
      return Array.map(lines, ({ amount, name }, line) => ({
        name,
        amount: line === 0 ? Amount.sumAll([amount, ...Array.map(again, Struct.get("price"))]) : amount,
      }));
    }),
    off: Amount.sumAll([offLater, ...Array.map(entries, Struct.get("off"))]),
    taxes: pipe(
      Array.flatMap(payments, Struct.get("taxes")),
      Array.groupBy(({ name, rate }) => `${rate} ${name}`),
      Record.values,
      Array.map((same) => ({
        ...same[0],
        base: Amount.sumAll(Array.map(same, Struct.get("base"))),
        amount: Amount.sumAll(Array.map(same, Struct.get("amount"))),
      })),
    ),
    total: Amount.sumAll(Array.map(payments, Struct.get("total"))),
    payments: Array.match(
      Array.filter(payments, ({ total }) => total > 0),
      {
        onEmpty: () => [],
        onNonEmpty: (paid) =>
          Array.map(
            Array.groupWith(paid, (one, other) => one.total === other.total),
            (alike) => ({
              from: alike[0].day,
              until: Array.lastNonEmpty(alike).day,
              count: alike.length,
              each: alike[0].total,
            }),
          ),
      },
    ),
  };
};

const reasonOf = (refused: Refused): Reason => Struct.pick(refused, ["rule", "detail"]);

/** Does it with whatever can be ordered. */
const wherePriced = <A, B, E, R>(
  each: ReadonlyArray<Result.Result<A, Refused>>,
  work: (priced: A) => Effect.Effect<B, E, R>,
) =>
  Effect.forEach(each, (one): Effect.Effect<Result.Result<B, Reason>, E, R> =>
    Result.match(one, {
      onFailure: (refused) => Effect.succeed(Result.fail(reasonOf(refused))),
      onSuccess: (priced) => Effect.map(work(priced), (done) => Result.succeed(done)),
    }),
  );

/** What a cart costs whoever wants it, as far as it can be ordered. */
export const quoteOf = Effect.fn("CartQuotes.quoteOf")(function* (
  wanted: Pricing.WantedCart,
  cart: Renewals.QuotedCart,
  buyer: Pricing.Buyer,
  currency: Currency,
  taxId: CartQuote["taxId"],
) {
  const { today } = yield* Office;
  const { renewals, renewedServices, taxes, taxInclusive, totals } = cart;
  const promotion = Result.getOrUndefined(cart.promotion);
  const around = { domains: Array.getSuccesses(cart.domains), promotion };
  const products = yield* wherePriced(cart.products, (item) =>
    Effect.map(CustomFields.askedFields({ _tag: "Product", productId: item.product.id }, "first"), (fields) => {
      const addons = Record.values(Array.groupBy(item.addons, ({ product }) => product.id));
      return {
        item,
        fields,
        entries: [
          serviceEntry(null, item, item.services, buyer, around, today),
          ...Array.map(addons, (same) =>
            serviceEntry(same[0].product.id, same[0], item.services * same.length, buyer, around, today),
          ),
        ],
      };
    }),
  );
  const domains = yield* wherePriced(cart.domains, (domain) =>
    Effect.map(RegistryFields.askedAt({ registrar: domain.tld.registrar, extension: domain.tld.tld }), (fields) => ({
      domain,
      fields,
      entries: domainEntries(domain, buyer),
    })),
  );
  const renewedDomains = Array.map(renewals, ({ domain, lines }) => ({
    domain,
    entries: Array.map(lines, renewedEntry),
  }));
  const goingOn = Array.map(renewedServices, ({ line, service }) => ({ service, entries: [renewedEntry(line)] }));
  const entries = Array.flatMap(
    [...Array.getSuccesses(products), ...Array.getSuccesses(domains), ...renewedDomains, ...goingOn],
    (each): ReadonlyArray<Entry> => each.entries,
  );
  return {
    currency,
    products: Array.zipWith(wanted.products, products, ({ cycle, productId }, priced) => ({
      productId,
      cycle,
      ...Result.match(priced, {
        onFailure: (refusal) => ({ refusal, lines: [], period: null, fields: [], hasRoot: false }),
        onSuccess: ({ entries: own, fields, item }) => ({
          refusal: null,
          lines: linesOf(own),
          period: item.period ?? null,
          fields,
          hasRoot: item.product.kind === "server",
        }),
      }),
    })),
    domains: Array.zipWith(wanted.domains, domains, ({ kind, name }, priced) => ({
      name,
      kind,
      ...Result.match(priced, {
        onFailure: (refusal) => ({ refusal, lines: [], premium: false, fields: [] }),
        onSuccess: ({ domain: { premium }, entries: own, fields }) => ({
          refusal: null,
          lines: linesOf(own),
          premium: Predicate.isNotNull(premium),
          fields: Array.map(fields, RegistryFields.readBy(buyer.wording)),
        }),
      }),
    })),
    renewals: Array.map(renewedDomains, ({ domain, entries: own }) => ({ domainId: domain.id, lines: linesOf(own) })),
    renewedServices: Array.map(goingOn, ({ entries: own, service }) => ({
      serviceId: service.id,
      lines: linesOf(own),
    })),
    promotion:
      wanted.promotion === null
        ? null
        : {
            code: Predicate.isString(wanted.promotion) ? wanted.promotion : wanted.promotion.code,
            off: Amount.sumAll(Array.map(entries, Struct.get("off"))),
            refusal: Result.match(cart.promotion, { onFailure: reasonOf, onSuccess: () => null }),
          },
    subtotal: totals.subtotal,
    taxes,
    taxInclusive,
    taxId,
    total: totals.total,
    later: laterOf(entries, buyer.taxes),
    year: yearOf(entries, cart, buyer, today),
    ways: yield* Effect.flatMap(Payments.forOrder(buyer, totals.total), Payments.seen),
  } satisfies CartQuote;
});
