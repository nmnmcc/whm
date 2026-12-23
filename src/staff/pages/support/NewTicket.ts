/** Where staff begin a conversation with a customer, or with someone who has no account. */
import { Array, Function, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import { Enclosures, Files, packing } from "#components/Files";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { serviceChoices } from "#components/ServiceChoices";
import { Words } from "#components/Words";
import { questionOf } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { endonyms, Language } from "#domain/Language";
import { withAnswers, withQuestions } from "#domain/Questions";
import { askedBy, MadeTicket, TicketForGuestInput, TicketInput } from "#domain/Support";
import { Priority } from "#domain/Vocabulary";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListCustomerServices } from "../customers/Records.ts";
import { cannedIn, ListCannedReplies, ListDepartments, ListPlaceholders, placeholdersIn } from "./Desk.ts";
import { ServicesOf } from "./ServicesOf.ts";

const packForCustomer = packing(TicketInput);
const packForGuest = packing(TicketForGuestInput);

class OpenTicketFor extends UiHttpApi.CommandService<OpenTicketFor>()("staff/OpenTicketFor", {
  ...commands,
  group: "staffTickets",
  endpoint: "openFor",
  args: { params: Schema.Struct({ id: CustomerId }), input: TicketInput, files: Files },
  request: ({ files, input, params }) => ({ params, payload: packForCustomer(input, files) }),
}) {}
class OpenTicketForGuest extends UiHttpApi.CommandService<OpenTicketForGuest>()("staff/OpenTicketForGuest", {
  ...commands,
  group: "staffTickets",
  endpoint: "openForGuest",
  args: { input: TicketForGuestInput, files: Files },
  request: ({ files, input }) => ({ payload: packForGuest(input, files) }),
}) {}

const { email, language, name } = TicketForGuestInput.fields;
const { serviceId, ...question } = TicketInput.fields;

const Opening = withQuestions({
  ...question,
  enclosures: Enclosures,
  to: Schema.TaggedUnion({
    Customer: { id: CustomerId, serviceId },
    Guest: { name, email, language },
  }),
});

const Open: Form.Sender<typeof Opening.Type, MadeTicket, OpenTicketFor | OpenTicketForGuest> = {
  success: OpenTicketFor.success,
  make: ({ enclosures: { files }, to, ...rest }) => {
    const asked = withAnswers(rest);
    if (to._tag === "Customer") {
      return OpenTicketFor.make({ params: { id: to.id }, input: { ...asked, serviceId: to.serviceId }, files });
    }
    const { _tag, ...guest } = to;
    return OpenTicketForGuest.make({ input: { ...asked, ...guest }, files });
  },
};

const OpeningForm = Form.make("OpeningForm", { input: Opening, command: Open, args: Function.identity });

type To = (typeof Opening.Encoded)["to"];
const toCustomer = (id: string): To => ({ _tag: "Customer", id, serviceId: null });
const toGuest = (read: Language): To => ({ _tag: "Guest", name: "", email: "", language: read });

const Message = UiSchema.TaggedEnum({ Opened: { ticket: MadeTicket } });

const { Ticket: address } = Router.navigable(StaffRoute);

export const NewTicket = Html.component({
  name: "NewTicket",
  props: Schema.Struct({ route: StaffRoute.subset(["NewTicket"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    departments: { query: ListDepartments, args: () => ({}) },
    canned: { query: ListCannedReplies, args: () => ({}) },
    placeholders: { query: ListPlaceholders, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: { Opened: ($, { ticket: { id } }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { vocabulary } = words.messages;
      const { newTicket: own, ticket, tickets } = texts.support;
      const canned = Option.getOrElse(AsyncResult.value(h.queries.canned), Array.empty);
      const placeholders = Option.getOrElse(AsyncResult.value(h.queries.placeholders), Array.empty);
      return Page(h, {
        props: { title: texts.titles.NewTicket },
        view: (page) =>
          h.section.class("stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.departments, (departments) => {
              const only = departments.length === 1 ? (departments[0]?.id ?? "") : "";
              const questionsIn = (id: string) => Array.map(askedBy(departments, id), (field) => questionOf(field));
              return OpeningForm(h, {
                props: {
                  success: null,
                  subject: null,
                  initial: {
                    departmentId: only,
                    questions: questionsIn(only),
                    subject: "",
                    message: "",
                    priority: "medium",
                    enclosures: { files: [], limits: visit.site.files.messages },
                    to: toCustomer(h.props.route.search.customer ?? ""),
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Opened({ ticket: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const department = fields.cell("departmentId");
                  const to = fields.cell("to");
                  const customer = to.value._tag === "Customer" ? { ...to, value: to.value } : null;
                  const guest = to.value._tag === "Guest" ? { ...to, value: to.value } : null;
                  return fields.form(
                    fields.select(
                      {
                        path: to.path,
                        value: to.value._tag,
                        set: (tag) => to.set(tag === "Customer" ? toCustomer("") : toGuest(words.house)),
                      },
                      {
                        label: own.whom,
                        options: [
                          { value: "Customer", label: own.customer },
                          { value: "Guest", label: own.guest },
                        ],
                      },
                    ),
                    customer !== null &&
                      ServicesOf(h, {
                        props: { chosen: customer.value.id },
                        view: ({ services }) =>
                          h.div.class("stack").children(
                            CustomerField(h, h.reads, form, Form.at(customer, "id"), { label: ticket.customer }),
                            Array.isReadonlyArrayNonEmpty(services) &&
                              fields.optionalSelect(Form.at(customer, "serviceId"), {
                                label: own.service,
                                none: own.noService,
                                options: serviceChoices(words, services),
                              }),
                          ),
                      }),
                    guest !== null && fields.text(Form.at(guest, "name"), { label: own.name }),
                    guest !== null && fields.text(Form.at(guest, "email"), { label: own.email, type: "email" }),
                    guest !== null &&
                      fields.select(Form.at(guest, "language"), {
                        label: own.language,
                        hint: own.languageHint,
                        options: Array.map(Language.literals, (value) => ({ value, label: endonyms[value] })),
                      }),
                    fields.select(
                      {
                        ...department,
                        // Another department asks other questions.
                        set: (id) => ({ ...form.whole.value, departmentId: id, questions: questionsIn(id) }),
                      },
                      {
                        label: tickets.department,
                        options: Array.map(departments, ({ id, name: called }) => ({
                          value: id,
                          label: words.translate(called),
                        })),
                      },
                    ),
                    fields.text(fields.cell("subject"), { label: tickets.subject }),
                    fields.writing(fields.cell("message"), {
                      label: own.message,
                      rows: 8,
                      isOwn: true,
                      ready: [cannedIn(texts, canned, [words.house]), placeholdersIn(words, texts, placeholders)],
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
                      options: Array.map(Priority.literals, (value) => ({ value, label: vocabulary.priority[value] })),
                    }),
                    fields.submit(own.send),
                  );
                },
              });
            }),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListDepartments.layer,
      ListCannedReplies.layer,
      ListPlaceholders.layer,
      ListCustomerServices.layer,
      customerQueries,
      OpenTicketFor.layer,
      OpenTicketForGuest.layer,
    ]),
  );
