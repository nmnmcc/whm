/** Where customers and visitors write to the operator. Visitors say who they are, and get the answer by mail. */
import { Array, Function, Option, pipe, Redacted, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { serviceChoices } from "#components/ServiceChoices";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { questionOf, withAnswers, withQuestions } from "#domain/CustomFields";
import { askedBy, GuestTicketInput, OpenedTicket, TicketInput } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Suggestions } from "./Suggestions.ts";

class ListDepartments extends UiHttpApi.QueryService<ListDepartments>()("customer/ListDepartments", {
  ...queries,
  group: "guestTickets",
  endpoint: "departments",
}) {}
class ListOwnServices extends UiHttpApi.QueryService<ListOwnServices>()("customer/ListOwnServices", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}

const packQuestion = packing(TicketInput);
const packQuestionOfGuest = packing(GuestTicketInput);

class OpenTicket extends UiHttpApi.CommandService<OpenTicket>()("customer/OpenTicket", {
  ...commands,
  group: "tickets",
  endpoint: "open",
  args: { input: TicketInput, files: Files },
  request: ({ files, input }) => ({ payload: packQuestion(input, files) }),
}) {}
class OpenTicketAsGuest extends UiHttpApi.CommandService<OpenTicketAsGuest>()("customer/OpenTicketAsGuest", {
  ...commands,
  group: "guestTickets",
  endpoint: "open",
  args: { input: GuestTicketInput, files: Files },
  request: ({ files, input }) => ({ payload: packQuestionOfGuest(input, files) }),
}) {}

const { email, language, name } = GuestTicketInput.fields;

/** The question of a customer, or of a guest, who says as well who they are, with what their department asks. */
const Question = withQuestions({
  ...TicketInput.fields,
  enclosures: Enclosures,
  guest: Schema.NullOr(Schema.Struct({ name, email, language })),
});

const Open: Form.Sender<typeof Question.Type, OpenedTicket, OpenTicket | OpenTicketAsGuest> = {
  success: OpenTicket.success,
  make: ({ enclosures: { files }, guest, ...question }) => {
    const input = withAnswers(question);
    return guest === null
      ? OpenTicket.make({ input, files })
      : OpenTicketAsGuest.make({ input: { ...input, ...guest }, files });
  },
};

const QuestionForm = Form.make("QuestionForm", { input: Question, command: Open, args: Function.identity });

const Message = UiSchema.TaggedEnum({ Opened: { ticket: OpenedTicket } });

const { Ticket: address } = Router.navigable(CustomerRoute);

export const NewTicket = Html.component({
  name: "NewTicket",
  props: Schema.Struct({ route: CustomerRoute.subset(["NewTicket"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    departments: { query: ListDepartments, args: () => ({}) },
    services: {
      query: ListOwnServices,
      args: ({ reads: { visit } }) =>
        visit.session !== null && mayAccess(visit.session, "services") ? { query: {} } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: {
      Opened: ($, { ticket: { key, number } }) =>
        $.run(
          (key === null
            ? address.push({ params: { number } })
            : // The scripts of other makers that run here by now do not learn the address with the key.
              Leave.make({
                to: CustomerRoute.Ticket.href({ params: { number }, search: { key: Redacted.value(key) } }),
              })
          ).pipe(Command.asNoop),
        ),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { messages } = words;
      const { common, vocabulary } = messages;
      const { question: own } = texts.support;
      const { session, site } = visit;
      const services = Option.match(AsyncResult.value(h.queries.services), {
        onNone: () => [],
        onSome: ({ entries }) => serviceChoices(words, entries),
      });

      return Page(h, {
        props: { title: texts.titles.NewTicket },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            session === null &&
              h.p
                .class("notice narrow")
                .children(
                  own.visitor,
                  " ",
                  h.a
                    .attr("href", CustomerRoute.SignIn.href({ search: { next: CustomerRoute.NewTicket.href() } }))
                    .children(common.signIn),
                ),
            // Not everyone whom a customer lets in may speak for them.
            session !== null && !mayAccess(session, "support")
              ? h.p.class("notice").children(words.messages.denial.forbidden.permission)
              : Loaded(h, words, h.queries.departments, (departments) =>
                  Option.match(Array.head(departments), {
                    onNone: () => h.p.class("notice").children(own.nobody),
                    onSome: (first) => {
                      const only = departments.length === 1 ? first.id : "";
                      const questionsIn = (id: string) =>
                        Array.map(askedBy(departments, id), (field) => questionOf(field));
                      return QuestionForm(h, {
                        props: {
                          success: null,
                          subject: null,
                          initial: {
                            departmentId: only,
                            questions: questionsIn(only),
                            subject: "",
                            message: "",
                            priority: "medium",
                            serviceId: null,
                            enclosures: { files: [], limits: site.files.messages },
                            guest: session === null ? { name: "", email: "", language: words.language } : null,
                          },
                        },
                        onEmit: { Sent: ({ result }) => Message.Opened({ ticket: result }) },
                        view: (form) => {
                          const fields = Fields.of(h, words, form);
                          const department = fields.cell("departmentId");
                          const guest = fields.cell("guest");
                          const sender = guest.value === null ? null : { ...guest, value: guest.value };
                          return fields.form(
                            sender !== null &&
                              fields.text(Form.at(sender, "name"), {
                                label: texts.account.profile.name,
                                autocomplete: "name",
                              }),
                            sender !== null &&
                              fields.text(Form.at(sender, "email"), {
                                label: messages.entrance.signIn.email,
                                hint: own.emailHint,
                                type: "email",
                                autocomplete: "email",
                              }),
                            fields.select(
                              {
                                ...department,
                                // Another department asks other questions.
                                set: (id) => ({
                                  ...form.whole.value,
                                  departmentId: id,
                                  questions: questionsIn(id),
                                }),
                              },
                              {
                                label: own.department,
                                options: Array.map(departments, ({ id, name: called }) => ({
                                  value: id,
                                  label: words.translate(called),
                                })),
                                hint: pipe(
                                  Array.findFirst(departments, ({ id }) => id === department.value),
                                  Option.map(({ description }) => words.translate(description)),
                                  Option.filter(String.isNonEmpty),
                                  Option.getOrUndefined,
                                ),
                              },
                            ),
                            Array.isReadonlyArrayNonEmpty(services) &&
                              fields.optionalSelect(fields.cell("serviceId"), {
                                label: own.service,
                                none: own.noService,
                                options: services,
                              }),
                            fields.text(fields.cell("subject"), { label: own.subject }),
                            Suggestions(h, { props: { subject: fields.cell("subject").value } }),
                            fields.writing(fields.cell("message"), {
                              label: own.message,
                              rows: 8,
                              isOwn: false,
                              enclosures: fields.cell("enclosures"),
                            }),
                            ...QuestionFields(
                              h,
                              words,
                              fields,
                              fields.cell("questions"),
                              askedBy(departments, department.value),
                            ),
                            fields.select(fields.cell("priority"), {
                              label: own.priority,
                              options: Array.map(Priority.literals, (value) => ({
                                value,
                                label: vocabulary.priority[value],
                              })),
                            }),
                            fields.submit(own.send),
                          );
                        },
                      });
                    },
                  }),
                ),
          ),
      });
    },
  })
  .pipe(Component.provide([ListDepartments.layer, ListOwnServices.layer, OpenTicket.layer, OpenTicketAsGuest.layer]));
