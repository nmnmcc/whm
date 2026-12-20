/** Gives a ticket to the customer whose it is, if somebody has written from an address that wsctl does not know. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { ActivityId, CustomerId, TicketId } from "#domain/Ids";
import { Requester, TicketOwner } from "#domain/Support";

import { commands, queries } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class ListContacts extends UiHttpApi.QueryService<ListContacts>()("staff/ListContactsOfRequester", {
  ...queries,
  group: "customers",
  endpoint: "contacts",
}) {}
class MoveTicket extends UiHttpApi.CommandService<MoveTicket>()("staff/MoveTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "move",
}) {}

const OwnerForm = Form.about("OwnerForm", TicketId, {
  input: TicketOwner,
  command: MoveTicket,
  args: (payload, id) => ({ params: { id }, payload }),
});

const decode = Schema.decodeOption(CustomerId);

/** The people who can ask for the customer that was chosen. */
const ContactsOf = Html.component({
  name: "ContactsOf",
  props: Schema.Struct({ chosen: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
  queries: {
    contacts: {
      query: ListContacts,
      args: ({ props: { chosen } }) => Option.getOrUndefined(Option.map(decode(chosen), (id) => ({ params: { id } }))),
    },
  },
}).make({
  init: () => null,
  update: ($) => $.model,
  parts: (p) => ({ contacts: Option.getOrElse(AsyncResult.value(p.queries.contacts), () => []) }),
});

const Message = UiSchema.TaggedEnum({ Sent: { latest: Schema.NullOr(ActivityId) } });
const Events = UiSchema.TaggedEnum({ Moved: { latest: Schema.NullOr(ActivityId) } });

export const Moving = Html.component({
  name: "Moving",
  props: Schema.Struct({ ticketId: TicketId, requester: Requester }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Sent: ($, { latest }) => $.emit(Events.Moved({ latest })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { ticket: own } = texts.support;
      const { requester, ticketId } = h.props;
      return OwnerForm(h, {
        props: {
          subject: ticketId,
          initial:
            requester._tag === "Customer"
              ? { customerId: requester.id, contactId: requester.contact?.id ?? null }
              : { customerId: "", contactId: null },
        },
        onEmit: { Sent: ({ result }) => Message.Sent({ latest: result }) },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { path, set, value } = form.whole;
          const customer: Form.Cell<string, typeof value> = {
            path: `${path}customerId`,
            value: value.customerId,
            // A contact asks for one customer only.
            set: (customerId) => set({ customerId, contactId: null }),
          };
          return fields.form(
            CustomerField(h, h.reads, form, customer, { label: own.customer }),
            ContactsOf(h, {
              props: { chosen: value.customerId },
              view: ({ contacts }) =>
                h.div.children(
                  Array.isReadonlyArrayNonEmpty(contacts) &&
                    fields.optionalSelect(fields.cell("contactId"), {
                      label: own.contact,
                      none: own.noContact,
                      isExpected: true,
                      options: Array.map(contacts, ({ id, name }) => ({ value: id, label: name })),
                    }),
                ),
            }),
            h.p.class("small").children(own.moveHint),
            fields.finish(words.messages.common.save, StaffRoute.Ticket.href({ params: { id: ticketId } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide([customerQueries, ListContacts.layer, MoveTicket.layer]));
