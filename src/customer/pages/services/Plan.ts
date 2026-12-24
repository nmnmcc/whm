/** What a service can be changed to: another plan, another term, more of it or other options, and what the difference costs. */
import { Array, Equal, Option, pipe, Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { LinkButton } from "#components/Button";
import { Offered } from "#components/Changes";
import { ChoiceField, choicesOf, Settings, settingsOf } from "#components/Choices";
import { type Effect, Effects } from "#components/Effects";
import type { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { OfferedUse } from "#components/Metering";
import { Page } from "#components/Page";
import { RadioRows } from "#components/RadioRows";
import { Head } from "#components/Record";
import { Outcome, type Submission, Submit } from "#components/Submission";
import { told } from "#components/Toasts";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { PayMethodId, ServiceId } from "#domain/Ids";
import { InvoiceName } from "#domain/Reference";
import { OwnServiceView } from "#domain/Services";
import { type ChangeQuote, type PlanOffer, ServiceChange, type ServiceOption } from "#domain/Upgrades";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { payLink } from "../billing/PayLink.ts";
import { Payment } from "../billing/PayNow.ts";
import { ListPayMethods, methodOf, otherWay, usableIn, WayField } from "../billing/Way.ts";
import { Additions, Entry, Total } from "../store/Quoted.ts";
import { Addons } from "./Addons.ts";
import { visit as going } from "./Address.ts";
import { ChangeNow } from "./ChangeNow.ts";
import { Tabs, titleOf } from "./Frame.ts";
import { rightsOf } from "./Rights.ts";

class ListPlans extends UiHttpApi.QueryService<ListPlans>()("customer/ListPlans", {
  ...queries,
  group: "services",
  endpoint: "plans",
}) {}
class QuoteChange extends UiHttpApi.QueryService<QuoteChange>()("customer/QuoteChange", {
  ...queries,
  group: "services",
  endpoint: "quoteChange",
}) {}

const { choices: _, ...wanted } = ServiceChange.fields;
const Input = Schema.Struct({
  ...wanted,
  settings: Settings,
  /** Nothing if it is paid in another way. */
  method: Schema.NullOr(PayMethodId),
});
type Written = typeof Input.Encoded;

const PlanForm = Form.about("PlanForm", ServiceId, {
  input: Input,
  command: ChangeNow,
  args: ({ method, settings, ...change }, id) => ({ id, change: { ...change, choices: choicesOf(settings) }, method }),
  isFleeting: true,
});

/** What a change costs as it is chosen at the moment. */
const Quoted = Html.component({
  name: "Quoted",
  props: Schema.Struct({
    id: ServiceId,
    /** Nothing as long as there is no change, or none that is possible. */
    change: Schema.NullOr(ServiceChange),
  }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    quote: {
      query: QuoteChange,
      args: ({ props: { change, id } }) => (change === null ? undefined : { params: { id }, payload: change }),
      debounce: "300 millis",
    },
  },
}).make({ init: () => null, update: ($) => $.model, parts: ({ queries: { quote } }) => quote });

/** More values than this are a list to look through, in which there is no room for what each costs. */
const fewValues = 8;

const OptionFields = <M, Whole extends object>(
  words: Wording,
  { store }: CustomerTexts,
  fields: Fields.Fields<M, Whole>,
  settings: Form.Cell<Settings, Whole>,
  { cycle }: PlanOffer,
  option: ServiceOption,
) =>
  option.kind === "select" && option.values.length <= fewValues
    ? fields.radios(Form.at(Form.at(settings, option.id), "value"), {
        label: words.translate(option.name),
        options: Array.map(option.values, ({ id, name, price }) => ({
          value: id,
          label: words.translate(name),
          end: store.price[cycle](words.format.money(price)),
        })),
      })
    : ChoiceField(words, fields, settings, option);

/** The money that a change moves, and what the service costs afterwards. */
const Difference = <M, Way extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: CustomerTexts,
  {
    quoted,
    submission,
    way,
  }: {
    readonly quoted: AsyncResult.AsyncResult<ChangeQuote, Failure>;
    readonly submission: Submission;
    /** Where it is chosen by what it is paid. */
    readonly way: Way;
  },
) => {
  const { format, messages } = words;
  const { plan: own } = texts.services;
  return Offered(h, words, quoted, (quote) => {
    const { charge, credit, cycle, due, period, recurring } = quote;
    const { currency } = due;
    const taken = { ...due, amount: Amount.negate(due.amount) };
    const isPaid = due.amount > 0;
    const effects: ReadonlyArray<Effect> = [
      ...(isPaid
        ? [{ icon: "invoice" as const, name: own.invoice, end: format.money(due) }]
        : due.amount < 0
          ? [{ icon: "refund" as const, name: own.credit, end: format.money(taken) }]
          : []),
      ...(recurring.amount > 0
        ? [
            {
              icon: "renew" as const,
              name: period === null ? own.price : own.from(format.day(period.end), messages.vocabulary.cycle[cycle]),
              end: format.money(recurring),
            },
          ]
        : []),
    ];
    return h.div
      .class("stack")
      .children(
        h.section
          .class("card stack")
          .children(
            h.h2(own.difference),
            h.ul
              .class("brief")
              .children(
                Entry(
                  h,
                  "charge",
                  period === null ? messages.common.change.plan : own.newPlan(format.period(period)),
                  format.money(charge),
                ),
                credit.amount > 0 &&
                  Entry(h, "credit", own.unused, format.money({ ...credit, amount: Amount.negate(credit.amount) })),
              ),
            isPaid && Additions(h, words, { ...quote, subtotal: quote.subtotal.amount, total: due.amount, currency }),
            Total(h, words, { ...quote, subtotal: quote.subtotal.amount, total: due.amount, currency }, quoted),
            isPaid && way,
          ),
        Effects(h, words, effects),
        Array.isReadonlyArrayNonEmpty(quote.usage) && OfferedUse(h, words, currency, quote.usage),
        Outcome(h, words, submission),
        Submit(h, isPaid ? texts.billing.invoice.payAmount(format.money(due)) : own.apply, submission),
      );
  });
};

const Message = UiSchema.TaggedEnum({
  Changed: { invoice: Schema.NullOr(InvoiceName), payment: Payment },
});

const { Invoice } = Router.navigable(CustomerRoute);

export const Plan = Html.component({
  name: "Plan",
  props: Schema.Struct({ service: OwnServiceView }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    plans: { query: ListPlans, args: ({ props: { service } }) => ({ params: { id: service.id } }) },
    methods: {
      query: ListPayMethods,
      args: ({ props: { service }, reads: { visit } }) => (rightsOf(visit, service).may("billing") ? {} : undefined),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Changed: ($, { invoice, payment }) => {
        const { service } = $.props;
        const { texts, visit } = $.reads;
        if (payment === "paid" || invoice === null) {
          return $.run(going(service).pipe(Command.asNoop)).send(ToastProvider, told(texts.services.plan.changed));
        }
        // Whoever may change a service but not pay sees no invoice.
        return $.run(
          (rightsOf(visit, service).may("billing")
            ? Invoice.push({ params: { id: invoice.id }, search: payment === "none" ? {} : { payment } })
            : going(service)
          ).pipe(Command.asNoop),
        );
      },
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { change: common } = messages.common;
      const { parts, plan: own, title } = texts.services;
      const { service } = h.props;
      const { addons, cycle, id, outlook, owed, parentId, productId, quantity } = service;
      const rights = rightsOf(visit, service);
      const usable = usableIn(h.queries.methods);
      const money = (offer: PlanOffer) => texts.store.price[offer.cycle](format.money(offer.recurring));

      const changing = (offers: Array.NonEmptyReadonlyArray<PlanOffer>) => {
        const offerOf = ({ cycle: term, productId: plan }: Pick<Written, "cycle" | "productId">) => {
          const same = Array.filter(offers, ({ product }) => product.id === plan);
          return pipe(
            Array.findFirst(same, (offer) => offer.cycle === term),
            Option.orElse(() => Array.head(same)),
            Option.getOrElse(() => offers[0]),
          );
        };
        const now = offerOf({ cycle, productId: productId ?? offers[0].product.id });
        const initial: Written = {
          productId: now.product.id,
          cycle: now.cycle,
          quantity,
          settings: settingsOf(now.options, now.choices),
          method: methodOf(usable, null, outlook?.method?.id ?? null)?.id ?? null,
        };
        /** Another plan, with as much of what was chosen as it has too. */
        const taking = (written: Written, { choices, cycle: term, options, product }: PlanOffer): Written => ({
          ...written,
          productId: product.id,
          cycle: term,
          settings: Record.map(settingsOf(options, choices), (setting, option) => written.settings[option] ?? setting),
        });

        return PlanForm(h, {
          props: { success: null, subject: id, initial },
          onEmit: { Sent: ({ result }) => Message.Changed(result) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value: written } = form.whole;
            const offer = offerOf(written);
            const terms = Array.filter(offers, ({ product }) => product.id === offer.product.id);
            const plans = Array.map(
              Array.dedupeWith(offers, (one, other) => one.product.id === other.product.id),
              ({ product }) => {
                const inTerm = offerOf({ cycle: written.cycle, productId: product.id });
                return { value: product.id, label: words.translate(product.name), offer: inTerm };
              },
            );
            const settings = fields.cell("settings");
            const method = fields.cell("method");
            const isSame = Equal.equals({ ...written, method: null }, { ...initial, method: null });
            const change = pipe(
              Schema.decodeOption(Input)(written),
              Option.filter(() => !isSame),
              Option.map(({ settings: chosen, ...wish }) => ({
                productId: wish.productId,
                cycle: wish.cycle,
                quantity: wish.quantity,
                choices: choicesOf(chosen),
              })),
              Option.getOrNull,
            );
            return fields.beside(
              h.div.class("form").children(
                Array.isReadonlyArrayNonEmpty(plans) &&
                  plans.length > 1 &&
                  h.section.class("stack").children(
                    h.h2(common.plan),
                    fields.drawn(fields.cell("productId"), (within, tell) =>
                      RadioRows(within, words, {
                        label: common.plan,
                        name: h.id("plan"),
                        rows: plans,
                        value: offer.product.id,
                        onPick: (plan) =>
                          tell(set(taking(written, offerOf({ cycle: written.cycle, productId: plan })))),
                        columns: [{ name: texts.services.list.price, cell: (row) => money(row.offer), isNumber: true }],
                      }),
                    ),
                  ),
                offer.quantities === "scaling" &&
                  fields.integer(fields.cell("quantity"), { label: messages.document.quantity }),
                ...Array.map(offer.options, (option) =>
                  h.div.key(option.id).children(OptionFields(words, texts, fields, settings, offer, option)),
                ),
                terms.length > 1 &&
                  fields.radios(
                    { ...fields.cell("cycle"), value: offer.cycle },
                    {
                      label: texts.store.billed,
                      options: Array.map(terms, (each) => ({
                        value: each.cycle,
                        label: messages.vocabulary.cycle[each.cycle],
                        end: money(each),
                      })),
                    },
                  ),
              ),
              isSame
                ? h.section
                    .class("card stack")
                    .children(h.h2(own.difference), h.p.class("faint").children(own.unchanged))
                : Quoted(h, {
                    props: { id, change },
                    view: (quoted) =>
                      h.div.attr("aria-live", "polite").children(
                        Difference(h, words, texts, {
                          quoted,
                          submission: form.submission,
                          way:
                            Array.isReadonlyArrayNonEmpty(usable) &&
                            fields.drawn(method, (within, tell) =>
                              WayField(within, words, texts, {
                                usable,
                                method: methodOf(usable, written.method ?? otherWay, null),
                                onPick: (picked) => tell(method.set(picked === otherWay ? null : picked)),
                              }),
                            ),
                        }),
                      ),
                  }),
            );
          },
        });
      };

      return Page(h, {
        props: { title: parts.plan, headTitle: title(parts.plan, titleOf(words, service)), isPrivate: true },
        view: (page) =>
          h.article.class("stack stack-l").children(
            Head(h, { title: page.title(h.h1) }),
            service.isWebsite && Tabs(h, words, texts, rights, service, "plan"),
            Offered(
              h,
              words,
              // Whoever pays by hand does not wait for the methods that others keep.
              h.queries.plans,
              (offers) => {
                const isFixed =
                  offers.length === 1 &&
                  Array.every(
                    offers,
                    ({ options, quantities }) => Array.isReadonlyArrayEmpty(options) && quantities !== "scaling",
                  );
                return Array.isReadonlyArrayNonEmpty(offers) && !isFixed
                  ? changing(offers)
                  : h.p.class("faint").children(common.none);
              },
            ),
            owed !== null &&
              AsyncResult.isFailure(h.queries.plans) &&
              rights.may("billing") &&
              h.div.children(
                LinkButton(h, {
                  label: texts.billing.invoice.payAmount(format.money(owed.balance)),
                  href: payLink(owed.id),
                  look: "main",
                }),
              ),
            parentId === null && Addons(h, { props: { id, addons, canAdd: rights.adds } }),
          ),
      });
    },
  })
  .pipe(Component.provide([ListPlans.layer, QuoteChange.layer, ListPayMethods.layer, ChangeNow.layer]));
