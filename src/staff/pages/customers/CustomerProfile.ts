/** What is written down about a customer, and what staff have agreed with them. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { CustomerEdit } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { CustomerPage, GetCustomer } from "./Frame.ts";
import { ListGroups } from "./Groups.ts";
import { ProfileInputs } from "./ProfileInputs.ts";

class EditCustomer extends UiHttpApi.CommandService<EditCustomer>()("staff/EditCustomer", {
  ...commands,
  group: "customers",
  endpoint: "edit",
}) {}

const EditForm = Form.about("EditForm", CustomerId, {
  input: CustomerEdit,
  command: EditCustomer,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(CustomerEdit);

export const CustomerProfile = Html.component({
  name: "CustomerProfile",
  props: Schema.Struct({ route: StaffRoute.subset(["CustomerProfile"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    groups: { query: ListGroups, args: () => ({}) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.customers.fields;
      return CustomerPage(h, h.reads, h.queries.customer, "CustomerProfile", (customer) =>
        EditForm(h, {
          props: { subject: customer.id, initial: filled(customer) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { whole } = form;
            return fields.form(
              ProfileInputs(h, h.reads, fields, {
                ...whole,
                set: (profile) => ({ ...whole.value, ...profile }),
              }),
              Loaded(h, words, h.queries.groups, (groups) =>
                fields.optionalSelect(fields.cell("groupId"), {
                  label: own.group,
                  options: Array.map(groups, ({ id, name }) => ({ value: id, label: name })),
                }),
              ),
              h.fieldset
                .class("stack")
                .children(
                  h.legend.class("hidden").children(own.exempt),
                  fields.checkbox(fields.cell("taxExempt"), { label: own.taxExempt }),
                  fields.checkbox(fields.cell("lateFeeExempt"), { label: own.lateFeeExempt }),
                  fields.checkbox(fields.cell("overdueExempt"), { label: own.overdueExempt }),
                  fields.checkbox(fields.cell("separateInvoices"), { label: own.separateInvoices }),
                  fields.checkbox(fields.cell("separateLines"), { label: own.separateLines }),
                ),
              fields.area(fields.cell("notes"), { label: own.notes, hint: own.notesHint }),
              fields.submit(words.messages.common.save),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetCustomer.layer, ListGroups.layer, EditCustomer.layer]));
