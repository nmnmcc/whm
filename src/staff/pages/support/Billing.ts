/** Bills the customer of a ticket for work, at once or as soon as they have accepted it. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Field } from "#components/Control";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { type Wording, Words } from "#components/Words";
import * as CalendarDate from "#domain/CalendarDate";
import { amountOf, TicketBill, validity } from "#domain/Fees";
import { TicketId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";
import * as Tax from "#domain/Tax";
import { Email } from "#domain/Text";
import * as Translated from "#domain/Translated";
import type { Invoicing } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { commands, queries } from "../../Client.ts";
import { ListProductOffers, ProductField } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetPayer extends UiHttpApi.QueryService<GetPayer>()("staff/GetPayer", {
  ...queries,
  group: "staffTickets",
  endpoint: "payer",
}) {}
class BillTicket extends UiHttpApi.CommandService<BillTicket>()("staff/BillTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "bill",
}) {}

const BillForm = Form.about("BillForm", TicketId, {
  input: TicketBill,
  command: BillTicket,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

type Written = typeof TicketBill.Encoded;

const blankOffer = { details: "", dueOn: null };
const blank: Written = {
  description: "",
  terms: { _tag: "Fixed", unitPrice: noNumber, quantity: 1, invoicing: "next" },
  taxable: true,
  offer: blankOffer,
};

/** Nothing is known of a day on which nothing is invoiced. */
const noDay = "–";

/** What the customer pays for something that is taxed. */
const taxText = ({ format }: Wording, own: StaffTexts["support"]["fee"], policy: Tax.Policy) => {
  const rates = Array.filter([policy.tax1.rate, policy.tax2.rate], (rate) => rate > 0);
  if (Array.isReadonlyArrayEmpty(rates)) return own.taxFree;
  const all = format.list(Array.map(rates, format.rate));
  return policy.inclusive ? own.taxIncluded(all) : own.taxAdded(all);
};

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Billed: {} });

export const Billing = Html.component({
  name: "Billing",
  props: Schema.Struct({
    ticketId: TicketId,
    /** Where an offer goes. */
    email: Email,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { payer: { query: GetPayer, args: ({ props }) => ({ params: { id: props.ticketId } }) } },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Billed()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages, today } = words;
      const { billables } = texts.billing;
      const { fee: own } = texts.support;
      const { email, ticketId } = h.props;
      return Loaded(h, words, h.queries.payer, ({ currency, language, nextInvoiceOn, taxes }) =>
        BillForm(h, {
          props: { subject: ticketId, initial: blank },
          onEmit: { Sent: () => Message.Sent() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { set, value: whole } = form.whole;
            const cell = fields.cell("terms");
            const offer = fields.cell("offer");
            const { value: terms } = cell;
            const isByHours = terms._tag === "Hours";
            const [price, quantity] = isByHours ? [terms.rate, terms.hours] : [terms.unitPrice, terms.quantity];

            // Hours are agreed on, and invoiced as they are worked.
            const way: Form.Cell<Invoicing | "hours", Written> = {
              path: "way",
              value: isByHours ? "hours" : terms.invoicing,
              set: (next) =>
                cell.set(
                  next === "hours"
                    ? { _tag: "Hours", hours: quantity, rate: price }
                    : { _tag: "Fixed", unitPrice: price, quantity, invoicing: next },
                ),
            };
            const days: Readonly<Record<Invoicing, string>> = {
              next: nextInvoiceOn === null ? noDay : format.day(nextInvoiceOn),
              now: format.day(today),
              held: noDay,
            };
            const total = Option.map(
              Schema.decodeOption(TicketBill.fields.terms)(terms),
              (read) => Tax.compute(taxes, [{ amount: amountOf(read), taxable: whole.taxable }]).total,
            );
            const totalId = h.id("total");

            return fields.form(
              h.div.class("stack").children(
                ProductField(
                  h,
                  { texts, words },
                  form,
                  currency,
                  ({ description, name, price: unitPrice, taxable }) => ({
                    description: Translated.resolve(name, [language]),
                    terms: { ...blank.terms, unitPrice },
                    taxable,
                    offer:
                      whole.offer === null
                        ? null
                        : { ...whole.offer, details: Translated.resolve(description, [language]) },
                  }),
                  {
                    isTaken: ({ name, price: unitPrice }) =>
                      unitPrice === price && Translated.resolve(name, [language]) === whole.description,
                    without: { ...blank, offer: whole.offer === null ? null : { ...whole.offer, details: "" } },
                  },
                ),
                fields.text(fields.cell("description"), { label: messages.document.description }),
              ),
              h.div.class("form-pairs").children(
                h.div.class("stack").children(
                  isByHours
                    ? fields.amount(Form.at({ ...cell, value: terms }, "rate"), currency, { label: billables.rate })
                    : fields.amount(Form.at({ ...cell, value: terms }, "unitPrice"), currency, {
                        label: messages.document.unitPrice,
                      }),
                  isByHours
                    ? fields.decimal(Form.at({ ...cell, value: terms }, "hours"), { label: billables.hours })
                    : fields.integer(Form.at({ ...cell, value: terms }, "quantity"), {
                        label: messages.document.quantity,
                      }),
                  fields.select<"taxed" | "untaxed">(
                    {
                      path: "tax",
                      value: whole.taxable ? "taxed" : "untaxed",
                      set: (tax) => set({ ...whole, taxable: tax === "taxed" }),
                    },
                    {
                      label: own.tax,
                      options: [
                        { value: "taxed", label: taxText(words, own, taxes) },
                        { value: "untaxed", label: own.untaxed },
                      ],
                    },
                  ),
                  Field(
                    h,
                    words,
                    { id: totalId, label: messages.document.total, isRequired: true },
                    h.div.class("box").children(
                      h.output.id(totalId).children(
                        Option.match(total, {
                          onNone: () => noDay,
                          onSome: (amount) => format.amount({ amount, currency }),
                        }),
                      ),
                      h.span.class("box-unit").children(currency.code),
                    ),
                  ),
                ),
              ),
              fields.radios(way, {
                label: billables.invoicing,
                options: [
                  ...Array.map(["next", "now", "held"] as const, (value) => ({
                    value,
                    label: messages.vocabulary.invoicing[value],
                    end: days[value],
                  })),
                  ...(visit.site.projects ? [{ value: "hours" as const, label: own.byHours, end: noDay }] : []),
                ],
              }),
              fields.checkbox(
                { path: "asks", value: offer.value !== null, set: (asks) => offer.set(asks ? blankOffer : null) },
                { label: own.asks, hint: own.until(format.day(CalendarDate.addDays(today, validity))) },
              ),
              offer.value !== null &&
                h.div
                  .class("stack")
                  .children(
                    fields.area(Form.at({ ...offer, value: offer.value }, "details"), { label: own.details, rows: 3 }),
                    fields.optionalDay(Form.at({ ...offer, value: offer.value }, "dueOn"), { label: own.dueOn }),
                  ),
              Option.match(total, {
                onNone: () => null,
                onSome: (amount) => {
                  const sum = format.money({ amount, currency });
                  const becomes = isByHours
                    ? ({ icon: "board", name: texts.titles.Project, end: own.upTo(sum) } as const)
                    : terms.invoicing === "now"
                      ? ({ icon: "invoice", name: texts.titles.Invoice, end: sum } as const)
                      : ({ icon: "file", name: texts.titles.Billable, end: sum } as const);
                  return Effects(h, words, [
                    ...(offer.value === null ? [] : [{ icon: "mail" as const, name: own.proposal(sum), end: email }]),
                    becomes,
                  ]);
                },
              }),
              fields.finish(messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetPayer.layer, BillTicket.layer, ListProductOffers.layer]));
