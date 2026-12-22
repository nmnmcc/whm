/** Who else gets the answers in one's own ticket: a contact of the account by a press, and anybody by their address. */
import { ChipSet, ChipSetItem } from "@nmnmcc/material/Chip";
import { Array, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Front } from "#components/Front";
import { Opening } from "#components/Opening";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { contactName } from "#domain/Accounts";
import { CopiesInput, TicketNumber } from "#domain/Support";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListContacts } from "../account/ListContacts.ts";

class ShareTicket extends UiHttpApi.CommandService<ShareTicket>()("customer/ShareTicket", {
  ...commands,
  group: "tickets",
  endpoint: "share",
}) {}

const CopiesForm = Form.about("CopiesForm", TicketNumber, {
  input: CopiesInput,
  command: ShareTicket,
  args: (payload, number) => ({ params: { number }, payload }),
});

const Message = UiSchema.TaggedEnum({ Saved: {} });

const { Ticket: address } = Router.navigable(CustomerRoute);

export const Copies = Html.component({
  name: "Copies",
  props: Schema.Struct({
    number: TicketNumber,
    ...CopiesInput.fields,
    /** Whether they are being changed. */
    isEdited: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    contacts: {
      query: ListContacts,
      args: ({ props: { isEdited }, reads: { visit } }) =>
        isEdited && visit.session !== null && mayAccess(visit.session, "contacts") ? {} : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: { Saved: ($) => $.run(address.push({ params: { number: $.props.number } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { copies: own } = texts.support.ticket;
      const { copies, isEdited, number } = h.props;
      const contacts = Option.getOrElse(AsyncResult.value(h.queries.contacts), Array.empty);
      const isContact = (copy: string) => Array.some(contacts, ({ email }) => email === copy);

      return h.div(
        h.section.class("card stack").children(
          h.h2(own.title),
          Array.isReadonlyArrayEmpty(copies)
            ? h.p.class("faint").children(own.nobody)
            : h.div.children(...Array.map(copies, (copy) => h.div.key(copy).children(copy))),
          h.div(
            Opening(h, {
              props: {
                label: common.edit,
                href: CustomerRoute.Ticket.href({ params: { number }, search: { edit: "copies" } }),
              },
            }),
          ),
        ),
        Front(h, {
          props: { title: isEdited ? own.title : null, name: "edit" },
          slots: {
            form: isEdited
              ? CopiesForm(h, {
                  props: { subject: number, initial: { copies } },
                  onEmit: { Sent: () => Message.Saved() },
                  view: (form) => {
                    const fields = Fields.of(h, words, form);
                    const cell = fields.cell("copies");
                    const chosen = Array.filter(cell.value, isContact);
                    const others = Array.filter(cell.value, Predicate.not(isContact));
                    return fields.form(
                      h.p.children(own.hint),
                      Array.isReadonlyArrayNonEmpty(contacts) &&
                        fields.group(
                          "contacts",
                          { label: texts.titles.Contacts },
                          fields.drawn({ ...cell, path: "contacts" }, (within, tell) =>
                            ChipSet(within, {
                              props: {
                                label: texts.titles.Contacts,
                                chips: Array.map(contacts, (contact) =>
                                  ChipSetItem.Filter({
                                    value: contact.email,
                                    label: contactName(contact),
                                    selected: Array.contains(chosen, contact.email),
                                  }),
                                ),
                              },
                              onEmit: (event) =>
                                event._tag === "Toggled"
                                  ? tell(
                                      cell.set(
                                        Array.contains(cell.value, event.value)
                                          ? Array.filter(cell.value, (copy) => copy !== event.value)
                                          : [...cell.value, event.value],
                                      ),
                                    )
                                  : undefined,
                            }),
                          ),
                        ),
                      fields.lines(
                        { ...cell, value: others, set: (next) => cell.set([...chosen, ...next]) },
                        { label: own.addresses, hint: own.each, rows: 3 },
                      ),
                      fields.finish(common.save, CustomerRoute.Ticket.href({ params: { number } })),
                    );
                  },
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([ShareTicket.layer, ListContacts.layer]));
