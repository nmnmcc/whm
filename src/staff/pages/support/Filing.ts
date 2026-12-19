/** Who takes care of a ticket, how urgent it is, and what is to become of it. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AdminId, TicketId } from "#domain/Ids";
import { DepartmentView, TicketEdit } from "#domain/Support";
import { Priority, TicketStatus } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { colleaguesIn, isSeenBy } from "./Desk.ts";

class EditTicket extends UiHttpApi.CommandService<EditTicket>()("staff/EditTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "edit",
}) {}

const FilingForm = Form.about("FilingForm", TicketId, {
  input: TicketEdit,
  command: EditTicket,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(TicketEdit);

/** Changes one thing at once, and leaves the rest as it is. */
const ChangeButton = Action.make("ChangeButton", Schema.Struct({ id: TicketId, filing: TicketEdit }), {
  command: EditTicket,
  args: ({ filing, id }) => ({ params: { id }, payload: filing }),
});

const Message = UiSchema.TaggedEnum({ Filed: { departmentId: Schema.String } });

const { Tickets: address } = Router.navigable(StaffRoute);

export const Filing = Html.component({
  name: "Filing",
  props: Schema.Struct({
    ticketId: TicketId,
    filing: TicketEdit,
    assignee: Schema.NullOr(Schema.Struct({ id: AdminId, name: Schema.String })),
    departments: Schema.Array(DepartmentView),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      // Whoever gave the ticket away cannot go on with it here.
      Filed: ($, { departmentId }) =>
        isSeenBy($.reads.visit.session, $.props.departments, departmentId)
          ? $.model
          : $.run(address.push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { newTicket, ticket: own, tickets } = texts.support;
      const { assignee, departments, filing, ticketId } = h.props;
      const { session } = visit;

      return h.section.class("card stack").children(
        h.h2(own.filing),
        h.div.class("row").children(
          session !== null &&
            assignee?.id !== session.id &&
            ChangeButton(h, {
              key: "take",
              props: { subject: { id: ticketId, filing: { ...filing, assigneeId: session.id } }, label: own.take },
            }),
          filing.status !== "closed" &&
            ChangeButton(h, {
              key: "close",
              props: { subject: { id: ticketId, filing: { ...filing, status: "closed" } }, label: own.close },
            }),
        ),
        FilingForm(h, {
          props: { subject: ticketId, initial: filled(filing) },
          onEmit: { Sent: ({ values }) => Message.Filed({ departmentId: values.departmentId }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const department = fields.cell("departmentId");
            return fields.form(
              fields.select(fields.cell("status"), {
                label: tickets.state,
                options: Array.map(TicketStatus.literals, (value) => ({
                  value,
                  label: vocabulary.ticketStatus[value],
                })),
              }),
              fields.select(fields.cell("priority"), {
                label: newTicket.priority,
                options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
              }),
              fields.select(department, {
                label: tickets.department,
                hint: isSeenBy(session, departments, department.value) ? undefined : own.elsewhere,
                options: Array.map(departments, ({ id, name }) => ({ value: id, label: words.translate(name) })),
              }),
              fields.optionalSelect(fields.cell("assigneeId"), {
                label: tickets.assignee,
                none: tickets.nobody,
                isExpected: true,
                options: colleaguesIn(departments, session, tickets.me, ...(assignee === null ? [] : [assignee])),
              }),
              fields.lines(fields.cell("copies"), { label: own.copies, hint: own.copiesHint, type: "email" }),
              fields.checkbox(fields.cell("flagged"), { label: own.flagged }),
              fields.submit(common.save),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide(EditTicket.layer));
