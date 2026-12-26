/** Changes a billable item for the invoices that follow. Those that it was on stay as they are. */
import { Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { BillableEdit, BillableView } from "#domain/Billables";
import { BillableId } from "#domain/Ids";

import { commands } from "../../Client.ts";
import { ListProductOffers } from "../../ProductField.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { BillableFields } from "./BillableFields.ts";
import { GetBillablePayer } from "./BillablePayer.ts";

class ChangeBillable extends UiHttpApi.CommandService<ChangeBillable>()("staff/EditBillable", {
  ...commands,
  group: "staffBilling",
  endpoint: "editBillable",
}) {}

const EditForm = Form.about("BillableForm", BillableId, {
  input: BillableEdit,
  command: ChangeBillable,
  args: (payload, id) => ({ params: { id }, payload }),
});
const filled = Form.filled(BillableEdit);

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Saved: {} });

export const EditBillable = Html.component({
  name: "EditBillable",
  props: Schema.Struct({ billable: BillableView }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: {
    payer: { query: GetBillablePayer, args: ({ props }) => ({ params: { id: props.billable.customer.id } }) },
  },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Saved()) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { customer, id, plan, ...billable } = h.props.billable;
      const before = filled({ ...Struct.pick(billable, ["description", "note", "taxable", "worth"]), plan });
      return Loaded(h, words, h.queries.payer, (payer) =>
        EditForm(h, {
          props: { subject: id, initial: before },
          onEmit: { Sent: () => Message.Sent() },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              Facts(h, [[texts.titles.Customer, customer.name]]),
              BillableFields(
                h,
                { texts, words },
                form,
                {
                  description: fields.cell("description"),
                  worth: fields.cell("worth"),
                  taxable: fields.cell("taxable"),
                  plan: fields.cell("plan"),
                  note: fields.cell("note"),
                },
                {
                  payer,
                  before,
                  // Only what is over already can stay so. Whoever wants an end of the rest stops it.
                  kinds: ["Held", "NextInvoice", "On", "Every", ...(plan === null ? ["Over" as const] : [])],
                  take: (values) => ({ ...form.whole.value, ...values }),
                },
              ),
              fields.finish(words.messages.common.save, StaffRoute.Billable.href({ params: { id } })),
            );
          },
        }),
      );
    },
  })
  .pipe(Component.provide([GetBillablePayer.layer, ChangeBillable.layer, ListProductOffers.layer]));
