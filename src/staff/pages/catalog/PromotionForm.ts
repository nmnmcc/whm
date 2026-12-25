/** The form for a promotion, whether it is new or there already, or for many codes at once. */
import { Array, Option, pipe, Record, Schema, Struct } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Fields } from "#components/Fields";
import * as Form from "#components/Form";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { Cycle } from "#domain/Cycle";
import type { Discount } from "#domain/Discount";
import type { Currency } from "#domain/Money";
import { noNumber } from "#domain/Problem";
import { PromotionInput, PromotionTrial } from "#domain/Promotions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { ProductChecks, type Shelves } from "./Parts.ts";
import { TriedPromotion } from "./PromotionTrial.ts";

export class GetPromotion extends UiHttpApi.QueryService<GetPromotion>()("staff/GetPromotion", {
  ...queries,
  group: "catalog",
  endpoint: "promotion",
}) {}

export const filled = Form.filled(PromotionInput);

type Values = typeof PromotionInput.Encoded;
/** What a promotion gives, and to whom, whatever its codes are. */
type Terms = Omit<Values, "code" | "maxUses">;
type Off = typeof Discount.Encoded;

/** The part of a form for one promotion that promotions with many codes have too. */
export const termsOf = ({ path, set, value }: Form.Cell<Values, Values>): Form.Cell<Terms, Values> => ({
  path,
  value,
  set: (next) => set({ ...value, ...next }),
});

/** What an API may leave out, and what that means. */
const usual = { domains: null, presentCustomersOnly: false, groups: [] } as const satisfies Partial<Terms>;

export const blank: Terms = {
  ...usual,
  discount: { _tag: "Percent", rate: noNumber },
  recurring: false,
  renewals: null,
  cycles: [],
  products: [],
  startsOn: null,
  endsOn: null,
  oncePerCustomer: false,
  newCustomersOnly: false,
  notes: "",
};

const { promotion: Tried } = PromotionTrial.fields;
const decode = Schema.decodeOption(Tried);

/** What the form offers to choose from. */
export interface Offered {
  readonly shelves: Shelves;
  readonly customerGroups: CatalogChoices["customerGroups"];
  /** The default one first. */
  readonly currencies: ReadonlyArray<Currency>;
}

export const PromotionInputs = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  fields: Fields<M, Whole>,
  { path, set, value: given }: Form.Cell<Terms, Whole>,
  { currencies, customerGroups, shelves }: Offered,
  {
    code,
    maxUses,
    uses,
  }: {
    /** The field for the code, or for how all of them begin. */
    readonly code: Form.Drawn<M>;
    /** The field for how often it can be used, or how many codes there are. */
    readonly uses: Form.Drawn<M>;
    readonly maxUses: number | null;
  },
) => {
  const { catalog, titles } = texts;
  const own = catalog.promotions;
  const value = { ...usual, ...given };
  const terms = { path, set, value };
  const { discount, domains, recurring } = value;
  const put = (next: Off): Whole => terms.set({ ...value, discount: next });
  const at = <K extends keyof Terms>(key: K) => Form.at(terms, key);

  /** What is taken off at first, if another kind of discount is chosen. */
  const blankOff = (tag: Off["_tag"]): Off =>
    tag === "Percent"
      ? { _tag: tag, rate: noNumber }
      : tag === "FreeSetup"
        ? { _tag: tag }
        : { _tag: tag, amounts: "amounts" in discount ? discount.amounts : {} };

  const amounts = (off: Extract<Off, { readonly amounts: unknown }>) =>
    fields.group(
      `${terms.path === "" ? "" : `${terms.path}.`}discount.amounts`,
      { label: own.amounts, hint: own.amountsHint },
      ...Array.map(currencies, (currency) =>
        fields.optionalAmount(
          {
            path: `${at("discount").path}.amounts.${currency.code}`,
            value: off.amounts[currency.code] ?? null,
            set: (amount) =>
              put({
                ...off,
                amounts:
                  amount === null
                    ? Record.remove(off.amounts, currency.code)
                    : { ...off.amounts, [currency.code]: amount },
              }),
          },
          currency,
          { label: currency.code },
        ),
      ),
    );

  const forProducts = [
    ProductChecks(h, words, texts, fields, at("products"), shelves, {
      label: catalog.forProducts,
      hint: own.noneMeansAll,
    }),
    fields.checks(at("cycles"), {
      label: own.cycles,
      hint: own.noneMeansAll,
      // What is free anyway needs no discount.
      options: pipe(
        Cycle.literals,
        Array.filter((cycle) => cycle !== "free" || Array.contains(value.cycles, cycle)),
        Array.map((cycle) => ({ value: cycle, label: words.messages.vocabulary.cycle[cycle] })),
      ),
    }),
  ] as const;

  const forDomains = (some: NonNullable<Terms["domains"]>) => {
    const cell = { path: at("domains").path, value: some, set: at("domains").set };
    return [
      fields.lines(Form.at(cell, "extensions"), { label: titles.Extensions, hint: own.emptyMeansAll }),
      fields.integers(Form.at(cell, "years"), { label: own.years, hint: own.emptyMeansAll }),
      fields.checks(Form.at(cell, "kinds"), {
        label: own.domainKinds,
        hint: own.noneMeansAll,
        options: [
          { value: "register", label: catalog.extensions.register },
          { value: "transfer", label: catalog.extensions.transfer },
        ],
      }),
    ] as const;
  };

  const kinds = Array.filter(
    Struct.keys(own.kinds),
    // Domains have no setup fee.
    (kind) => domains === null || kind !== "FreeSetup",
  );

  return h.div.class("columns columns-l").children(
    h.div.class("stack stack-l").children(
      h.section.class("form-pairs").children(
        h.div.class("stack").children(
          h.h2(own.discount),
          code,
          fields.select(
            { path: `${at("discount").path}._tag`, value: discount._tag, set: (tag) => put(blankOff(tag)) },
            { label: own.discount, options: Array.map(kinds, (kind) => ({ value: kind, label: own.kinds[kind] })) },
          ),
          discount._tag === "Percent" &&
            fields.rate(
              { path: `${at("discount").path}.rate`, value: discount.rate, set: (rate) => put({ ...discount, rate }) },
              { label: own.rate },
            ),
          "amounts" in discount && amounts(discount),
          // There is no setup fee but the first, and domains are renewed at their usual price.
          discount._tag !== "FreeSetup" &&
            domains === null &&
            fields.checkbox(at("recurring"), { label: own.recurring }),
          discount._tag !== "FreeSetup" &&
            domains === null &&
            recurring &&
            fields.optionalInteger(at("renewals"), { label: own.renewals, none: own.allRenewals }),
        ),
      ),
      h.section.class("form").children(
        h.h2(own.limits),
        fields.segments(
          {
            path: `${at("domains").path}-isOn`,
            value: domains === null ? "products" : "domains",
            set: (next) =>
              terms.set({
                ...value,
                products: [],
                cycles: [],
                recurring: false,
                renewals: null,
                ...(next === "products"
                  ? { domains: null }
                  : {
                      domains: { extensions: [], kinds: [], years: [] },
                      discount: discount._tag === "FreeSetup" ? blankOff("Percent") : discount,
                    }),
              }),
          },
          {
            label: own.appliesTo,
            options: [
              { value: "products", label: titles.Products },
              { value: "domains", label: titles.Domains },
            ],
          },
        ),
        ...(domains === null ? forProducts : forDomains(domains)),
        fields.checkbox(at("newCustomersOnly"), { label: own.newCustomersOnly }),
        fields.checkbox(at("presentCustomersOnly"), { label: own.presentCustomersOnly }),
        fields.checkbox(at("oncePerCustomer"), { label: own.oncePerCustomer }),
        Array.isReadonlyArrayNonEmpty(customerGroups) &&
          fields.checks(at("groups"), {
            label: titles.CustomerGroups,
            hint: own.noneMeansAll,
            options: Array.map(customerGroups, ({ id, name }) => ({ value: id, label: name })),
          }),
      ),
      h.section
        .class("form-pairs")
        .children(
          h.div
            .class("stack")
            .children(
              h.h2(own.duration),
              fields.optionalDay(at("startsOn"), { label: own.startsOn }),
              fields.optionalDay(at("endsOn"), { label: own.endsOn }),
              uses,
              fields.area(at("notes"), { label: own.notes, rows: 2 }),
            ),
        ),
    ),
    TriedPromotion(h, {
      props: {
        terms: Option.getOrNull(decode(Struct.pick(value, Struct.keys(Tried.fields)))),
        isForDomains: domains !== null,
        maxUses,
        currencies,
        products: Array.flatMap(shelves.products, ({ id, name, prices, status }) => {
          const cycles = Array.map(prices, Struct.get("cycle"));
          return status === "retired" || Array.isReadonlyArrayEmpty(cycles)
            ? []
            : [{ id, name: words.translate(name), cycles }];
        }),
      },
    }),
  );
};
