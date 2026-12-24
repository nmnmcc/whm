/** Who has to do with a ticket: whose it is, who gets copies of the answers, which staff watch it, and who may close it. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { contactName } from "#domain/Accounts";
import { ActivityId, CustomerId, TicketId } from "#domain/Ids";
import { maxCopies, StaffTicketView, TicketOwner, TicketPeople } from "#domain/Support";
import { Closers } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { Consequences } from "../../Consequences.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Choices, thoseAt } from "./Desk.ts";

class ListContacts extends UiHttpApi.QueryService<ListContacts>()("staff/ListContactsOfRequester", {
  ...queries,
  group: "customers",
  endpoint: "contacts",
}) {}
class InvolvePeople extends UiHttpApi.CommandService<InvolvePeople>()("staff/InvolvePeople", {
  ...commands,
  group: "staffTickets",
  endpoint: "involve",
}) {}

class ForeseeMove extends UiHttpApi.QueryService<ForeseeMove>()("staff/ForeseeMove", {
  ...queries,
  group: "staffTickets",
  endpoint: "foreseeMove",
}) {}

const PeopleForm = Form.about("TicketPeopleForm", Schema.Struct({ id: TicketId, seen: Schema.NullOr(ActivityId) }), {
  input: TicketPeople.mapFields(Struct.omit(["seen"])),
  command: InvolvePeople,
  args: (payload, { id, seen }) => ({ params: { id }, payload: { ...payload, seen } }),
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

const MoveEffects = Html.component({
  name: "MoveEffects",
  props: Schema.Struct({ ticketId: TicketId, owner: TicketOwner }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    found: {
      query: ForeseeMove,
      args: ({ props: { owner, ticketId } }) => ({ params: { id: ticketId }, payload: owner }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => h.div.attr("role", "status").children(Consequences(h, h.reads.words, h.reads.texts, h.queries.found)),
  })
  .pipe(Component.provide(ForeseeMove.layer));

const decodeOwner = Schema.decodeUnknownOption(TicketOwner);

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Involved: {} });

export const People = Html.component({
  name: "TicketPeople",
  props: Schema.Struct({
    ticket: StaffTicketView,
    seen: Schema.NullOr(ActivityId),
    colleagues: Choices.fields.colleagues,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Involved()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { people: own, ticket: labels } = texts.support;
      const { colleagues, seen, ticket } = h.props;
      const { format, messages } = words;
      const { requester } = ticket;
      const owner =
        requester._tag === "Customer"
          ? { customerId: requester.id, contactId: requester.contact?.id ?? null }
          : { customerId: "", contactId: null };
      return PeopleForm(h, {
        props: {
          subject: { id: ticket.id, seen },
          initial: {
            ...(requester._tag === "Customer" ? { owner } : {}),
            copies: ticket.copies,
            watchers: Array.map(ticket.watchers, Struct.get("id")),
            closedBy: ticket.closedBy,
          },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { set, value } = form.whole;
          const { copies, owner: chosen = owner } = value;
          const customer: Form.Cell<string, typeof value> = {
            path: "owner.customerId",
            value: chosen.customerId,
            // A contact asks for one customer only. A guest stays who they are as long as no customer is chosen.
            set: (customerId) =>
              set(
                customerId === "" && requester._tag === "Guest"
                  ? Struct.omit(value, ["owner"])
                  : { ...value, owner: { customerId, contactId: null } },
              ),
          };
          const contact: Form.Cell<string | null, typeof value> = {
            path: "owner.contactId",
            value: chosen.contactId,
            set: (contactId) => set({ ...value, owner: { ...chosen, contactId } }),
          };
          const isOther = chosen.customerId !== owner.customerId || chosen.contactId !== owner.contactId;
          return fields.form(
            // Only those who see customers can choose one.
            visit.may("customers") &&
              h.div.class("stack").children(
                CustomerField(h, h.reads, form, customer, {
                  label: labels.customer,
                  ...(isOther ? { hint: labels.moveHint } : {}),
                }),
                ContactsOf(h, {
                  props: { chosen: chosen.customerId },
                  view: ({ contacts }) =>
                    h.div.children(
                      Array.isReadonlyArrayNonEmpty(contacts) &&
                        fields.optionalSelect(contact, {
                          label: labels.contact,
                          none: labels.noContact,
                          options: Array.map(contacts, (one) => ({ value: one.id, label: contactName(one) })),
                        }),
                    ),
                }),
                isOther &&
                  Option.match(decodeOwner(chosen), {
                    onNone: () => null,
                    onSome: (next) => MoveEffects(h, { props: { ticketId: ticket.id, owner: next } }),
                  }),
              ),
            fields.entries(fields.cell("copies"), {
              label: labels.copies,
              hint: own.count(format.number(copies.length), format.number(maxCopies)),
              add: own.addCopy,
              blank: "",
              entry: (address) => fields.text(address, { label: texts.support.newTicket.email, type: "email" }),
            }),
            fields.checks(fields.cell("watchers"), {
              label: labels.watchers,
              // Whoever watches it and does not see it any more can still be left out.
              options: Array.map(
                Array.dedupeWith(
                  [...thoseAt(colleagues, ticket.departmentId), ...ticket.watchers],
                  (one, other) => one.id === other.id,
                ),
                ({ id, name }) => ({ value: id, label: name }),
              ),
            }),
            fields.optionalSelect(fields.cell("closedBy"), {
              label: messages.vocabulary.ticketField.closedBy,
              none: labels.asDepartment,
              options: Array.map(Closers.literals, (one) => ({ value: one, label: messages.vocabulary.closers[one] })),
            }),
            fields.finish(messages.common.save, StaffRoute.Ticket.href({ params: { id: ticket.id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide([customerQueries, ListContacts.layer, InvolvePeople.layer]));
