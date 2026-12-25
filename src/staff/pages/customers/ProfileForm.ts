/** The form for one part of what is written down about a customer. It sends nothing but that part. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { QuestionFields } from "#components/CustomFields";
import { ReceivingFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { shared } from "#components/SharedClient";
import { Words } from "#components/Words";
import { CustomerFacts, CustomerView } from "#domain/Accounts";
import { EmailChange } from "#domain/Credentials";
import { questionsOf } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { reachable } from "#domain/Phone";
import { withAnswers, withQuestions } from "#domain/Questions";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { ProfilePart, StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListGroups } from "./Groups.ts";
import { AddressInputs, BillingInputs, CommunicationInputs, ContactInputs } from "./ProfileInputs.ts";

class ListGateways extends UiHttpApi.QueryService<ListGateways>()("staff/ListOpenGateways", {
  ...queries,
  ...shared,
  group: "gateways",
  endpoint: "list",
}) {}
class EditCustomer extends UiHttpApi.CommandService<EditCustomer>()("staff/EditCustomer", {
  ...commands,
  group: "customers",
  endpoint: "edit",
}) {}

class ChangeEmail extends UiHttpApi.CommandService<ChangeEmail>()("staff/ChangeCustomerEmail", {
  ...commands,
  group: "customers",
  endpoint: "changeEmail",
}) {}

/** What it takes to change a part. Whoever reads the mails of an account can get into it. */
export const needOf = (part: ProfilePart) => (part === "email" ? "customers.access" : "customers.change");

/** Some of what is written down about a customer. */
const factsOf = <const Names extends ReadonlyArray<keyof typeof CustomerFacts.fields>>(names: Names) =>
  Schema.Struct(Struct.pick(CustomerFacts.fields, names));

const Contact = reachable(factsOf(["name", "company", "phone", "address"]));
const Address = reachable(factsOf(["address"]));
const Billing = factsOf(["taxId", "currency", "groupId", "gateway"]);
const Receiving = factsOf(["receiving"]);
const Communication = factsOf(["language", "timeZone", "marketing", "entryLinks"]);

const ContactForm = Form.about("ContactForm", CustomerId, {
  input: Contact,
  command: EditCustomer,
  // The address only says how a number is meant that is written without its calling code.
  args: ({ company, name, phone }, id) => ({ params: { id }, payload: { company, name, phone } }),
});
const EmailForm = Form.about("EmailForm", CustomerId, {
  input: EmailChange,
  command: ChangeEmail,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "customers.access",
});
const AddressForm = Form.about("AddressForm", CustomerId, {
  input: Address,
  command: EditCustomer,
  args: (payload, id) => ({ params: { id }, payload }),
});
const BillingForm = Form.about("BillingForm", CustomerId, {
  input: Billing,
  command: EditCustomer,
  args: (payload, id) => ({ params: { id }, payload }),
});
const ReceivingForm = Form.about("ReceivingForm", CustomerId, {
  input: Receiving,
  command: EditCustomer,
  args: (payload, id) => ({ params: { id }, payload }),
});
const CommunicationForm = Form.about("CommunicationForm", CustomerId, {
  input: Communication,
  command: EditCustomer,
  args: (payload, id) => ({ params: { id }, payload }),
});
const QuestionsForm = Form.about("QuestionsForm", CustomerId, {
  input: withQuestions({}),
  command: EditCustomer,
  args: (values, id) => ({ params: { id }, payload: withAnswers(values) }),
});

const Events = UiSchema.TaggedEnum({ Saved: {} });

export const ProfileForm = Html.component({
  name: "ProfileForm",
  props: Schema.Struct({ part: ProfilePart, customer: CustomerView }),
  model: Schema.Null,
  message: Events,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    groups: { query: ListGroups, args: ({ props }) => (props.part === "billing" ? {} : undefined) },
    gateways: { query: ListGateways, args: ({ props }) => (props.part === "billing" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: ($, message) => $.emit(message),
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, entrance } = words.messages;
      const own = texts.customers.fields;
      const { customer, part } = h.props;
      const { gateways, groups } = h.queries;
      const about = { subject: customer.id };
      const back = StaffRoute.CustomerProfile.href({ params: { id: customer.id } });
      const saved = { Sent: () => Events.Saved() };
      const forms = {
        contact: () =>
          ContactForm(h, {
            props: { ...about, initial: Form.filled(Contact)(customer) },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(ContactInputs(h, h.reads, fields, form.whole), fields.finish(common.save, back));
            },
          }),
        email: () =>
          EmailForm(h, {
            props: { ...about, success: texts.customers.email.done, initial: { email: customer.email } },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), {
                  label: entrance.signIn.email,
                  hint: texts.customers.email.hint,
                  type: "email",
                }),
                fields.finish(texts.customers.email.save, back),
              );
            },
          }),
        address: () =>
          AddressForm(h, {
            props: { ...about, initial: Form.filled(Address)(customer) },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(AddressInputs(h, h.reads, fields, form.whole), fields.finish(common.save, back));
            },
          }),
        billing: () =>
          BillingForm(h, {
            props: { ...about, initial: Form.filled(Billing)(customer) },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { value } = form.whole;
              const profile = { ...form.whole, set: (some: Partial<typeof value>) => ({ ...value, ...some }) };
              return fields.form(
                BillingInputs(h, h.reads, fields, profile),
                Loaded(h, words, groups, (all) =>
                  fields.optionalSelect(fields.cell("groupId"), {
                    label: own.group,
                    options: Array.map(all, ({ id, name }) => ({ value: id, label: name })),
                  }),
                ),
                Loaded(h, words, gateways, (open) =>
                  fields.optionalSelect(fields.cell("gateway"), {
                    label: own.gateway,
                    options: Array.map(open, ({ gateway }) => ({
                      value: gateway,
                      label: moduleName(gateway, words.naming),
                    })),
                  }),
                ),
                fields.finish(common.save, back),
              );
            },
          }),
        einvoices: () =>
          ReceivingForm(h, {
            props: { ...about, initial: Form.filled(Receiving)(customer) },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                ReceivingFields(
                  h,
                  words,
                  fields,
                  fields.cell("receiving"),
                  visit.site.einvoices,
                  customer.address?.country,
                ),
                fields.finish(common.save, back),
              );
            },
          }),
        communication: () =>
          CommunicationForm(h, {
            props: { ...about, initial: Form.filled(Communication)(customer) },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { value } = form.whole;
              const profile = { ...form.whole, set: (some: Partial<typeof value>) => ({ ...value, ...some }) };
              return fields.form(
                CommunicationInputs(h, h.reads, fields, profile),
                fields.checkbox(fields.cell("entryLinks"), { label: own.entryLinks }),
                fields.finish(common.save, back),
              );
            },
          }),
        questions: () =>
          QuestionsForm(h, {
            props: { ...about, initial: { questions: questionsOf(customer.fields) } },
            onEmit: saved,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                ...QuestionFields(h, words, fields, fields.cell("questions"), customer.fields),
                fields.finish(common.save, back),
              );
            },
          }),
      };
      return forms[part]();
    },
  })
  .pipe(Component.provide([ListGroups.layer, ListGateways.layer, EditCustomer.layer, ChangeEmail.layer]));
