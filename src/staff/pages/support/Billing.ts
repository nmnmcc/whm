/** Bills the customer of a ticket for something while staff answer it. It becomes a billable item like any other. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { Invoicing, TicketBill } from "#domain/Billables";
import { ActivityId, CustomerId, TicketId } from "#domain/Ids";
import { noNumber } from "#domain/Problem";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class GetCard extends UiHttpApi.QueryService<GetCard>()("staff/GetCardOfRequester", {
  ...queries,
  group: "customers",
  endpoint: "card",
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

const Latest = Schema.NullOr(ActivityId);
const Message = UiSchema.TaggedEnum({ Sent: { latest: Latest } });
const Events = UiSchema.TaggedEnum({ Billed: { latest: Latest } });

export const Billing = Html.component({
  name: "Billing",
  props: Schema.Struct({ ticketId: TicketId, customerId: CustomerId }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: { card: { query: GetCard, args: ({ props }) => ({ params: { id: props.customerId } }) } },
})
  .make({
    init: () => null,
    update: { Sent: ($, { latest }) => $.emit(Events.Billed({ latest })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { billables } = texts.billing;
      const own = texts.support.billing;
      const { ticketId } = h.props;
      return Loaded(h, words, h.queries.card, ({ currency }) =>
        BillForm(h, {
          props: {
            subject: ticketId,
            success: own.billed,
            initial: { description: "", amount: noNumber, taxable: true, invoicing: "next" },
          },
          onEmit: { Sent: ({ result }) => Message.Sent({ latest: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.hint),
              fields.text(fields.cell("description"), { label: words.messages.document.description }),
              fields.amount(fields.cell("amount"), currency, { label: words.messages.document.amount }),
              fields.checkbox(fields.cell("taxable"), { label: texts.billing.lines.taxable }),
              fields.radios(fields.cell("invoicing"), {
                label: billables.invoicing,
                options: Array.map(Invoicing.literals, (value) => ({ value, label: billables.invoicings[value] })),
              }),
              fields.finish(own.bill, StaffRoute.Ticket.href({ params: { id: ticketId } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetCard.layer, BillTicket.layer]));
