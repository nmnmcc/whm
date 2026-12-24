/**
 * What something costs, in one table for all currencies and terms. A field
 * that is left empty means that it is not offered there. The terms stand
 * beside each other, or below each other where they are ways to pay.
 *
 * Only the prices themselves are in the form. A field finds its own by the
 * currency and the term, so that the table stays the same while prices come
 * and go.
 */
import { Array, Match, Option, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { nameOf } from "#components/Control";
import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Part } from "#components/Record";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import { Amount, zero } from "#domain/Amount";
import type { CurrencyView } from "#domain/Currencies";
import { isRecurring, monthsOf, Recurring } from "#domain/Cycle";
import { DomainPrices, type ExtensionEdit, overYears } from "#domain/Extensions";
import { convert } from "#domain/Money";
import { PaidCycle, type Prices } from "#domain/Prices";
import { noNumber } from "#domain/Problem";
import type { CurrencyCode } from "#domain/Text";
import type { DomainExtra } from "#domain/Vocabulary";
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
  readonly label: string;
  readonly hint: string;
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

const PriceTable = <M, Whole extends object, Price extends Priced>(
  h: Html.H<M>,
  words: Wording,
  { catalog: { prices: texts } }: StaffTexts,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<Price>, Whole>,
  options: Options<Price>,
) => {
  const { amounts, currencies, hint, label, terms } = options;
  const { common } = words.messages;
  const { at } = amountsIn(form, cell, options);
  const missing = fillings(cell.value, options);
  const idOf = (name: string): string => form.id(`${cell.path}.${name}`);

  return h.fieldset.class("field").children(
    h.legend.class("field-label").children(...nameOf(h, words, { label, isRequired: false })),
    h.p.class("field-hint").children(hint),
    h.div
      .class("scroll")
      .attr("tabindex", "0")
      .children(
        h.table.class("prices").children(
          h.thead(
            h.tr(
              h.td,
              ...Array.map(terms, (term) =>
                h.th.key(term.name).id(idOf(term.name)).attr("scope", "col").children(term.label),
              ),
            ),
          ),
          ...Array.map(currencies, (currency) => {
            const notation = Fields.amountsOf(words, currency);
            return h.tbody.key(currency.code).children(
              ...Array.map(amounts, (amount) =>
                h.tr.key(amount.name).children(
                  h.th
                    .id(idOf(slot(currency.code, amount.name)))
                    .attr("scope", "row")
                    .children(h.span.class("prices-currency").children(currency.code), " ", amount.label),
                  ...Array.map(terms, (term) => {
                    const { path, problem, set, value } = at(currency, term, amount);
                    return h.td
                      .key(term.name)
                      .attr("data-label", term.label)
                      .children(
                        form.written(
                          h.input.attrs({
                            name: path,
                            type: "text",
                            inputmode: "decimal",
                            autocomplete: "off",
                            "aria-labelledby": `${idOf(slot(currency.code, amount.name))} ${idOf(term.name)}`,
                            "aria-invalid": problem === undefined ? undefined : "true",
                            "aria-describedby": problem === undefined ? undefined : form.id(`${path}-problem`),
                          }),
                          {
                            path,
                            value: value === null ? "" : notation.show(value),
                            set: (typed) => {
                              const amountTyped = notation.read(typed);
                              return set(Number.isNaN(amountTyped) ? null : amountTyped);
                            },
                          },
                        ),
                        problem !== undefined &&
                          h.p
                            .class("field-problem")
                            .id(form.id(`${path}-problem`))
                            .children(Match.valueTags(problem, common.problem(words.format))),
                      );
                  }),
                ),
              ),
            );
          }),
        ),
      ),
    Array.isReadonlyArrayNonEmpty(missing) &&
      h.div(form.changes(h.button.class("button"), cell.set([...cell.value, ...missing])).children(texts.fill)),
  );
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
    label: own.label,
    hint: own.hint,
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

/** For whom prices are: the customers of a group, or everyone. */
type Payers = { readonly id: string; readonly name: string } | null;

/**
 * What domains with an extension cost, by the years that are paid for at
 * once: for everyone, or for the customers of a group.
 */
export const ExtensionPriceFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<ExtensionPrice>, Whole>,
  currencies: ReadonlyArray<CurrencyView>,
  group: Payers,
) => {
  const groupId = group?.id ?? null;
  const termOf = (price: Pick<ExtensionPrice, "groupId" | "years">) => `${price.groupId ?? "all"}-${price.years}`;
  const own = texts.catalog.extensions;
  const amount = (name: "register" | "renew" | "transfer"): Amounts<ExtensionPrice> => ({
    name,
    label: own[name],
    read: (price) => price[name],
    write: (price, value) => {
      const changed = { ...price, [name]: value };
      return changed.register === null && changed.transfer === null && changed.renew === null ? undefined : changed;
    },
  });
  // Where a year has a price, the further ones follow from it.
  const extended = pipe(
    cell.value,
    Array.filter((price) => price.groupId === groupId && price.years === 1),
    Array.flatMap(({ currency, ...price }) =>
      Option.match(Schema.decodeOption(DomainPrices)(price), {
        onNone: () => [],
        onSome: (first) => Array.map(overYears(first, 10), (prices) => ({ ...prices, currency, groupId })),
      }),
    ),
  );
  const isExtended = (price: ExtensionPrice) =>
    price.groupId === groupId && Array.some(extended, ({ currency }) => currency === price.currency);
  const table = PriceTable(h, words, texts, form, cell, {
    label: group === null ? texts.catalog.prices.label : own.groupPrices(group.name),
    hint: group === null ? own.pricesHint : own.groupPricesHint,
    currencies,
    terms: Array.makeBy(10, (index) => {
      const years = index + 1;
      return {
        name: termOf({ groupId, years }),
        label: own.years(words.format.count(years)),
        blank: (currency: CurrencyCode): ExtensionPrice => ({
          currency,
          groupId,
          years,
          register: null,
          transfer: null,
          renew: null,
        }),
      };
    }),
    termOf,
    amounts: [amount("register"), amount("transfer"), amount("renew")],
  });
  return h.div
    .class("stack")
    .children(
      table,
      extended.length > 0 &&
        h.div(
          form
            .changes(
              h.button.class("button"),
              cell.set([...Array.filter(cell.value, (price) => !isExtended(price)), ...extended]),
            )
            .children(own.fillYears),
          h.p.class("field-hint").children(own.fillYearsHint),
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

const fee = (name: keyof typeof nothing, label: string): Amounts<ExtensionFees> => ({
  name,
  label,
  read: (fees) => fees[name],
  write: (fees, value) => {
    const changed = { ...fees, [name]: value };
    return Array.every(Struct.keys(nothing), (key) => changed[key] === null) ? undefined : changed;
  },
});

/** What else domains with an extension cost: their extras, and renewals after they have expired. */
export const ExtensionFeeFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<ExtensionFees>, Whole>,
  currencies: ReadonlyArray<CurrencyView>,
  group: Payers,
  /** Only what the registrar of the extension can do. */
  extras: ReadonlyArray<DomainExtra>,
) => {
  const groupId = group?.id ?? null;
  const own = texts.catalog.extensions;
  const { domainExtra } = words.messages.vocabulary;
  const termOf = (fees: Pick<ExtensionFees, "groupId">) => `${fees.groupId ?? "all"}-fees`;
  return PriceTable(h, words, texts, form, cell, {
    label: group === null ? own.fees : own.groupFees(group.name),
    hint: group === null ? own.feesHint : own.groupPricesHint,
    currencies,
    terms: [
      {
        name: termOf({ groupId }),
        label: own.fee,
        blank: (currency: CurrencyCode): ExtensionFees => ({ currency, groupId, ...nothing }),
      },
    ],
    termOf,
    amounts: [
      ...Array.map(extras, (extra) => fee(extra, own.extraFee(domainExtra[extra]))),
      fee("grace", own.graceFee),
      fee("redemption", own.redemptionFee),
    ],
  });
};
