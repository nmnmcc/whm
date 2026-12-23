/** New prices for running services and domains, many at once. What would change is shown before it is done. */
import { Array, Equal, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { currencies } from "#components/Profile";
import { Facts } from "#components/Show";
import { idle, Outcome, Submit } from "#components/Submission";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { Recurring } from "#domain/Cycle";
import {
  PriceChange as Change,
  type PriceChangeChoices,
  PriceChangeOrder,
  PriceChangePreview,
  PricedServiceStatus,
} from "#domain/PriceChanges";
import { noNumber } from "#domain/Problem";
import { OpenDomainStatus } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

const group = "priceChanges";

class GetChoices extends UiHttpApi.QueryService<GetChoices>()("staff/GetPriceChangeChoices", {
  ...queries,
  group,
  endpoint: "choices",
}) {}
class PreviewChange extends UiHttpApi.CommandService<PreviewChange>()("staff/PreviewPriceChange", {
  ...commands,
  group,
  endpoint: "preview",
  // It only asks.
  invalidates: () => [],
}) {}
class MakeChange extends UiHttpApi.CommandService<MakeChange>()("staff/MakePriceChange", {
  ...commands,
  group,
  endpoint: "make",
}) {}

const ChangeForm = Form.make("PriceChangeForm", {
  input: Change,
  command: PreviewChange,
  args: (payload) => ({ payload }),
});
const MakeButton = Action.make("MakePriceChange", PriceChangeOrder, {
  command: MakeChange,
  args: (payload) => ({ payload }),
});

const Values = Schema.toEncoded(Change);
type Values = typeof Values.Type;
type Events = typeof Message.Type;
const read = Schema.decodeOption(Change);

const blank: Readonly<Record<Values["of"]["_tag"], Values["of"]>> = {
  Services: { _tag: "Services", products: [], cycles: [], statuses: [] },
  Domains: { _tag: "Domains", extensions: [], years: [], statuses: [] },
};
const blankPrice: Readonly<Record<Values["price"]["_tag"], Values["price"]>> = {
  RaisedByShare: { _tag: "RaisedByShare", rate: noNumber },
  Raised: { _tag: "Raised", amount: noNumber },
  LoweredByShare: { _tag: "LoweredByShare", rate: noNumber },
  Lowered: { _tag: "Lowered", amount: noNumber },
  Exactly: { _tag: "Exactly", amount: noNumber },
};

const Message = UiSchema.TaggedEnum({
  Previewed: { preview: PriceChangePreview, values: Values },
  Focused: {},
  Made: {},
});

const Answer = Html.ref("Answer", "div");

export const PriceChange = Html.component({
  name: "PriceChange",
  props: Schema.Struct({ route: StaffRoute.subset(["PriceChange"]) }),
  /** What was asked last. It says nothing any more once something else is in the form. */
  model: Schema.NullOr(Schema.Struct({ preview: PriceChangePreview, values: Values })),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { choices: { query: GetChoices, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: {
      // The answer stands below the form, where the next step is.
      Previewed: ($, { preview, values }) =>
        $.set({ preview, values }).run(HtmlCommand.focus(Answer, () => Message.Focused())),
      Focused: ($) => $.model,
      Made: () => null,
    },
    view: (h, asked) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { vocabulary } = messages;
      const { titles } = texts;
      const { priceChange: own } = texts.sales;

      const inputs = (
        fields: Fields.Fields<Events, Values>,
        form: Fields.Parts<Values>,
        { currencies: offered, extensions, products }: PriceChangeChoices,
      ) => {
        const { currency: code, of, price } = form.whole.value;
        const about = fields.cell("of");
        const to = fields.cell("price");
        const what =
          of._tag === "Services"
            ? [
                fields.checks(Form.at({ ...about, value: of }, "products"), {
                  label: own.products,
                  hint: own.all,
                  options: Array.map(products, ({ id, name }) => ({ value: id, label: translate(name) })),
                }),
                fields.checks(Form.at({ ...about, value: of }, "cycles"), {
                  label: own.cycles,
                  hint: own.all,
                  options: Array.map(Recurring.literals, (value) => ({ value, label: vocabulary.cycle[value] })),
                }),
                fields.checks(Form.at({ ...about, value: of }, "statuses"), {
                  label: texts.sales.state,
                  hint: own.all,
                  options: Array.map(PricedServiceStatus.literals, (value) => ({
                    value,
                    label: vocabulary.serviceStatus[value],
                  })),
                }),
              ]
            : [
                fields.checks(Form.at({ ...about, value: of }, "extensions"), {
                  label: own.extensions,
                  hint: own.all,
                  options: Array.map(extensions, (value) => ({ value, label: value })),
                }),
                fields.integers(Form.at({ ...about, value: of }, "years"), { label: own.years, hint: own.all }),
                fields.checks(Form.at({ ...about, value: of }, "statuses"), {
                  label: texts.sales.state,
                  hint: own.all,
                  options: Array.map(OpenDomainStatus.literals, (value) => ({
                    value,
                    label: vocabulary.domainStatus[value],
                  })),
                }),
              ];
        const currency = Array.findFirst(offered, (one) => one.code === code);
        return [
          h.section.class("form").children(
            fields.select(
              { path: `${about.path}._tag`, value: of._tag, set: (tag) => about.set(blank[tag]) },
              {
                label: own.of,
                options: [
                  { value: "Services", label: titles.Services },
                  { value: "Domains", label: titles.Domains },
                ],
              },
            ),
            ...what,
            fields.select(fields.cell("currency"), { label: own.currency, options: currencies(words, offered) }),
            Option.isSome(currency) &&
              fields.optionalAmount(fields.cell("present"), currency.value, {
                label: own.present,
                hint: own.presentHint,
              }),
          ),
          h.section.class("form").children(
            fields.select(
              { path: `${to.path}._tag`, value: price._tag, set: (tag) => to.set(blankPrice[tag]) },
              {
                label: own.price,
                options: Array.map(Struct.keys(blankPrice), (value) => ({ value, label: own.kinds[value] })),
              },
            ),
            "rate" in price && fields.rate(Form.at({ ...to, value: price }, "rate"), { label: own.rate }),
            "amount" in price &&
              Option.isSome(currency) &&
              fields.amount(Form.at({ ...to, value: price }, "amount"), currency.value, { label: own.amount }),
          ),
        ];
      };

      const answer = ({ preview: { count, customers, prices }, values }: NonNullable<typeof asked>) =>
        h.div
          .class("notice stack")
          .attr("tabindex", "-1")
          .ref(Answer)
          .children(
            count === 0
              ? h.p(own.nothing)
              : h.div.class("stack").children(
                  Facts(h, [
                    [values.of._tag === "Services" ? titles.Services : titles.Domains, format.number(count)],
                    [titles.Customers, format.number(customers)],
                  ]),
                  Table(h, words, {
                    rows: prices,
                    key: ({ now }) => `${now.amount}`,
                    empty: { add: null },
                    columns: [
                      { name: own.now, cell: ({ now }) => format.money(now) },
                      { name: own.next, cell: ({ next }) => format.money(next) },
                      { name: own.count, isNumber: true, cell: (price) => format.number(price.count) },
                    ],
                  }),
                  Option.match(read(values), {
                    onNone: () => null,
                    onSome: (change) =>
                      MakeButton(h, {
                        props: {
                          subject: { change, count },
                          label: own.make,
                          doubt: { question: own.question, consequence: own.consequence },
                        },
                        onEmit: { Done: () => Message.Made() },
                      }),
                  }),
                ),
          );

      return Page(h, {
        props: { title: titles.PriceChange },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            h.p(own.intro),
            Loaded(h, words, h.queries.choices, (offered) =>
              ChangeForm(h, {
                props: {
                  subject: null,
                  initial: {
                    of: blank.Services,
                    currency: offered.currencies[0]?.code ?? "",
                    present: null,
                    price: blankPrice.RaisedByShare,
                  },
                },
                onEmit: { Sent: ({ result, values }) => Message.Previewed({ preview: result, values }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return h.div.class("stack-l stack").children(
                    fields.form(
                      ...inputs(fields, form, offered),
                      h.div.class("stack").children(
                        // What came of it stands below, and nothing is saved yet.
                        Outcome(h, words, form.submission._tag === "Done" ? idle : form.submission),
                        Submit(h, own.check, form.submission),
                      ),
                    ),
                    asked === null || !Equal.equals(asked.values, form.whole.value) ? null : answer(asked),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([GetChoices.layer, PreviewChange.layer, MakeChange.layer]));
