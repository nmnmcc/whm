/** What is written down about a customer, and what staff have agreed with them. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { ReceivingFields } from "#components/Electronic";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { shared } from "#components/SharedClient";
import { Empty } from "#components/Show";
import { Words } from "#components/Words";
import { CustomerEdit, CustomerFacts } from "#domain/Accounts";
import { EmailChange } from "#domain/Credentials";
import { questionsOf, withAnswers, withQuestions } from "#domain/CustomFields";
import { CustomerId } from "#domain/Ids";
import { reachable } from "#domain/Phone";
import { moduleName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { activityText } from "../logs/ActivityText.ts";
import { Days, LogLine } from "../logs/Log.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { ListGroups } from "./Groups.ts";
import { ProfileInputs } from "./ProfileInputs.ts";

class ListGateways extends UiHttpApi.QueryService<ListGateways>()("staff/ListOpenGateways", {
  ...queries,
  ...shared,
  group: "gateways",
  endpoint: "list",
}) {}
class ListConsents extends UiHttpApi.QueryService<ListConsents>()("staff/ListConsents", {
  ...queries,
  group: "customers",
  endpoint: "consents",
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

const EmailForm = Form.about("EmailForm", CustomerId, {
  input: EmailChange,
  command: ChangeEmail,
  args: (payload, id) => ({ params: { id }, payload }),
  needs: "customers.access",
});
const EditForm = Form.about("EditForm", CustomerId, {
  input: reachable(withQuestions(CustomerEdit.to.fields)),
  command: EditCustomer,
  args: (values, id) => ({ params: { id }, payload: withAnswers(values) }),
});
const filled = Form.filled(CustomerFacts);

export const CustomerProfile = Html.component({
  name: "CustomerProfile",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerProfile"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    groups: { query: ListGroups, args: () => ({}) },
    gateways: { query: ListGateways, args: () => ({}) },
    consents: { query: ListConsents, args: ({ props }) => ({ params: props.route.params }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const own = texts.customers.fields;
      const { activities: log } = texts.logs;
      const { actorKind } = words.messages.vocabulary;

      const address = (id: CustomerId, email: string) => {
        const { done, hint, save, title } = texts.customers.email;
        return h.section.class("stack").children(
          h.h2(title),
          EmailForm(h, {
            props: { success: done, subject: id, initial: { email } },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.text(fields.cell("email"), { label: words.messages.entrance.signIn.email, hint, type: "email" }),
                fields.submit(save),
              );
            },
          }),
        );
      };

      const consents = h.section.class("stack").children(
        h.h2(own.consents),
        Loaded(h, words, h.queries.consents, (entries) =>
          Array.isReadonlyArrayNonEmpty(entries)
            ? Days(h, h.reads, entries, ({ activity, actor, createdAt, id, ip, name, program }) =>
                LogLine(h, words, {
                  id,
                  title: activityText(h.reads, activity),
                  about: [name ?? actorKind[actor], program === null ? "" : log.withKey(program), ip],
                  createdAt,
                  icon: "how_to_reg",
                }),
              )
            : Empty(h, { icon: "how_to_reg", text: own.noConsents }),
        ),
      );

      return CustomerPage(h, h.reads, h.queries.customer, "CustomerProfile", (customer) =>
        h.div.class("stack-l stack").children(
          EditForm(h, {
            props: {
              subject: customer.id,
              initial: { ...filled(customer), questions: questionsOf(customer.fields) },
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { whole } = form;
              return fields.form(
                ProfileInputs(
                  h,
                  h.reads,
                  fields,
                  { ...whole, set: (profile) => ({ ...whole.value, ...profile }) },
                  customer.fields,
                ),
                Loaded(h, words, h.queries.groups, (groups) =>
                  fields.optionalSelect(fields.cell("groupId"), {
                    label: own.group,
                    options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                  }),
                ),
                h.fieldset.class("stack").children(
                  h.legend.class("hidden").children(own.exempt),
                  fields.checkbox(fields.cell("taxExempt"), { label: own.taxExempt }),
                  fields.checkbox(fields.cell("lateFeeExempt"), { label: own.lateFeeExempt }),
                  fields.checkbox(fields.cell("overdueExempt"), { label: own.overdueExempt }),
                  fields.checkbox(fields.cell("separateInvoices"), { label: own.separateInvoices }),
                  fields.checkbox(fields.cell("separateLines"), { label: own.separateLines }),
                  fields.checkbox(fields.cell("noticeExempt"), {
                    label: own.noticeExempt,
                    hint: own.noticeExemptHint,
                  }),
                  fields.checkbox(fields.cell("chargeExempt"), { label: own.chargeExempt }),
                  fields.checkbox(fields.cell("staysActive"), { label: own.staysActive }),
                  fields.checkbox(fields.cell("entryLinks"), { label: own.entryLinks, hint: own.entryLinksHint }),
                ),
                Loaded(h, words, h.queries.gateways, (gateways) =>
                  fields.optionalSelect(fields.cell("gateway"), {
                    label: own.gateway,
                    hint: own.gatewayHint,
                    options: Array.map(gateways, ({ gateway: value }) => ({
                      value,
                      label: moduleName(value, words.messages),
                    })),
                  }),
                ),
                fields.group(
                  "receiving",
                  { label: words.messages.common.einvoice.title },
                  ReceivingFields(h, words, fields, fields.cell("receiving"), visit.site.einvoices),
                ),
                fields.submit(words.messages.common.save),
              );
            },
          }),
          visit.may("customers.access") && address(customer.id, customer.email),
          consents,
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      ListConsents.layer,
      ListGateways.layer,
      GetCustomer.layer,
      ListGroups.layer,
      EditCustomer.layer,
      ChangeEmail.layer,
    ]),
  );
