/** The form that erases a customer. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { AccountErasure } from "#domain/Accounts";
import { CustomerId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class EraseCustomer extends UiHttpApi.CommandService<EraseCustomer>()("staff/EraseCustomer", {
  ...commands,
  group: "customers",
  endpoint: "erase",
}) {}

const EraseForm = Form.about("EraseCustomerForm", CustomerId, {
  input: AccountErasure,
  command: EraseCustomer,
  needs: "customers.delete",
  args: (payload, id) => ({ params: { id }, payload }),
  backTo: () => StaffRoute.Customers.href(),
  isOnceOnly: true,
});

export const Erasing = Html.component({
  name: "Erasing",
  props: Schema.Struct({ id: CustomerId }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { id } = h.props;
      const own = texts.customers.erase;
      return EraseForm(h, {
        props: { subject: id, initial: { withUsers: false }, success: own.done },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            h.p.class("notice notice-bad").attr("role", "alert").children(own.goes),
            h.p(own.stays),
            fields.checkbox(fields.cell("withUsers"), { label: own.withUsers }),
            fields.finish(own.submit, StaffRoute.Customer.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(EraseCustomer.layer));
