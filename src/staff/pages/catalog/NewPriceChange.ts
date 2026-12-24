/** New prices for what customers have already, many at once. What that would do stands beside the form. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { currencies } from "#components/Profile";
import { Head, Part } from "#components/Record";
import { type Wording, Words } from "#components/Words";
import { Recurring } from "#domain/Cycle";
import { PriceChangeId } from "#domain/Ids";
import {
  earliestOf,
  PriceChange,
  type PriceChangeChoices,
  PriceChangePreview,
  PricedServiceStatus,
} from "#domain/PriceChanges";
import { noNumber } from "#domain/Problem";
import { OpenDomainStatus } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import {
  Ahead,
  CheckChange,
  EffectFigures,
  GetPriceChangeChoices,
  Intent,
  IntentFields,
  intentOf,
  LastLook,
  planningLayers,
  Reckoned,
  StepTable,
  termsOf,
  UnmovedTable,
} from "./Repricing.ts";

/** The form is about what customers have. What the store asks for a product is changed at the product. */
const Input = Schema.Struct({ ...Intent.fields, change: PriceChange.cases.Held });
const Values = Schema.toEncoded(Input);
type Values = typeof Values.Type;
type Change = Values["change"];

const ChangeForm = Form.make("PriceChangeForm", {
  input: Input,
  command: CheckChange,
  args: (intent) => ({ payload: intent }),
});

const blank: Readonly<Record<Change["of"]["_tag"], Change["of"]>> = {
  Services: { _tag: "Services", products: [], cycles: [], statuses: [] },
  Domains: { _tag: "Domains", extensions: [], years: [], statuses: [] },
};
const blankPrice: Readonly<Record<Change["price"]["_tag"], Change["price"]>> = {
  RaisedByShare: { _tag: "RaisedByShare", rate: noNumber },
  Raised: { _tag: "Raised", amount: noNumber },
  LoweredByShare: { _tag: "LoweredByShare", rate: noNumber },
  Lowered: { _tag: "Lowered", amount: noNumber },
  Exactly: { _tag: "Exactly", amount: noNumber },
};

/** What the change is for. */
const ScopeFields = <M>(
  fields: Fields.Fields<M, Values>,
  change: Form.Cell<Change, Values>,
  { format, messages: { vocabulary }, translate }: Wording,
  { sales, titles }: StaffTexts,
  { extensions, products }: PriceChangeChoices,
) => {
  const { priceChange: own } = sales;
  const about = Form.at(change, "of");
  const of = about.value;
  const state = { label: sales.state, hint: own.all };
  const kind = fields.select(
    { path: `${about.path}._tag`, value: of._tag, set: (tag) => about.set(blank[tag]) },
    {
      label: own.of,
      options: [
        { value: "Services", label: titles.Services },
        { value: "Domains", label: titles.Domains },
      ],
    },
  );
  return of._tag === "Services"
    ? [
        kind,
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
          ...state,
          options: Array.map(PricedServiceStatus.literals, (value) => ({
            value,
            label: vocabulary.serviceStatus[value],
          })),
        }),
      ]
    : [
        kind,
        fields.checks(Form.at({ ...about, value: of }, "extensions"), {
          label: own.extensions,
          hint: own.all,
          options: Array.map(extensions, (value) => ({ value, label: format.host(value) })),
        }),
        fields.integers(Form.at({ ...about, value: of }, "years"), { label: own.years, hint: own.all }),
        fields.checks(Form.at({ ...about, value: of }, "statuses"), {
          ...state,
          options: Array.map(OpenDomainStatus.literals, (value) => ({ value, label: vocabulary.domainStatus[value] })),
        }),
      ];
};

/** What becomes of each price. */
const PriceFields = <M>(
  h: Html.H<M>,
  fields: Fields.Fields<M, Values>,
  change: Form.Cell<Change, Values>,
  words: Wording,
  { sales }: StaffTexts,
  offered: PriceChangeChoices["currencies"],
) => {
  const { priceChange: own } = sales;
  const to = Form.at(change, "price");
  const price = to.value;
  const currency = Option.getOrNull(Array.findFirst(offered, ({ code }) => code === change.value.currency));
  return [
    h.div
      .class("columns")
      .children(
        fields.select(Form.at(change, "currency"), { label: own.currency, options: currencies(words, offered) }),
        currency !== null &&
          fields.optionalAmount(Form.at(change, "present"), currency, { label: own.present, hint: own.presentHint }),
      ),
    h.div.class("columns").children(
      fields.select(
        { path: `${to.path}._tag`, value: price._tag, set: (tag) => to.set(blankPrice[tag]) },
        {
          label: own.price,
          options: Array.map(Struct.keys(blankPrice), (value) => ({ value, label: own.kinds[value] })),
        },
      ),
      "rate" in price && fields.rate(Form.at({ ...to, value: price }, "rate"), { label: own.rate }),
      "amount" in price &&
        currency !== null &&
        fields.amount(Form.at({ ...to, value: price }, "amount"), currency, { label: own.amount }),
    ),
  ];
};

const Message = UiSchema.TaggedEnum({
  Checked: { preview: PriceChangePreview, values: Values },
  Closed: {},
  Planned: { id: PriceChangeId },
});

const { PriceChange: address } = Router.navigable(StaffRoute);

const read = Schema.decodeOption(Input);

export const NewPriceChange = Html.component({
  name: "NewPriceChange",
  props: Schema.Struct({ route: StaffRoute.subset(["NewPriceChange"]) }),
  /** What the server said of what was sent, while somebody looks at it a last time. */
  model: Schema.NullOr(Schema.Struct({ intent: Intent, preview: PriceChangePreview })),
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { choices: { query: GetPriceChangeChoices, args: () => ({}) } },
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
      const { texts, words } = h.reads;
      const { priceChange: own } = texts.sales;
      const { today } = words;
      const { titles } = texts;

      const filling = (choices: PriceChangeChoices) => {
        const { currencies: offered, noticeDays } = choices;
        const notice = { on: today, reason: {} };
        const initial: Values = {
          change: {
            _tag: "Held",
            of: blank.Services,
            currency: offered[0]?.code ?? "",
            present: null,
            price: blankPrice.RaisedByShare,
          },
          day: earliestOf({ today, days: noticeDays }, notice),
          sparesUnlisted: false,
          sparesPromoted: true,
          notice,
        };
        return ChangeForm(h, {
          props: { subject: null, initial, success: null },
          onEmit: { Sent: ({ result, values }) => Message.Checked({ preview: result, values }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { value: whole } = form.whole;
            const change = fields.cell("change");
            const isOfDomains = whole.change.of._tag === "Domains";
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
            return h.div.class("form-effect").children(
              fields.sheet(
                fields.group("scope", { label: own.scope }, ...ScopeFields(fields, change, words, texts, choices)),
                fields.group(
                  "price",
                  { label: own.change },
                  ...PriceFields(h, fields, change, words, texts, offered),
                  rest.day,
                  ...rest.spares,
                ),
                rest.notice,
                fields.submit(own.plan),
              ),
              Reckoned(h, {
                props: { terms: termsOf(intent) },
                view: (preview) =>
                  h.div.class("stack stack-l").children(
                    Option.match(AsyncResult.value(preview), {
                      onNone: () => h.p.class("faint").children(texts.sales.sell.incomplete),
                      onSome: (effect) => [
                        EffectFigures(h, words, texts, effect, isOfDomains),
                        Part(h, { title: own.affected }, StepTable(h, words, texts, effect, isOfDomains)),
                        UnmovedTable(h, words, texts, effect, isOfDomains),
                        intent !== null && Ahead(h, words, texts, effect, intent),
                      ],
                    }),
                  ),
              }),
            );
          },
        });
      };

      return Page(h, {
        props: { title: titles.NewPriceChange },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            Loaded(h, words, h.queries.choices, filling),
            LastLook(h, {
              props: { asked },
              onEmit: { Closed: () => Message.Closed(), Planned: ({ id }) => Message.Planned({ id }) },
            }),
          ),
      });
    },
  })
  .pipe(Component.provide([...planningLayers]));
