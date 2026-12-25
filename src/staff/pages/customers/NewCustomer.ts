/** An account that staff make for a customer. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { blankAddress } from "#components/Address";
import { QuestionFields } from "#components/CustomFields";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import { questionOf } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { withAnswers } from "#domain/Questions";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AddressInputs, BillingInputs, CommunicationInputs, ContactInputs, StaffProfile } from "./ProfileInputs.ts";

class AddCustomer extends UiHttpApi.CommandService<AddCustomer>()("staff/AddCustomer", {
  ...commands,
  group: "customers",
  endpoint: "add",
}) {}

class ListFields extends UiHttpApi.QueryService<ListFields>()("staff/ListCustomerQuestions", {
  ...queries,
  group: "customers",
  endpoint: "fields",
}) {}

const AddForm = Form.make("AddForm", {
  input: StaffProfile,
  command: AddCustomer,
  args: (values) => ({ payload: withAnswers(values) }),
});

const Message = UiSchema.TaggedEnum({ Added: { id: CustomerId } });

const { Customer: address } = Router.navigable(StaffRoute);

export const NewCustomer = Html.component({
  name: "NewCustomer",
  props: Schema.Struct({ route: StaffRoute.subset(["NewCustomer"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { fields: { query: ListFields, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: { Added: ($, { id }) => $.run(address.push({ params: { id } }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { add } = texts.customers;
      const { currencies, language } = visit.site;
      return Page(h, {
        props: { title: texts.titles.NewCustomer },
        view: (page) =>
          h.section.class("narrow stack").children(
            page.title(h.h1),
            Loaded(h, words, h.queries.fields, (asked) =>
              AddForm(h, {
                props: {
                  subject: null,
                  initial: {
                    questions: Array.map(asked, (field) => questionOf(field)),
                    name: "",
                    company: "",
                    address: blankAddress(visit.reading.region),
                    phone: null,
                    taxId: "",
                    language,
                    timeZone: null,
                    marketing: "none",
                    email: h.props.route.search.email ?? "",
                    currency: Option.match(Array.head(currencies), { onNone: () => "", onSome: ({ code }) => code }),
                  },
                },
                onEmit: { Sent: ({ result }) => Message.Added({ id: result }) },
                view: (form) => {
                  const fields = Fields.of(h, words, form);
                  const { value } = form.whole;
                  const all = { ...form.whole, set: (part: Partial<typeof value>) => ({ ...value, ...part }) };
                  return fields.form(
                    fields.text(fields.cell("email"), { label: words.messages.entrance.signIn.email, type: "email" }),
                    ContactInputs(h, h.reads, fields, all),
                    AddressInputs(h, h.reads, fields, all),
                    BillingInputs(h, h.reads, fields, all),
                    CommunicationInputs(h, h.reads, fields, all),
                    ...QuestionFields(h, words, fields, fields.cell("questions"), asked),
                    fields.finish(add.save, StaffRoute.Customers.href()),
                  );
                },
              }),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide([AddCustomer.layer, ListFields.layer]));
