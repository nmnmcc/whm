/**
 * What something costs, in one table for all currencies and terms. A field
 * that is left empty means that it is not offered there.
 *
 * Only the prices themselves are in the form. A field finds its own by the
 * currency and the term, so that the table stays the same while prices come
 * and go.
 */
import { Array, Match, Option, pipe, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { nameOf } from "#components/Control";
import { amountsOf, type Parts } from "#components/Fields";
import type * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import { Amount, zero } from "#domain/Amount";
import type { CurrencyView } from "#domain/Currencies";
import { Recurring } from "#domain/Cycle";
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

interface Options<Price extends Priced> {
  readonly label: string;
  readonly hint: string;
  readonly currencies: ReadonlyArray<CurrencyView>;
  /** The columns, each with a price that has no amounts yet. */
  readonly terms: ReadonlyArray<{
    readonly name: string;
    readonly label: string;
    readonly blank: (currency: CurrencyCode) => Price;
  }>;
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

const PriceTable = <M, Whole extends object, Price extends Priced>(
  h: Html.H<M>,
  words: Wording,
  { catalog: { prices: texts } }: StaffTexts,
  form: Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<Price>, Whole>,
  options: Options<Price>,
) => {
  const { amounts, currencies, hint, label, termOf, terms } = options;
  const { common } = words.messages;
  const places = new Map(
    Array.map(cell.value, (price, index) => [slot(price.currency, termOf(price)), index] as const),
  );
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
            const notation = amountsOf(words, currency);
            return h.tbody.key(currency.code).children(
              ...Array.map(amounts, (amount) =>
                h.tr.key(amount.name).children(
                  h.th
                    .id(idOf(slot(currency.code, amount.name)))
                    .attr("scope", "row")
                    .children(h.span.class("prices-currency").children(currency.code), " ", amount.label),
                  ...Array.map(terms, (term) => {
                    const at = slot(currency.code, term.name);
                    const path = `${cell.path}.${at}.${amount.name}`;
                    const index = places.get(at);
                    const price = index === undefined ? undefined : cell.value[index];
                    const problem =
                      index === undefined ? undefined : form.problem(`${cell.path}.${index}.${amount.name}`);
                    const set = (value: number | null): Whole => {
                      const next = Option.fromUndefinedOr(amount.write(price ?? term.blank(currency.code), value));
                      return cell.set(
                        index === undefined
                          ? [...cell.value, ...Option.toArray(next)]
                          : Option.match(next, {
                              onNone: () => Array.remove(cell.value, index),
                              onSome: (changed) =>
                                Array.map(cell.value, (other, position) => (position === index ? changed : other)),
                            }),
                      );
                    };
                    const value = price === undefined ? null : amount.read(price);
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
const cyclePrices =
  <Cycle extends PaidCycle>(cycles: ReadonlyArray<Cycle>) =>
  <M, Whole extends object>(
    h: Html.H<M>,
    words: Wording,
    texts: StaffTexts,
    form: Parts<Whole>,
    cell: Form.Cell<ReadonlyArray<PriceOf<Cycle>>, Whole>,
    currencies: ReadonlyArray<CurrencyView>,
    /** What is particular about these prices. */
    hint: string = texts.catalog.prices.hint,
  ) =>
    PriceTable<M, Whole, PriceOf<Cycle>>(h, words, texts, form, cell, {
      label: texts.catalog.prices.label,
      hint,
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
          label: texts.catalog.prices.price,
          read: ({ price }) => (Number.isNaN(price) ? null : price),
          // A fee without a price stays, so that nobody has to type it again.
          write: (price, amount) =>
            amount === null && price.setupFee === zero ? undefined : { ...price, price: amount ?? noNumber },
        },
        {
          name: "setupFee",
          label: texts.catalog.prices.setupFee,
          read: ({ setupFee }) => (setupFee === zero ? null : setupFee),
          write: (price, amount) =>
            amount === null && Number.isNaN(price.price) ? undefined : { ...price, setupFee: amount ?? zero },
        },
      ],
    });

export const OnetimeFields = cyclePrices(["onetime"]);
export const RecurringFields = cyclePrices(Recurring.literals);
/** For what goes with products of either kind. */
export const PriceFields = cyclePrices(PaidCycle.literals);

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
  form: Parts<Whole>,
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
  form: Parts<Whole>,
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
