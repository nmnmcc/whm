/** Another plan, another term or other options for a running service: when it gets them, and what the difference comes to. */
import { Array, Equal, Option, pipe, Record, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Offered } from "#components/Changes";
import { ChoiceField, choicesOf, Settings, settingsOf } from "#components/Choices";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { RadioRows } from "#components/RadioRows";
import { Part } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import type { CalendarDate } from "#domain/CalendarDate";
import { ServiceId } from "#domain/Ids";
import { QuotedChange } from "#domain/Quotes";
import { InvoiceName } from "#domain/Reference";
import { StaffServiceView } from "#domain/Services";
import { type ChangeQuote, type StaffPlans, StaffServiceChange } from "#domain/Upgrades";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Calculation } from "./Calculation.ts";

class ListPlans extends UiHttpApi.QueryService<ListPlans>()("staff/ListPlans", {
  ...queries,
  group: "staffServices",
  endpoint: "plans",
}) {}
class QuoteChange extends UiHttpApi.QueryService<QuoteChange>()("staff/QuoteChange", {
  ...queries,
  group: "staffServices",
  endpoint: "quoteChange",
}) {}
class ChangeService extends UiHttpApi.CommandService<ChangeService>()("staff/ChangeService", {
  ...commands,
  group: "staffServices",
  endpoint: "change",
}) {}

class OfferChange extends UiHttpApi.CommandService<OfferChange>()("staff/OfferChange", {
  ...commands,
  group: "staffQuotes",
  endpoint: "offerChange",
}) {}

/** Writes a quote for the change, which the customer accepts before it is billed. */
const QuoteButton = Action.make("QuoteChangeButton", QuotedChange, {
  command: OfferChange,
  needs: "billing.change",
  args: (payload) => ({ payload }),
  backTo: (_, id) => StaffRoute.Quote.href({ params: { id } }),
}).pipe(Component.provide(OfferChange.layer));

const { choices: _, ...wanted } = StaffServiceChange.fields;
const Input = Schema.Struct({ ...wanted, settings: Settings });
type Written = typeof Input.Encoded;

const asked = ({ settings, ...change }: typeof Input.Type): StaffServiceChange => ({
  ...change,
  choices: choicesOf(settings),
});

const PlanForm = Form.about("PlanForm", ServiceId, {
  input: Input,
  command: ChangeService,
  args: (input, id) => ({ params: { id }, payload: asked(input) }),
  isFleeting: true,
});

/** What a change costs as it is chosen at the moment, and what it would cost if it were paid for at once. */
const Quoted = Html.component({
  name: "Quoted",
  props: Schema.Struct({
    id: ServiceId,
    /** Nothing as long as there is no change, or none that is possible. */
    change: Schema.NullOr(StaffServiceChange),
    isPayable: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    quote: {
      query: QuoteChange,
      args: ({ props: { change, id } }) => (change === null ? undefined : { params: { id }, payload: change }),
      debounce: "300 millis",
    },
    paid: {
      query: QuoteChange,
      args: ({ props: { change, id, isPayable } }) =>
        change === null || !isPayable ? undefined : { params: { id }, payload: { ...change, starts: "paid" as const } },
      debounce: "300 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { paid, quote } }) => ({ paid, quote }) });

type Offer = StaffPlans["plans"][number];

/** What the change comes to. What is not paid for has only a day and a price from then on. */
const Difference = <M>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  {
    plan,
    quote,
    startsOn,
  }: {
    /** What the service has now. */
    readonly plan: string;
    /** The day of the renewal with which it comes, or today if it holds at once. Nothing if it is paid for. */
    readonly startsOn: CalendarDate | null;
    readonly quote: ChangeQuote;
  },
) => {
  const { format, messages } = words;
  const { charge, credit } = quote.shares;
  return startsOn === null
    ? Calculation(
        h,
        words,
        texts,
        [
          ...Array.map(charge, (share) => ({ name: words.translate(quote.product.name), share })),
          ...Array.map(credit, (share) => ({ name: plan, share, isBack: true })),
        ],
        quote,
      )
    : Facts(h, [
        [messages.common.change.after, format.money(quote.recurring)],
        [messages.common.change.cycle, messages.vocabulary.cycle[quote.cycle]],
        [texts.sales.change.starts, Day(h, words, startsOn)],
      ]);
};

const Events = UiSchema.TaggedEnum({ Done: { invoice: Schema.NullOr(InvoiceName) } });

export const ChangingPlan = Html.component({
  name: "ChangingPlan",
  props: Schema.Struct({ service: StaffServiceView }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: { plans: { query: ListPlans, args: ({ props: { service } }) => ({ params: { id: service.id } }) } },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { common, document, vocabulary } = messages;
      const { change: own } = texts.sales;
      const { service } = h.props;
      const { cycle, id, product: present, productId, quantity } = service;

      const changing = (offers: Array.NonEmptyReadonlyArray<Offer>, { renewal, traits }: StaffPlans) => {
        /** A plan in the term, or in another one if it is not sold in that. */
        const offerOf = (chosen: Pick<Written, "cycle" | "productId">) => {
          const same = Array.filter(offers, ({ product }) => product.id === chosen.productId);
          return pipe(
            Array.findFirst(same, (offer) => offer.cycle === chosen.cycle),
            Option.orElse(() => Array.head(same)),
            Option.getOrElse(() => offers[0]),
          );
        };
        const isOwn = (offer: Offer) => offer.product.id === productId && offer.cycle === cycle;
        const now = offerOf({ cycle, productId: productId ?? offers[0].product.id });
        const initial: Written = {
          productId: now.product.id,
          cycle: now.cycle,
          quantity,
          settings: settingsOf(now.options, now.choices),
          starts: "paid",
        };
        /** Another plan, with as much of what was chosen as it has too. */
        const taking = (written: Written, { choices, cycle: term, options, product }: Offer): Written => ({
          ...written,
          productId: product.id,
          cycle: term,
          settings: Record.map(settingsOf(options, choices), (setting, option) => written.settings[option] ?? setting),
        });

        return PlanForm(h, {
          props: { subject: id, initial, success: null },
          onEmit: { Sent: ({ result }) => Events.Done({ invoice: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value: written } = form.whole;
            const offer = offerOf(written);
            const terms = Array.filter(offers, ({ product }) => product.id === offer.product.id);
            const plans = Array.map(
              Array.dedupeWith(offers, (one, other) => one.product.id === other.product.id),
              ({ product }) => ({
                value: product.id,
                label: words.translate(product.name),
                offer: offerOf({ cycle: written.cycle, productId: product.id }),
              }),
            );
            const isPayable = isOwn(offer) || offer.due !== null;
            const starts = fields.cell("starts");
            const start = starts.value === "paid" && !isPayable ? "renewal" : starts.value;
            const change = pipe(
              Schema.decodeOption(Input)({ ...written, starts: start }),
              Option.filter(() => !Equal.equals({ ...written, starts: initial.starts }, initial)),
              Option.map(asked),
              Option.getOrNull,
            );
            const settings = fields.cell("settings");
            const nothing = { amount: Amount.zero, currency: offer.recurring.currency };
            const options = [
              ...(terms.length > 1
                ? [
                    fields.select(
                      {
                        path: "cycle",
                        value: offer.cycle,
                        set: (term) => set(taking(written, offerOf({ cycle: term, productId: offer.product.id }))),
                      },
                      {
                        label: common.change.cycle,
                        options: Array.map(terms, (each) => ({
                          value: each.cycle,
                          label: vocabulary.cycle[each.cycle],
                        })),
                      },
                    ),
                  ]
                : []),
              ...(offer.quantities === "scaling"
                ? [fields.integer(fields.cell("quantity"), { label: document.quantity })]
                : []),
              ...Array.map(offer.options, (option) =>
                h.div.key(option.id).children(ChoiceField(words, fields, settings, option)),
              ),
            ];

            return Quoted(h, {
              props: { id, change, isPayable },
              view: ({ paid, quote }) => {
                const due = Option.getOrNull(Option.map(AsyncResult.value(paid), (paying) => paying.due));
                const isBilled = start === "paid" && due !== null && due.amount > 0;
                const costs = (amount: typeof nothing | null) =>
                  change === null || amount === null ? {} : { end: format.money(amount) };
                return fields.sections(
                  Array.isReadonlyArrayNonEmpty(plans) &&
                    plans.length > 1 &&
                    Part(
                      h,
                      { title: common.change.plan },
                      fields.drawn(fields.cell("productId"), (within, tell) =>
                        RadioRows(within, words, {
                          label: common.change.plan,
                          name: h.id("plan"),
                          rows: plans,
                          value: offer.product.id,
                          onPick: (plan) =>
                            tell(set(taking(written, offerOf({ cycle: written.cycle, productId: plan })))),
                          columns: [
                            ...Array.map(traits, ({ id: trait, name }) => ({
                              name: words.translate(name),
                              cell: ({ offer: { traits: had } }: (typeof plans)[number]) =>
                                Option.match(Record.get(had, trait), {
                                  onNone: () => "–",
                                  onSome: (value) => words.translate(value) || common.yes,
                                }),
                            })),
                            {
                              name: own.difference,
                              cell: ({ offer: { due: costing } }) => (costing === null ? "–" : format.money(costing)),
                              isNumber: true,
                            },
                            {
                              name: texts.sales.price,
                              cell: ({ offer: one }) =>
                                one.cycle === offer.cycle
                                  ? format.money(one.recurring)
                                  : `${format.money(one.recurring)}, ${vocabulary.cycle[one.cycle]}`,
                              isNumber: true,
                            },
                          ],
                        }),
                      ),
                    ),
                  h.div.class("parts").children(
                    h.div.class("stack stack-l").children(
                      Array.isReadonlyArrayNonEmpty(options) &&
                        Part(
                          h,
                          { title: common.change.options },
                          h.div.class("columns columns-s").children(...options),
                        ),
                      h.div.class("card").children(
                        fields.radios(
                          { ...starts, value: start },
                          {
                            label: own.starts,
                            ends: own.difference,
                            options: [
                              ...(isPayable ? [{ value: "paid" as const, label: own.paid, ...costs(due) }] : []),
                              ...(renewal === null
                                ? []
                                : [
                                    {
                                      value: "renewal" as const,
                                      label: own.renewal(format.day(renewal)),
                                      ...costs(nothing),
                                    },
                                  ]),
                              { value: "now" as const, label: own.now, ...costs(nothing) },
                            ],
                          },
                        ),
                      ),
                    ),
                    h.div.class("stack stack-l").children(
                      Part(
                        h,
                        { title: own.difference },
                        change === null
                          ? h.p.class("faint").children(messages.rule.upgrade_changes_nothing)
                          : h.div.attr("aria-live", "polite").children(
                              Offered(h, words, quote, (priced) =>
                                Difference(h, words, texts, {
                                  plan: words.translate(present),
                                  quote: priced,
                                  startsOn: start === "paid" ? null : start === "now" ? words.today : renewal,
                                }),
                              ),
                            ),
                      ),
                      change !== null &&
                        h.div.class("row").children(
                          fields.submit(
                            start === "renewal"
                              ? own.changeLater
                              : isBilled
                                ? own.bill(format.money(due))
                                : own.changeNow,
                          ),
                          isBilled &&
                            QuoteButton(h, {
                              props: {
                                subject: { serviceId: id, ...Struct.omit(change, ["starts"]) },
                                label: own.quote,
                              },
                            }),
                        ),
                    ),
                  ),
                );
              },
            });
          },
        });
      };

      return Offered(h, words, h.queries.plans, (found) =>
        Array.isReadonlyArrayNonEmpty(found.plans)
          ? changing(found.plans, found)
          : h.p.class("faint").children(common.change.none),
      );
    },
  })
  .pipe(Component.provide([ListPlans.layer, QuoteChange.layer, ChangeService.layer]));
