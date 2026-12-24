/** Who else gets the answers in a ticket. Its customer says so in a form in front of it, and a guest only sees it. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import { Lines } from "#components/Lines";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { CopiesInput, TicketCopy, TicketNumber } from "#domain/Support";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListContacts } from "../account/ListContacts.ts";
import { CopyFields } from "./CopyFields.ts";
import { Reference } from "./Reference.ts";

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

export const Copies = Html.component({
  name: "Copies",
  props: Schema.Struct({
    ticket: Reference,
    copies: Schema.Array(TicketCopy),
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
    update: { Saved: ($) => $.run(Close.make({ name: "edit" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { copies: own } = texts.support.ticket;
      const {
        copies,
        isEdited,
        ticket: { key, number },
      } = h.props;
      const isOwn = key === undefined;
      return h.div(
        Part(
          h,
          {
            title: own.title,
            more:
              isOwn &&
              Opening(h, {
                props: {
                  label: common.edit,
                  look: "text",
                  href: CustomerRoute.Ticket.href({ params: { number }, search: { edit: "copies" } }),
                },
              }),
          },
          Array.isReadonlyArrayEmpty(copies)
            ? h.p.class("faint").children(own.nobody)
            : Lines(
                h,
                own.title,
                Array.map(copies, ({ email, name, source }) => ({
                  key: email,
                  name: name ?? email,
                  about: name === null ? "" : email,
                  end: own.sources[source],
                })),
              ),
        ),
        Front(h, {
          props: { title: isOwn && isEdited ? own.title : null, name: "edit" },
          slots: {
            form:
              isOwn && isEdited
                ? CopiesForm(h, {
                    props: { subject: number, initial: { copies: Array.map(copies, ({ email }) => email) } },
                    onEmit: { Sent: () => Message.Saved() },
                    view: (form) => {
                      const fields = Fields.of(h, words, form);
                      const contacts = Option.getOrElse(AsyncResult.value(h.queries.contacts), Array.empty);
                      return fields.form(
                        CopyFields(h, words, texts, fields, fields.cell("copies"), contacts, copies),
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
  .pipe(Component.provide([ShareTicket.layer, ListContacts.layer, Close.layer]));
