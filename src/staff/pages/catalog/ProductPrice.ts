/** Another price for a product: what each cycle costs from a day on, for those who order it and for those who have it. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Empty } from "#components/Show";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { PriceChangeId } from "#domain/Ids";
import { earliestOf, PriceChange, PriceChangePreview, PriceReach } from "#domain/PriceChanges";
import type { ProductView } from "#domain/Products";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetProduct } from "./Parts.ts";
import {
  Ahead,
  changeOf,
  CheckChange,
  EffectFigures,
  GetPriceChangeChoices,
  Intent,
  IntentFields,
  intentOf,
  ItemTable,
  LastLook,
  paidFor,
  planningLayers,
  Reckoned,
  termsOf,
  UnmovedTable,
} from "./Repricing.ts";

const Input = Schema.Struct({ ...Intent.fields, change: PriceChange.cases.Product });
const Values = Schema.toEncoded(Input);
type Values = typeof Values.Type;

const PriceForm = Form.make("ProductPriceForm", {
  input: Input,
  command: CheckChange,
  args: (intent) => ({ payload: intent }),
});

const Message = UiSchema.TaggedEnum({
  Checked: { preview: PriceChangePreview, values: Values },
  Closed: {},
  Planned: { id: PriceChangeId },
});

const { PriceChange: address } = Router.navigable(StaffRoute);

const read = Schema.decodeOption(Input);

/** What a product costs in the store, cycle by cycle. */
const listedOf = ({ payment }: ProductView) => (payment._tag === "Recurring" ? payment.prices : []);

export const ProductPrice = Html.component({
  name: "ProductPrice",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductPrice"]) }),
  /** What the server said of what was sent, while somebody looks at it a last time. */
  model: Schema.NullOr(Schema.Struct({ intent: Intent, preview: PriceChangePreview })),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    product: { query: GetProduct, args: ({ props: { route } }) => ({ params: route.params }) },
    choices: { query: GetPriceChangeChoices, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: {
      Checked: (_, { preview, values }) =>
        pipe(
          read(values),
          Option.map((intent) => ({ intent, preview })),
          Option.getOrNull,
        ),
      Closed: () => null,
      Planned: ($, { id }) => $.set(null).run(address.push({ params: { id } }).pipe(Command.asNoop)),
    },
    view: (h, asked) => {
      const { texts, visit, words } = h.reads;
      const { sales, titles } = texts;
      const { priceChange: own } = sales;
      const { format, messages, today, translate } = words;

      return LoadedPage(
        h,
        words,
        AsyncResult.all({ choices: h.queries.choices, product: h.queries.product }),
        ({ choices: { currencies, noticeDays }, product }) => {
          const rows = Array.flatMap(listedOf(product), ({ currency: code, cycle, price: now }, index) =>
            Array.map(
              Array.filter(currencies, (one) => one.code === code),
              (currency) => ({ index, currency, cycle, now: { amount: now, currency } }),
            ),
          );
          const notice = { on: today, reason: {} };

          const filling = (prices: Array.NonEmptyReadonlyArray<Values["change"]["prices"][number]>) =>
            PriceForm(h, {
              props: {
                subject: null,
                initial: {
                  change: { _tag: "Product", productId: product.id, prices, reach: "everybody" },
                  day: earliestOf({ today, days: noticeDays }, notice),
                  sparesUnlisted: true,
                  sparesPromoted: true,
                  notice,
                },
                success: null,
              },
              onEmit: { Sent: ({ result, values }) => Message.Checked({ preview: result, values }) },
              view: (form) => {
                const fields = Fields.of(h, words, form);
                const { value: whole } = form.whole;
                const change = fields.cell("change");
                const list = Form.at(change, "prices");
                const intent = intentOf(whole);
                const rest = IntentFields(
                  fields,
                  {
                    day: fields.cell("day"),
                    notice: fields.cell("notice"),
                    sparesPromoted: fields.cell("sparesPromoted"),
                    sparesUnlisted: fields.cell("sparesUnlisted"),
                  },
                  h,
                  words,
                  texts,
                  noticeDays,
                );
                const wanted = (index: number) => list.value[index]?.price ?? 0;
                const cellOf = (index: number, price: number) => ({
                  path: `${list.path}.${index}.price`,
                  value: price,
                  set: (next: number) =>
                    list.set(Array.map(list.value, (one, place) => (place === index ? { ...one, price: next } : one))),
                });
                return Reckoned(h, {
                  props: { terms: termsOf(intent) },
                  view: (preview) => {
                    const effect = Option.getOrNull(AsyncResult.value(preview));
                    const paid = (row: (typeof rows)[number]) =>
                      effect === null
                        ? null
                        : paidFor(effect.prices, { currency: row.currency.code, cycle: row.cycle });
                    return h.div.class("stack stack-l").children(
                      fields.sheet(
                        Table(h, words, {
                          rows,
                          key: ({ index }) => `${index}`,
                          empty: { add: null },
                          sums:
                            effect === null
                              ? []
                              : [
                                  {
                                    label: messages.document.total,
                                    value: changeOf(words, effect.monthly),
                                    isTotal: true,
                                  },
                                ],
                          columns: [
                            {
                              name: own.cycle,
                              cell: ({ currency, cycle }) => own.paid(messages.vocabulary.cycle[cycle], currency.code),
                            },
                            { name: own.now, isNumber: true, cell: ({ now }) => format.money(now) },
                            {
                              name: own.next,
                              cell: ({ currency, cycle, index }) =>
                                h.div.class("cell-field").children(
                                  fields.amount(cellOf(index, wanted(index)), currency, {
                                    label: own.paid(messages.vocabulary.cycle[cycle], currency.code),
                                  }),
                                ),
                            },
                            {
                              name: own.share,
                              isNumber: true,
                              cell: ({ index, now }) =>
                                Number.isNaN(wanted(index)) ? null : format.shareChange(now.amount, wanted(index)),
                            },
                            {
                              name: titles.Services,
                              isNumber: true,
                              cell: (row) => format.number(paid(row)?.count ?? 0),
                            },
                            {
                              name: own.difference,
                              isNumber: true,
                              cell: (row) => {
                                const sum = paid(row);
                                return sum === null ? null : changeOf(words, sum.monthly);
                              },
                            },
                          ],
                        }),
                        fields.group(
                          "terms",
                          { label: own.timing },
                          h.div.class("columns").children(
                            rest.day,
                            fields.select(Form.at(change, "reach"), {
                              label: own.of,
                              options: Array.map(PriceReach.literals, (value) => ({ value, label: own.reach[value] })),
                            }),
                          ),
                          ...rest.spares,
                        ),
                        rest.notice,
                        fields.submit(own.plan),
                      ),
                      effect !== null &&
                        intent !== null &&
                        h.div
                          .class("stack stack-l")
                          .children(
                            EffectFigures(h, words, texts, effect, false),
                            Ahead(h, words, texts, effect, intent),
                            Part(h, { title: titles.Services }, ItemTable(h, words, texts, visit, effect.items)),
                            UnmovedTable(h, words, texts, effect, false),
                          ),
                    );
                  },
                });
              },
            });

          const name = translate(product.name);
          return Page(h, {
            props: { title: own.ofProduct(name) },
            view: () =>
              h.section.class("stack stack-l").children(
                Head(h, { title: h.h1(own.ofProduct(name)) }),
                pipe(
                  Array.map(rows, ({ currency, cycle, now }) => ({
                    currency: currency.code,
                    cycle,
                    price: now.amount,
                  })),
                  Array.match({ onEmpty: () => Empty(h, { text: own.nothing }), onNonEmpty: filling }),
                ),
                LastLook(h, {
                  props: { asked },
                  onEmit: { Closed: () => Message.Closed(), Planned: ({ id }) => Message.Planned({ id }) },
                }),
              ),
          });
        },
      );
    },
  })
  .pipe(Component.provide([GetProduct.layer, ...planningLayers]));
