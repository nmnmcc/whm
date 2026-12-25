/** The form beside a mail that nobody got to read, which makes a ticket of it after all. */
import { Array, Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import { IncomingMailId } from "#domain/Ids";
import { IncomingView, TicketFromMail } from "#domain/Incoming";
import { MadeTicket } from "#domain/Support";
import { Email } from "#domain/Text";
import { Priority } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  AddMailFilter,
  colleaguesIn,
  departmentsIn,
  ListColleagues,
  ListDepartments,
  thoseAt,
} from "../support/Desk.ts";

class OpenFromMail extends UiHttpApi.CommandService<OpenFromMail>()("staff/OpenFromMail", {
  ...commands,
  group: "staffTickets",
  endpoint: "openFromMail",
}) {}

const TicketForm = Form.about("TicketForm", IncomingMailId, {
  input: TicketFromMail,
  command: OpenFromMail,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** Keeps out from now on what an address sends. */
export const BlockSender = Action.make("BlockSender", Email, {
  command: AddMailFilter,
  args: (value) => ({ payload: { kind: "sender" as const, value } }),
  needs: "support.change",
});
export const blockLayer = AddMailFilter.layer;

const Message = UiSchema.TaggedEnum({ Opened: { ticket: MadeTicket } });

const { Ticket: address } = Router.navigable(StaffRoute);

export const MailTicket = Html.component({
  name: "MailTicket",
  props: Schema.Struct({ mail: Schema.Struct(Struct.pick(IncomingView.fields, ["accounts", "id", "recipient"])) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    departments: { query: ListDepartments, args: () => ({}) },
    colleagues: { query: ListColleagues, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Opened: ($, { ticket: { id } }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { incoming: own } = texts.logs;
      const { newTicket, ticket, tickets } = texts.support;
      const { accounts, id: mail, recipient } = h.props.mail;
      const mayKeep = visit.may("customers.change");
      const colleagues = Option.getOrElse(AsyncResult.value(h.queries.colleagues), () => []);
      return Part(
        h,
        { title: own.ticket },
        Loaded(h, words, h.queries.departments, (departments) => {
          const meant = Array.findFirst(departments, ({ email }) => email !== null && email === recipient);
          const only = departments.length === 1 ? Array.head(departments) : Option.none();
          return TicketForm(h, {
            props: {
              subject: mail,
              success: null,
              initial: {
                asker: { _tag: "Customer", id: accounts[0]?.id ?? "", keepsSender: mayKeep },
                departmentId: Option.match(
                  Option.orElse(meant, () => only),
                  {
                    onNone: () => "",
                    onSome: Struct.get("id"),
                  },
                ),
                assigneeId: null,
                priority: "medium",
              },
            },
            onEmit: { Sent: ({ result }) => Message.Opened({ ticket: result }) },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const asker = fields.cell("asker");
              const customer = asker.value._tag === "Customer" ? { ...asker, value: asker.value } : null;
              const department = fields.cell("departmentId");
              const isKnown = Array.some(accounts, ({ id }) => id === customer?.value.id);
              return fields.form(
                fields.segments(
                  {
                    path: asker.path,
                    value: asker.value._tag,
                    set: (tag) =>
                      asker.set(
                        tag === "Customer" ? { _tag: "Customer", id: "", keepsSender: mayKeep } : { _tag: "Guest" },
                      ),
                  },
                  {
                    label: own.from,
                    options: [
                      { value: "Customer", label: ticket.customer },
                      { value: "Guest", label: ticket.guest },
                    ],
                  },
                ),
                customer !== null &&
                  CustomerField(h, h.reads, form, Form.at(customer, "id"), { label: ticket.customer }),
                fields.select(department, {
                  label: tickets.department,
                  options: departmentsIn(words, departments),
                }),
                fields.optionalSelect(fields.cell("assigneeId"), {
                  label: tickets.assignee,
                  none: tickets.nobody,
                  options: colleaguesIn(thoseAt(colleagues, department.value), null, tickets.me),
                }),
                fields.select(fields.cell("priority"), {
                  label: newTicket.priority,
                  options: Array.map(Priority.literals, (value) => ({
                    value,
                    label: words.messages.vocabulary.priority[value],
                  })),
                }),
                customer !== null &&
                  mayKeep &&
                  !isKnown &&
                  fields.checkbox(Form.at(customer, "keepsSender"), { label: own.keep, hint: own.keepHint }),
                fields.submit(texts.titles.NewTicket),
              );
            },
          });
        }),
      );
    },
  })
  .pipe(Component.provide([ListDepartments.layer, ListColleagues.layer, customerQueries, OpenFromMail.layer]));
