/** Who takes care of a ticket, how urgent it is, and what is to become of it. */
import { Array, Function, Schema, Struct } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { serviceChoices } from "#components/ServiceChoices";
import { Words } from "#components/Words";
import { ActivityId, TicketId } from "#domain/Ids";
import { StaffTicketView, TicketEdit } from "#domain/Support";
import { Closers, Priority } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerServices } from "../customers/Records.ts";
import { Choices, colleaguesIn, departmentsIn, isSeenBy, statusesIn } from "./Desk.ts";
import { ServicesOf } from "./ServicesOf.ts";

export class EditTicket extends UiHttpApi.CommandService<EditTicket>()("staff/EditTicket", {
  ...commands,
  group: "staffTickets",
  endpoint: "edit",
}) {}

const Latest = Schema.NullOr(ActivityId);

const FilingForm = Form.about("FilingForm", Schema.Struct({ id: TicketId, seen: Latest }), {
  input: TicketEdit,
  command: EditTicket,
  args: (filing, { id, seen }) => ({ params: { id }, payload: { ...filing, seen } }),
});
const filled = Form.filled(TicketEdit);

/** What a ticket has of what can be changed. */
export const filingOf = ({ assignee, service, status, ...ticket }: StaffTicketView): TicketEdit => ({
  ...Struct.pick(ticket, ["subject", "departmentId", "priority", "pinned", "tags", "closedBy", "copies"]),
  status: status.id,
  assigneeId: assignee?.id ?? null,
  serviceId: service?.id ?? null,
});

/** Changes one thing at once, and leaves the rest as it is. */
export const ChangeButton = Action.make(
  "ChangeButton",
  Schema.Struct({ id: TicketId, seen: Latest, filing: TicketEdit }),
  {
    command: EditTicket,
    args: ({ filing, id, seen }) => ({ params: { id }, payload: { ...filing, seen } }),
  },
);

const Message = UiSchema.TaggedEnum({ Filed: { departmentId: Schema.String, latest: Latest } });
const Events = UiSchema.TaggedEnum({ Filed: { latest: Latest } });

const { Tickets: address } = Router.navigable(StaffRoute);

export const Filing = Html.component({
  name: "Filing",
  props: Schema.Struct({
    ticket: StaffTicketView,
    /** The last thing of the ticket that the reader knows of. */
    seen: Latest,
    choices: Choices,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      // Whoever gave the ticket away cannot go on with it here.
      Filed: ($, { departmentId, latest }) =>
        isSeenBy($.reads.visit.session, $.props.choices.departments, departmentId)
          ? $.emit(Events.Filed({ latest }))
          : $.run(address.push().pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { newTicket, ticket: own, tickets } = texts.support;
      const { choices, seen, ticket } = h.props;
      const { colleagues, departments, statuses } = choices;
      const { assignee, id: ticketId, requester } = ticket;
      const { session } = visit;
      return h.section.class("card stack").children(
        h.h2(own.filing),
        FilingForm(h, {
          props: { subject: { id: ticketId, seen }, initial: filled(filingOf(ticket)) },
          onEmit: {
            Sent: ({ result, values }) => Message.Filed({ departmentId: values.departmentId, latest: result }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const department = fields.cell("departmentId");
            const about = fields.cell("serviceId");
            return fields.form(
              fields.select(fields.cell("status"), {
                label: tickets.state,
                options: statusesIn(words, statuses),
              }),
              fields.optionalSelect(fields.cell("assigneeId"), {
                label: tickets.assignee,
                none: tickets.nobody,
                isExpected: true,
                options: colleaguesIn(colleagues, session, tickets.me, ...(assignee === null ? [] : [assignee])),
              }),
              fields.select(department, {
                label: tickets.department,
                hint: isSeenBy(session, departments, department.value) ? undefined : own.elsewhere,
                options: departmentsIn(words, departments),
              }),
              fields.select(fields.cell("priority"), {
                label: newTicket.priority,
                options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
              }),
              fields.series(
                fields.cell("tags"),
                { show: Function.identity, read: Function.identity },
                { label: own.tags, hint: own.tagsHint },
              ),
              fields.checkbox(fields.cell("pinned"), { label: own.pinned }),
              h.details(
                h.summary(own.more),
                h.div.class("stack").children(
                  fields.text(fields.cell("subject"), { label: tickets.subject }),
                  requester._tag === "Customer" &&
                    ServicesOf(h, {
                      props: { chosen: requester.id },
                      view: ({ services }) =>
                        h.div.children(
                          Array.isReadonlyArrayNonEmpty(services) &&
                            fields.optionalSelect(about, {
                              label: own.service,
                              isExpected: true,
                              options: serviceChoices(words, services),
                            }),
                        ),
                    }),
                  fields.lines(fields.cell("copies"), { label: own.copies, hint: own.copiesHint, type: "email" }),
                  fields.optionalSelect(fields.cell("closedBy"), {
                    label: own.closedBy,
                    none: own.asDepartment,
                    isExpected: true,
                    options: Array.map(Closers.literals, (value) => ({ value, label: vocabulary.closers[value] })),
                  }),
                ),
              ),
              fields.submit(common.save),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([EditTicket.layer, ListCustomerServices.layer]));
