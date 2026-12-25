/**
 * What something costs, in a table with a row for each term, such as a cycle or
 * some years. A field that is left empty means that it is not offered there.
 *
 * Only the prices themselves are in the form. A field finds its own by the
 * currency and the term, so that the table stays the same while prices come
 * and go.
 */
import { Array, Option, pipe, Schema, Struct } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { Amount, zero } from "#domain/Amount";
import type { CurrencyView } from "#domain/Currencies";
import { isRecurring, monthsOf, Recurring } from "#domain/Cycle";
import { DomainPrices, type ExtensionEdit, following, overYears } from "#domain/Extensions";
import { convert } from "#domain/Money";
import { PaidCycle, type Prices } from "#domain/Prices";
import { noNumber } from "#domain/Problem";
import type { CurrencyCode } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

interface Priced {
  readonly currency: string;
}

/** One of the amounts that a price has, such as the fee for the setup. */
interface Amounts<Price> {
  readonly name: string;
  readonly label: string;
  /** Nothing if the field is empty. */
  readonly read: (price: Price) => number | null;
  /** Nothing if the price has no amount any more. */
  readonly write: (price: Price, amount: number | null) => Price | undefined;
}

/** What a price is for, such as a year. */
interface Term<Price> {
  readonly name: string;
  readonly label: string;
  /** A price that has no amounts yet. */
  readonly blank: (currency: CurrencyCode) => Price;
}

interface Options<Price extends Priced> {
  readonly currencies: ReadonlyArray<CurrencyView>;
  readonly terms: ReadonlyArray<Term<Price>>;
  readonly termOf: (price: Price) => string;
  readonly amounts: ReadonlyArray<Amounts<Price>>;
}

const slot = (currency: string, term: string): string => `${currency}.${term}`;

/** The prices that the default currency has and others lack, by the exchange rates. */
const fillings = <Price extends Priced>(
  prices: ReadonlyArray<Price>,
  { amounts, currencies, termOf, terms }: Options<Price>,
): ReadonlyArray<Price> => {
  const taken = new Set(Array.map(prices, (price) => slot(price.currency, termOf(price))));
  const standard = Array.findFirst(currencies, ({ isDefault }) => isDefault);
  if (Option.isNone(standard)) return [];
  return Array.flatMap(prices, (price) => {
    const term = Array.findFirst(terms, ({ name }) => name === termOf(price));
    if (price.currency !== standard.value.code || Option.isNone(term)) return [];
    return pipe(
      currencies,
      Array.filter(({ code }) => !taken.has(slot(code, term.value.name))),
      Array.map((currency) =>
        Array.reduce(amounts, term.value.blank(currency.code), (filled, { read, write }) =>
          pipe(
            Schema.decodeUnknownOption(Amount)(read(price)),
            Option.flatMap((amount) =>
              Option.fromUndefinedOr(write(filled, convert(amount, standard.value, currency))),
            ),
            Option.getOrElse(() => filled),
          ),
        ),
      ),
    );
  });
};

/** The amounts of some prices, each where it stands in the form. */
const amountsIn = <Whole extends object, Price extends Priced>(
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<Price>, Whole>,
  { termOf }: Options<Price>,
) => {
  const isFor = (currency: CurrencyView, term: Term<Price>) => (price: Price) =>
    price.currency === currency.code && termOf(price) === term.name;

  /** The prices with another amount among them. */
  const put = (
    prices: ReadonlyArray<Price>,
    currency: CurrencyView,
    term: Term<Price>,
    { write }: Amounts<Price>,
    value: number | null,
  ): ReadonlyArray<Price> => {
    const isOwn = isFor(currency, term);
    return Array.some(prices, isOwn)
      ? Array.flatMap(prices, (price) =>
          isOwn(price) ? Option.toArray(Option.fromUndefinedOr(write(price, value))) : [price],
        )
      : [...prices, ...Option.toArray(Option.fromUndefinedOr(write(term.blank(currency.code), value)))];
  };

  return {
    put,
    at: (currency: CurrencyView, term: Term<Price>, amount: Amounts<Price>) => {
      const index = Array.findFirstIndex(cell.value, isFor(currency, term));
      return {
        path: `${cell.path}.${slot(currency.code, term.name)}.${amount.name}`,
        value: Option.getOrNull(
          Option.flatMap(index, (place) =>
            Option.flatMap(Array.get(cell.value, place), (price) => Option.fromNullOr(amount.read(price))),
          ),
        ),
        set: (value: number | null): Whole => cell.set(put(cell.value, currency, term, amount, value)),
        /** The schema counts the prices, and knows nothing of the names of the fields. */
        problem: Option.getOrUndefined(
          Option.map(index, (place) => form.problem(`${cell.path}.${place}.${amount.name}`)),
        ),
      };
    },
  };
};

type PriceOf<Cycle> = Omit<(typeof Prices.Encoded)[number], "cycle"> & { readonly cycle: Cycle };

/** The prices of something that is paid once or in cycles, with the fee for its setup. */
const byCycle = <Cycle extends PaidCycle>(
  words: Wording,
  { catalog: { prices: own } }: StaffTexts,
  cycles: ReadonlyArray<Cycle>,
  currencies: ReadonlyArray<CurrencyView>,
) =>
  ({
    currencies,
    terms: Array.map(cycles, (cycle) => ({
      name: cycle,
      label: words.messages.vocabulary.cycle[cycle],
      blank: (currency) => ({ currency, cycle, price: noNumber, setupFee: zero }),
    })),
    termOf: ({ cycle }) => cycle,
    amounts: [
      {
        name: "price",
        label: own.price,
        read: ({ price }) => (Number.isNaN(price) ? null : price),
        // A fee without a price stays, so that nobody has to type it again.
        write: (price, amount) =>
          amount === null && price.setupFee === zero ? undefined : { ...price, price: amount ?? noNumber },
      },
      {
        name: "setupFee",
        label: own.setupFee,
        read: ({ setupFee }) => (setupFee === zero ? null : setupFee),
        write: (price, amount) =>
          amount === null && Number.isNaN(price.price) ? undefined : { ...price, setupFee: amount ?? zero },
      },
    ],
  }) as const satisfies Options<PriceOf<Cycle>>;

/** How many of the smallest step of a factor make one, as its field has three decimals. */
const thousandths = 1000;

/** What stands above a table of prices, and what one says below it that is left empty. */
interface PriceTexts {
  readonly title: string;
  readonly hint: string;
}

/**
 * What a product costs, with a row for each cycle and a field for each currency. A cycle that is longer than the first
 * one with a price can be filled in for all currencies at once, by how many times that price it costs. Only the prices
 * are kept, and the factors are read off them.
 */
const productPrices =
  <Cycle extends PaidCycle>(cycles: ReadonlyArray<Cycle>) =>
  <M, Whole extends object>(
    h: Html.H<M>,
    words: Wording,
    texts: StaffTexts,
    form: Fields.Parts<Whole>,
    cell: Form.Cell<ReadonlyArray<PriceOf<Cycle>>, Whole>,
    currencies: ReadonlyArray<CurrencyView>,
    { hint, title }: PriceTexts = { title: texts.catalog.prices.label, hint: texts.catalog.prices.hint },
  ) => {
    const fields = Fields.of(h, words, form);
    const { prices: own } = texts.catalog;
    const options = byCycle(words, texts, cycles, currencies);
    const {
      amounts: [price, setupFee],
      terms,
    } = options;
    const { at, put } = amountsIn(form, cell, options);
    const missing = fillings(cell.value, options);

    const priceIn = (currency: CurrencyView, term: (typeof terms)[number]) =>
      at(currency, term, price).value ?? noNumber;
    const standard = Array.findFirst(currencies, ({ isDefault }) => isDefault);
    const first = Option.flatMap(standard, (currency) =>
      Option.map(
        Array.findFirst(terms, (term) => isRecurring(term.name) && priceIn(currency, term) > 0),
        (term) => ({ currency, term }),
      ),
    );

    const factorOf = (term: (typeof terms)[number]) =>
      Option.match(first, {
        onNone: () => null,
        onSome: ({ currency, term: base }) => {
          if (!isRecurring(term.name) || !isRecurring(base.name) || monthsOf(term.name) < monthsOf(base.name)) {
            return null;
          }
          if (term === base) return words.format.number(1);
          return h.div.class("cell-field cell-price").children(
            fields.quantity(
              {
                path: `${cell.path}.${term.name}.factor`,
                value: Math.round((priceIn(currency, term) / priceIn(currency, base)) * thousandths),
                set: (factor) =>
                  cell.set(
                    Array.reduce(currencies, cell.value, (prices, each) => {
                      const amount = priceIn(each, base);
                      const isGiven = !Number.isNaN(factor);
                      // Where the first cycle costs nothing yet, there is nothing to multiply.
                      if (isGiven && Number.isNaN(amount)) return prices;
                      const next = Number.isFinite(factor) ? Math.round((amount * factor) / thousandths) : factor;
                      return put(prices, each, term, price, isGiven ? next : null);
                    }),
                  ),
              },
              { label: `${own.factor} · ${term.label}` },
            ),
          );
        },
      });

    const isSold = (term: (typeof terms)[number]) => Array.some(cell.value, (one) => options.termOf(one) === term.name);
    const rows = [
      ...Array.map(terms, (term) => ({ term, amount: price, name: term.label })),
      ...Array.map(Array.filter(terms, isSold), (term) => ({
        term,
        amount: setupFee,
        name: `${own.setupFee} · ${term.label}`,
      })),
    ];

    return Part(
      h,
      {
        title,
        more: Array.isReadonlyArrayNonEmpty(missing) && fields.changes(own.fill, cell.set([...cell.value, ...missing])),
      },
      Table(h, words, {
        rows,
        empty: { add: null },
        key: ({ amount, term }) => `${amount.name} ${term.name}`,
        columns: [
          { name: null, cell: ({ name }) => name },
          ...(Array.some(cycles, isRecurring)
            ? [
                {
                  name: own.factor,
                  cell: ({ amount, term }: (typeof rows)[number]) => (amount === price ? factorOf(term) : null),
                },
              ]
            : []),
          ...Array.map(currencies, (currency) => ({
            name: currency.code,
            cell: ({ amount, name, term }: (typeof rows)[number]) => {
              const { path, problem, set, value } = at(currency, term, amount);
              return h.div
                .class("cell-field cell-price")
                .children(
                  fields.amount(
                    { path, value: value ?? noNumber, set: (next) => set(Number.isNaN(next) ? null : next) },
                    currency,
                    { label: `${name} · ${currency.code}`, wrong: problem },
                  ),
                );
            },
          })),
        ],
      }),
      h.p.class("field-hint").children(hint),
    );
  };

export const OnetimeFields = productPrices(["onetime"]);
export const RecurringFields = productPrices(Recurring.literals);
/** The same for what goes with products, in the cycles of those. */
export const ExtraPriceFields = (cycles: ReadonlyArray<PaidCycle>) => productPrices(cycles);

/** What a price is for that stands in a table with others: its cycle, and whether it is the fee for the setup. */
export interface PricePlace {
  readonly currency: CurrencyView;
  readonly cycle: PaidCycle;
  readonly amount: "price" | "setupFee";
}

/** One price of something, in a cell of a table that has a row for each such thing. */
export const PriceCell = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<PriceOf<PaidCycle>>, Whole>,
  { amount, currency, cycle }: PricePlace,
  label: string,
) => {
  const options = byCycle(words, texts, [cycle], [currency]);
  const [price, setupFee] = options.amounts;
  const term = {
    name: cycle,
    label,
    blank: () => ({ currency: currency.code, cycle, price: noNumber, setupFee: zero }),
  };
  const { path, problem, set, value } = amountsIn(form, cell, options).at(
    currency,
    term,
    amount === "price" ? price : setupFee,
  );
  return h.div
    .class("cell-field cell-price")
    .children(
      Fields.of(h, words, form).amount(
        { path, value: value ?? noNumber, set: (next) => set(Number.isNaN(next) ? null : next) },
        currency,
        { label, wrong: problem },
      ),
    );
};

/** The prices with those that the default currency has and others lack, by the exchange rates. */
export const inAllCurrencies = (
  words: Wording,
  texts: StaffTexts,
  prices: typeof Prices.Encoded,
  currencies: ReadonlyArray<CurrencyView>,
): typeof Prices.Encoded => [...prices, ...fillings(prices, byCycle(words, texts, PaidCycle.literals, currencies))];

type ExtensionPrice = (typeof ExtensionEdit.Encoded)["prices"][number];
type ExtensionFees = (typeof ExtensionEdit.Encoded)["fees"][number];

/** Which prices of an extension are shown: those in one currency, for everyone or for the customers of a group. */
export interface PricesShown {
  readonly currency: CurrencyView;
  readonly groupId: string | null;
}

/** For how many years at most prices are. */
export const longestOf = (prices: ReadonlyArray<ExtensionPrice>): number =>
  Array.reduce(prices, 1, (most, { years }) => Math.max(most, years));

/** What is there to pay for, in the order in which it comes in the life of a domain. */
const paidFor = ["register", "renew", "transfer"] as const;

const nothingPaid = { register: null, transfer: null, renew: null };

const extensionPrices = (words: Wording, texts: StaffTexts, { currency, groupId }: PricesShown, longest: number) => {
  const own = texts.catalog.extensions;
  return {
    currencies: [currency],
    terms: Array.makeBy(longest, (index) => ({
      name: `${index + 1}`,
      label: own.years(words.format.count(index + 1)),
      years: index + 1,
      blank: (code: CurrencyCode): ExtensionPrice => ({ currency: code, groupId, years: index + 1, ...nothingPaid }),
    })),
    // The prices of others have no place in the table.
    termOf: (price) => (price.groupId === groupId ? `${price.years}` : ""),
    amounts: Array.map(paidFor, (name) => ({
      name,
      label: own[name],
      read: (price: ExtensionPrice) => price[name],
      write: (price: ExtensionPrice, value: number | null) => {
        const changed = { ...price, [name]: value };
        return Array.every(paidFor, (kind) => changed[kind] === null) ? undefined : changed;
      },
    })),
  } as const satisfies Options<ExtensionPrice> & { readonly terms: ReadonlyArray<{ readonly years: number }> };
};

const readable = Schema.decodeUnknownOption(DomainPrices);
const readableOnes = (prices: ReadonlyArray<ExtensionPrice>) =>
  Array.flatMap(prices, (price) => Option.toArray(readable(price)));

/** The prices with those for other years that one year makes, wherever none was set for them. */
const upTo = (prices: ReadonlyArray<ExtensionPrice>, years: number): ReadonlyArray<ExtensionPrice> => {
  const kept = Array.filter(prices, (price) => price.years <= years);
  return [
    ...kept,
    ...Array.flatMap(kept, (first) =>
      first.years > 1
        ? []
        : pipe(
            Array.flatMap(Option.toArray(readable(first)), (year) => overYears(year, years)),
            Array.filter(
              (made) =>
                !Array.some(
                  kept,
                  (one) => one.years === made.years && one.currency === first.currency && one.groupId === first.groupId,
                ),
            ),
            Array.map((made) => ({ ...made, currency: first.currency, groupId: first.groupId })),
          ),
    ),
  ];
};

/**
 * What domains with an extension cost by the years that are paid for at once. Longer times follow from a single year, as
 * long as nobody sets them by hand.
 */
export const ExtensionPriceFields = <M, Whole extends object, Picks extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<ExtensionPrice>, Whole>,
  currencies: ReadonlyArray<CurrencyView>,
  shown: PricesShown,
  /** What changes which prices are shown. */
  picks: Picks,
) => {
  const fields = Fields.of(h, words, form);
  const { extensions: own, prices: common } = texts.catalog;
  const { currency, groupId } = shown;
  const longest = longestOf(cell.value);
  const options = extensionPrices(words, texts, shown, longest);
  const { at } = amountsIn(form, cell, options);
  const everyones = amountsIn(form, cell, extensionPrices(words, texts, { currency, groupId: null }, longest));
  const isShown = (price: ExtensionPrice) => price.currency === currency.code && price.groupId === groupId;
  const mine = Array.filter(cell.value, isShown);
  const read = readableOnes(mine);
  const year = Option.getOrElse(
    Array.findFirst(read, ({ years }) => years === 1),
    () => nothingPaid,
  );
  const made = overYears(year, longest);

  /** The prices with another one for a year, which the longer times follow. */
  const withYear = (kind: (typeof paidFor)[number], value: number | null) => {
    const first = {
      ...Option.getOrElse(
        Array.findFirst(mine, ({ years }) => years === 1),
        () => ({ currency: currency.code, groupId, years: 1, ...nothingPaid }),
      ),
      [kind]: value,
    };
    // While something is typed that is no price yet, the others are as if there were none.
    const to = Option.getOrElse(Array.head(readableOnes([first])), () => nothingPaid);
    const others = Array.flatMap(following(read, { from: year, to }, longest), (price) =>
      price.years === 1 || Array.every(paidFor, (one) => price[one] === null)
        ? []
        : [{ ...price, currency: currency.code, groupId }],
    );
    return [
      ...Array.filter(cell.value, (price) => !isShown(price)),
      ...(Array.every(paidFor, (one) => first[one] === null) ? [] : [first]),
      ...others,
    ];
  };

  const missing =
    groupId === null
      ? fillings(cell.value, {
          ...options,
          currencies: Array.filter(currencies, (one) => one.isDefault || one === currency),
        })
      : [];

  return Part(
    h,
    {
      title: common.label,
      more: h.div
        .class("row unlabelled")
        .children(
          Array.isReadonlyArrayNonEmpty(missing) && fields.changes(common.fill, cell.set([...cell.value, ...missing])),
          picks,
        ),
    },
    Table(h, words, {
      rows: options.terms,
      empty: { add: null },
      key: ({ name }) => name,
      columns: [
        { name: own.period, cell: ({ label }) => label },
        ...Array.map(options.amounts, (amount) => ({
          name: amount.label,
          cell: (term: (typeof options.terms)[number]) => {
            const { path, problem, set, value } = at(currency, term, amount);
            const isMade = term.years > 1 && value !== null && value === made[term.years - 1]?.[amount.name];
            const general = groupId === null ? null : everyones.at(currency, term, amount).value;
            // A transfer comes with one year.
            if (amount.name === "transfer" && term.years > 1 && value === null) {
              return h.div.class("cell-field").children("–");
            }
            return h.div.class("cell-field cell-price", isMade && "is-made").children(
              fields.optionalAmount(
                {
                  path,
                  value,
                  set: (next) => (term.years === 1 ? cell.set(withYear(amount.name, next)) : set(next)),
                },
                currency,
                {
                  label: `${amount.label} · ${term.label}`,
                  wrong: problem,
                  ...(general === null ? {} : { none: Fields.amountsOf(words, currency).show(general) }),
                },
              ),
            );
          },
        })),
      ],
    }),
    h.div.class("form-pairs").children(
      h.div.class("stack").children(
        fields.select(
          {
            path: `${cell.path}.longest`,
            value: `${longest}`,
            set: (next) => cell.set(upTo(cell.value, Number.parseInt(next, 10))),
          },
          {
            label: own.longestPeriod,
            hint: groupId === null ? own.pricesHint : own.groupPricesHint,
            options: Array.makeBy(10, (index) => ({
              value: `${index + 1}`,
              label: own.years(words.format.count(index + 1)),
            })),
          },
        ),
      ),
    ),
  );
};

const nothing = {
  idProtection: null,
  records: null,
  forwards: null,
  grace: null,
  redemption: null,
} satisfies Omit<ExtensionFees, "currency" | "groupId">;

/** The place of one fee of an extension in its form, and what everyone pays where a group is shown. */
export const extensionFee = <Whole extends object>(
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<ExtensionFees>, Whole>,
  { currency, groupId }: PricesShown,
  name: keyof typeof nothing,
) => {
  const placeFor = (group: string | null) => {
    const term = {
      name: "fees",
      label: "",
      blank: (code: CurrencyCode): ExtensionFees => ({ currency: code, groupId: group, ...nothing }),
    };
    const amount: Amounts<ExtensionFees> = {
      name,
      label: "",
      read: (fees) => fees[name],
      write: (fees, value) => {
        const changed = { ...fees, [name]: value };
        return Array.every(Struct.keys(nothing), (key) => changed[key] === null) ? undefined : changed;
      },
    };
    return amountsIn(form, cell, {
      currencies: [currency],
      terms: [term],
      termOf: (fees) => (fees.groupId === group ? term.name : ""),
      amounts: [amount],
    }).at(currency, term, amount);
  };
  return { ...placeFor(groupId), general: groupId === null ? null : placeFor(null).value };
};
