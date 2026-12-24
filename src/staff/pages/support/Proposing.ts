/** Paid work in a ticket: what was proposed to the customer, and the form that proposes it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { FeeBadge } from "#components/Status";
import { Words } from "#components/Words";
import { Invoicing } from "#domain/Billables";
import { FeeEntry, FeeInput, type FeeTerms } from "#domain/Fees";
import { CustomerId, TicketFeeId, TicketId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetCurrency extends UiHttpApi.QueryService<GetCurrency>()("staff/GetCurrencyOfRequester", {
  ...queries,
  group: "customers",
  endpoint: "card",
}) {}
class ProposeFee extends UiHttpApi.CommandService<ProposeFee>()("staff/ProposeFee", {
  ...commands,
  group: "staffTickets",
  endpoint: "propose",
}) {}
class WithdrawFee extends UiHttpApi.CommandService<WithdrawFee>()("staff/WithdrawFee", {
  ...commands,
  group: "staffTickets",
  endpoint: "withdrawFee",
}) {}

const ProposalForm = Form.about("ProposalForm", TicketId, {
  input: FeeInput,
  command: ProposeFee,
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});
const WithdrawButton = Action.make("WithdrawFeeButton", Schema.Struct({ id: TicketId, feeId: TicketFeeId }), {
  command: WithdrawFee,
  args: (params) => ({ params }),
  needs: "billing.change",
});

const terms: Readonly<Record<FeeTerms["_tag"], (typeof FeeInput.Encoded)["terms"]>> = {
  Fixed: { _tag: "Fixed", amount: noNumber, invoicing: "next" },
  Hours: { _tag: "Hours", hours: noNumber, rate: noNumber },
};

/** What was proposed to the customer of a ticket. */
export const Proposals = Html.component({
  name: "Proposals",
  props: Schema.Struct({ ticketId: TicketId, fees: Schema.Array(FeeEntry) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { fee: own } = texts.support;
      const { fees, ticketId } = h.props;
      return Part(
        h,
        { title: own.title },
        Lines(
          h,
          own.title,
          Array.map(fees, ({ description, id, standing, total }) => ({
            key: id,
            name: description,
            about: words.format.money(total),
            end: h.div.class("row").children(
              FeeBadge(h, words, standing),
              standing === "offered" &&
                WithdrawButton(h, {
                  props: {
                    subject: { id: ticketId, feeId: id },
                    label: own.withdraw,
                    look: "text",
                    doubt: { question: own.withdrawQuestion(description), consequence: own.withdrawConsequence },
                  },
                }),
            ),
          })),
        ),
      );
    },
  })
  .pipe(Component.provide(WithdrawFee.layer));

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Proposed: {} });

export const Proposing = Html.component({
  name: "Proposing",
  props: Schema.Struct({ ticketId: TicketId, customerId: CustomerId }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { card: { query: GetCurrency, args: ({ props }) => ({ params: { id: props.customerId } }) } },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Proposed()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billables, lines } = texts.billing;
      const { document } = words.messages;
      const { fee: own } = texts.support;
      const { ticketId } = h.props;
      return Loaded(h, words, h.queries.card, ({ currency }) =>
        ProposalForm(h, {
          props: {
            success: own.proposed,
            subject: ticketId,
            initial: { description: "", details: "", terms: terms.Fixed, taxable: true, dueOn: null },
          },
          onEmit: { Sent: () => Message.Sent() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const cell = fields.cell("terms");
            const { value } = cell;
            return fields.form(
              fields.text(fields.cell("description"), { label: document.description }),
              fields.area(fields.cell("details"), { label: own.details, rows: 3 }),
              fields.select(
                { path: "kind", value: value._tag, set: (tag) => cell.set(terms[tag]) },
                {
                  label: billables.worth,
                  options: [
                    { value: "Fixed", label: billables.fixed },
                    // They become a project.
                    ...(visit.site.projects ? [{ value: "Hours" as const, label: own.byHours }] : []),
                  ],
                },
              ),
              value._tag === "Fixed"
                ? fields.amount(Form.at({ ...cell, value }, "amount"), currency, { label: document.amount })
                : h.div
                    .class("form-pairs")
                    .children(
                      h.div
                        .class("stack")
                        .children(fields.decimal(Form.at({ ...cell, value }, "hours"), { label: billables.hours })),
                      h.div
                        .class("stack")
                        .children(
                          fields.amount(Form.at({ ...cell, value }, "rate"), currency, { label: billables.rate }),
                        ),
                    ),
              fields.checkbox(fields.cell("taxable"), { label: lines.taxable }),
              value._tag === "Fixed" &&
                fields.radios(Form.at({ ...cell, value }, "invoicing"), {
                  label: billables.invoicing,
                  options: Array.map(Invoicing.literals, (each) => ({
                    value: each,
                    label: billables.invoicings[each],
                  })),
                }),
              fields.optionalDay(fields.cell("dueOn"), { label: own.dueOn }),
              fields.finish(own.propose, StaffRoute.Ticket.href({ params: { id: ticketId } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetCurrency.layer, ProposeFee.layer]));
