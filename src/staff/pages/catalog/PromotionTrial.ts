/** What a promotion would take off one thing that somebody orders, as long as it is being written. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { SelectField } from "#components/Control";
import { Loaded } from "#components/Loaded";
import { currencies as namesOf } from "#components/Profile";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { Rows } from "#components/Table";
import { Words } from "#components/Words";
import { type Amount, times } from "#domain/Amount";
import { Cycle } from "#domain/Cycle";
import type { ExtensionEntry } from "#domain/ExtensionPrices";
import { ProductId } from "#domain/Ids";
import { Currency } from "#domain/Money";
import { mostOff, PromotionTrial, type PromotionTrialResult } from "#domain/Promotions";
import { Extension } from "#domain/Text";
import { DomainKind } from "#domain/Vocabulary";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { ListExtensions } from "./Parts.ts";

class TryPromotion extends UiHttpApi.QueryService<TryPromotion>()("staff/TryPromotion", {
  ...queries,
  group: "catalog",
  endpoint: "tryPromotion",
}) {}

const Props = Schema.Struct({
  /** Nothing before what decides the price is whole. */
  terms: Schema.NullOr(PromotionTrial.fields.promotion),
  isForDomains: Schema.Boolean,
  maxUses: Schema.NullOr(Schema.Finite),
  products: Schema.Array(Schema.Struct({ id: ProductId, name: Schema.String, cycles: Schema.Array(Cycle) })),
  /** The default one first. */
  currencies: Schema.Array(Currency),
});

/** What was picked. As long as nothing was, the first is tried that the promotion is for. */
const Picked = Schema.Struct({
  product: Schema.NullOr(ProductId),
  cycle: Schema.NullOr(Cycle),
  extension: Schema.NullOr(Extension),
  kind: Schema.NullOr(DomainKind),
  currency: Schema.NullOr(Schema.String),
});

const itemOf = (
  picked: typeof Picked.Type,
  { isForDomains, products, terms }: typeof Props.Type,
  extensions: ReadonlyArray<ExtensionEntry>,
): PromotionTrial["item"] | undefined => {
  if (isForDomains) {
    const domains = terms?.domains ?? null;
    const extension = picked.extension ?? domains?.extensions[0] ?? extensions[0]?.extension;
    return extension === undefined
      ? undefined
      : {
          _tag: "Domain",
          extension,
          kind: picked.kind ?? domains?.kinds[0] ?? "register",
          years: domains?.years[0] ?? 1,
        };
  }
  const named = (id: ProductId | null | undefined) =>
    Array.findFirst(products, (product) => product.id === id).pipe(Option.getOrUndefined);
  const product = named(picked.product) ?? named(terms?.products[0]) ?? products[0];
  if (product === undefined) return undefined;
  const cycle =
    Array.findFirst(product.cycles, (one) => one === picked.cycle).pipe(Option.getOrUndefined) ??
    Array.findFirst(product.cycles, (one) => Array.contains(terms?.cycles ?? [], one)).pipe(Option.getOrUndefined) ??
    product.cycles[0];
  return cycle === undefined ? undefined : { _tag: "Product", product: product.id, cycle };
};

const Message = UiSchema.TaggedEnum({
  ProductPicked: { product: ProductId },
  CyclePicked: { cycle: Cycle },
  ExtensionPicked: { extension: Extension },
  KindPicked: { kind: DomainKind },
  CurrencyPicked: { currency: Schema.String },
});

export const TriedPromotion = Html.component({
  name: "TriedPromotion",
  props: Props,
  model: Picked,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    extensions: {
      query: ListExtensions,
      args: ({ props: { isForDomains } }) => (isForDomains ? { query: {} } : undefined),
    },
    trial: {
      query: TryPromotion,
      args: ({ model, props, queries: { extensions } }) => {
        const item = itemOf(model, props, Option.getOrElse(AsyncResult.value(extensions), Array.empty<ExtensionEntry>));
        const currency =
          Array.findFirst(props.currencies, ({ code }) => code === model.currency).pipe(Option.getOrUndefined) ??
          props.currencies[0];
        return props.terms === null || item === undefined || currency === undefined
          ? undefined
          : { payload: { promotion: props.terms, item, currency: currency.code } };
      },
      debounce: "400 millis",
    },
  },
})
  .make({
    init: () => ({ product: null, cycle: null, extension: null, kind: null, currency: null }),
    update: {
      ProductPicked: ($, { product }) => $.evolve({ product: () => product }),
      CyclePicked: ($, { cycle }) => $.evolve({ cycle: () => cycle }),
      ExtensionPicked: ($, { extension }) => $.evolve({ extension: () => extension }),
      KindPicked: ($, { kind }) => $.evolve({ kind: () => kind }),
      CurrencyPicked: ($, { currency }) => $.evolve({ currency: () => currency }),
    },
    view: (h, model) => {
      const { texts, words } = h.reads;
      const { catalog, titles } = texts;
      const { format, messages } = words;
      const { trial: own, ...promotions } = catalog.promotions;
      const { currencies, maxUses, products } = h.props;
      const extensions = Option.getOrElse(AsyncResult.value(h.queries.extensions), Array.empty<ExtensionEntry>);
      const item = itemOf(model, h.props, extensions);

      const about = (name: string, label: string) => ({ id: h.id(name), name: h.id(name), label, isRequired: true });
      const choices =
        item === undefined
          ? []
          : item._tag === "Product"
            ? [
                SelectField(h, words, {
                  ...about("product", titles.Product),
                  options: Array.map(products, ({ id, name }) => ({ value: id, label: name })),
                  value: item.product,
                  onPick: (product) => Message.ProductPicked({ product }),
                }),
                SelectField(h, words, {
                  ...about("cycle", catalog.products.cycle),
                  options: Array.map(
                    Array.flatMap(products, ({ cycles, id }) => (id === item.product ? cycles : [])),
                    (cycle) => ({ value: cycle, label: messages.vocabulary.cycle[cycle] }),
                  ),
                  value: item.cycle,
                  onPick: (cycle) => Message.CyclePicked({ cycle }),
                }),
              ]
            : [
                SelectField(h, words, {
                  ...about("extension", catalog.extensions.extension),
                  options: Array.map(extensions, ({ extension }) => ({
                    value: extension,
                    label: format.host(extension),
                  })),
                  value: item.extension,
                  onPick: (extension) => Message.ExtensionPicked({ extension }),
                }),
                SelectField(h, words, {
                  ...about("kind", promotions.domainKinds),
                  options: [
                    { value: "register", label: catalog.extensions.register },
                    { value: "transfer", label: catalog.extensions.transfer },
                  ],
                  value: item.kind,
                  onPick: (kind) => Message.KindPicked({ kind }),
                }),
              ];

      const outcome = (result: PromotionTrialResult) => {
        const { currency, first, renewals, rule, setup } = result;
        const money = (amount: Amount) => format.money({ amount, currency });
        const most = mostOff(result);
        const rows = [
          { name: own.first, ...first },
          ...(setup === null ? [] : [{ name: catalog.prices.setupFee, ...setup }]),
          ...Array.map(renewals, ({ from, until, ...lowered }) => ({
            name:
              until !== null
                ? own.renewalsTo(format.count(until))
                : from === 1
                  ? own.everyRenewal
                  : own.renewalsFrom(format.number(from)),
            ...lowered,
          })),
        ] as const;
        return h.div.class("stack stack-l").children(
          rule !== null && h.p.class("notice notice-warn").children(messages.rule[rule]),
          Rows(h, words, {
            rows,
            isFixed: true,
            key: ({ name }) => name,
            columns: [
              { name: own.payment, cell: ({ name }) => name },
              { name: own.listed, isNumber: true, cell: ({ listed }) => money(listed) },
              { name: promotions.discount, isNumber: true, cell: ({ off }) => (off === 0 ? "–" : money(off)) },
              { name: catalog.prices.price, isNumber: true, cell: ({ price }) => h.strong(money(price)) },
            ],
          }),
          most !== null &&
            most > 0 &&
            Part(
              h,
              { title: own.most },
              Facts(h, [
                [own.perOrder, money(most)],
                [promotions.maxUses, maxUses === null ? promotions.unlimited : format.number(maxUses)],
                [own.total, maxUses === null ? null : h.strong(money(times(most, maxUses)))],
              ]),
            ),
        );
      };

      return h.aside.class("sum").children(
        Part(
          h,
          { title: own.title },
          h.div.class("form-pairs").children(
            h.div.class("stack").children(
              ...choices,
              currencies.length > 1 &&
                SelectField(h, words, {
                  ...about("currency", promotions.currency),
                  options: namesOf(words, currencies),
                  value: model.currency ?? currencies[0]?.code ?? null,
                  onPick: (currency) => Message.CurrencyPicked({ currency }),
                }),
            ),
          ),
        ),
        item !== undefined && h.props.terms !== null && Loaded(h, words, h.queries.trial, outcome),
      );
    },
  })
  .pipe(Component.provide([ListExtensions.layer, TryPromotion.layer]));
