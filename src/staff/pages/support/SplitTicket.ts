/** Makes a ticket of its own of messages that are about something else. */
import { Array, Option, pipe, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { TicketId } from "#domain/Ids";
import { beginningOf } from "#domain/Markdown";
import { type StaffReplyView, TicketSplit } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ListDepartments } from "./Desk.ts";
import { GetTicket } from "./Ticket.ts";

class Split extends UiHttpApi.CommandService<Split>()("staff/SplitTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "split",
}) {}

const SplitForm = Form.about("SplitForm", TicketId, {
  input: TicketSplit,
  command: Split,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Made: { id: TicketId } });

const { Ticket: address } = Router.navigable(StaffRoute);

export const SplitTicket = Html.component({
  name: "SplitTicket",
  props: Schema.Struct({ route: StaffRoute.subset(["SplitTicket"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: {
    ticket: { query: GetTicket, args: ({ props }) => ({ params: props.route.params }) },
    departments: { query: ListDepartments, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Made: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, translate } = words;
      const { newTicket, split: own, ticket: roles, tickets } = texts.support;
      const departments = Option.getOrElse(AsyncResult.value(h.queries.departments), Array.empty);

      const labelOf = ({ author, createdAt, internal, message, name }: StaffReplyView): string =>
        pipe(
          [format.instant(createdAt), name ?? roles[author], internal ? roles.note : null, beginningOf(message, 120)],
          Array.filter((part) => part !== null),
          Array.join(" · "),
        );

      return LoadedPage(h, words, h.queries.ticket, (ticket) => {
        const { id } = ticket;
        return Page(h, {
          props: { title: texts.titles.SplitTicket },
          view: (page) =>
            h.section.class("stack").children(
              page.title(h.h1),
              h.p(h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(ticket.subject)),
              SplitForm(h, {
                props: {
                  subject: id,
                  initial: {
                    replies: Array.fromNullishOr(h.props.route.search.reply),
                    departmentId: ticket.departmentId,
                    subject: "",
                    priority: ticket.priority,
                    tells: false,
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Made({ id: result.id }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  return fields.form(
                    fields.checks(fields.cell("replies"), {
                      label: own.replies,
                      hint: own.repliesHint,
                      options: Array.map(ticket.replies, (reply) => ({ value: reply.id, label: labelOf(reply) })),
                    }),
                    fields.text(fields.cell("subject"), { label: tickets.subject }),
                    fields.select(fields.cell("departmentId"), {
                      label: tickets.department,
                      options: Array.map(departments, (department) => ({
                        value: department.id,
                        label: translate(department.name),
                      })),
                    }),
                    fields.select(fields.cell("priority"), {
                      label: newTicket.priority,
                      options: Array.map(Priority.literals, (value) => ({
                        value,
                        label: messages.vocabulary.priority[value],
                      })),
                    }),
                    fields.checkbox(fields.cell("tells"), { label: own.tells }),
                    fields.finish(own.make, StaffRoute.Ticket.href({ params: { id } })),
                  );
                },
              }),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetTicket.layer, ListDepartments.layer, Split.layer]));
