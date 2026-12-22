/** The form that invoices at once what is due for a customer, and asks whether the invoices are mailed. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Words } from "#components/Words";
import { CustomerId } from "#domain/Ids";
import { DueInvoicing } from "#domain/Invoices";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class InvoiceDue extends UiHttpApi.CommandService<InvoiceDue>()("staff/InvoiceDue", {
  ...commands,
  group: "staffBilling",
  endpoint: "invoiceDue",
}) {}

const DueForm = Form.about("InvoiceDueForm", CustomerId, {
  input: DueInvoicing,
  command: InvoiceDue,
  needs: "billing.change",
  args: (payload, id) => ({ params: { id }, payload }),
  isOnceOnly: true,
});

const Message = UiSchema.TaggedEnum({ Invoiced: {} });

const { Invoices: address } = Router.navigable(StaffRoute);

export const DueInvoices = Html.component({
  name: "DueInvoices",
  props: Schema.Struct({ id: CustomerId }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: {
      Invoiced: ($) => $.run(address.push({ search: { customerId: $.props.id } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, words } = h.reads;
      const own = texts.billing.ahead;
      const { id } = h.props;
      return DueForm(h, {
        props: { subject: id, initial: { notify: true }, success: null },
        onEmit: { Sent: () => Message.Invoiced() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          return fields.form(
            h.p(own.dueHint),
            fields.checkbox(fields.cell("notify"), { label: own.dueNotify }),
            fields.finish(own.due, StaffRoute.Customer.href({ params: { id } })),
          );
        },
      });
    },
  })
  .pipe(Component.provide(InvoiceDue.layer));
