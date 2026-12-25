/** The forms in front of an order: how it is accepted or refused, its label, and who has brought it. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Attribution, Labelling, Refusal, StaffOrderView } from "#domain/Orders";
import { isLiveService } from "#domain/Vocabulary";
import { paymentName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { OrderForm } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Accepting } from "./Accepting.ts";
import { ListLabels } from "./Labels.ts";
import { firstRefusal, RefusalEffects, refusalFields, refusalIn } from "./Refusing.ts";

class RefuseOrder extends UiHttpApi.CommandService<RefuseOrder>()("staff/RefuseOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "refuse",
}) {}
class LabelOrder extends UiHttpApi.CommandService<LabelOrder>()("staff/LabelOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "label",
}) {}
class AttributeOrder extends UiHttpApi.CommandService<AttributeOrder>()("staff/AttributeOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "attribute",
}) {}

const RefuseForm = Form.about("RefuseForm", OrderId, {
  input: Refusal,
  command: RefuseOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const LabelForm = Form.about("LabelForm", OrderId, {
  input: Labelling,
  command: LabelOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const AffiliateForm = Form.about("AffiliateForm", OrderId, {
  input: Attribution,
  command: AttributeOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

/** How the work on an order ended. */
export const Ending = Schema.Struct({
  deed: Schema.Literals(["accepted", "cancelled", "fraud"]),
  /** Whether nothing has begun with it that would go on, so that it can be taken back. */
  isUndoable: Schema.Boolean,
});

const Message = UiSchema.TaggedEnum({ Ended: Ending.fields, Finished: {} });
const Events = UiSchema.TaggedEnum({
  Ended: Ending.fields,
  /** Something about the order was changed, and it stays where it is. */
  Finished: {},
});

export const OrderForms = Html.component({
  name: "OrderForms",
  props: Schema.Struct({
    order: StaffOrderView,
    form: OrderForm,
    /** Where the order is without the form. */
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    labels: { query: ListLabels, args: ({ props: { form } }) => (form === "label" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: {
      Ended: ($, ending) => $.emit(Events.Ended(ending)),
      Finished: ($) => $.emit(Events.Finished()),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common } = words.messages;
      const { sales, titles } = texts;
      const { order: own } = sales;
      const { back, form: open, order } = h.props;
      const { email, id } = order;
      const onEmit = { Sent: () => Message.Finished() };

      const refusing = () => {
        const { payment } = order;
        const paid =
          payment === null || !visit.may("billing.refunds")
            ? null
            : {
                label: own.money.paid(words.format.money(payment.amount)),
                hint: payment.returnable.amount < payment.amount.amount ? own.money.hint : undefined,
                provider:
                  payment.returnable.amount === 0 || payment.paidBy === null
                    ? null
                    : own.money.to(paymentName(payment.paidBy, words.naming)),
              };
        return RefuseForm(h, {
          props: { subject: id, success: null, initial: firstRefusal(paid) },
          onEmit: {
            Sent: ({ values: { endsRunning, isMailed, money, reason } }) =>
              Message.Ended({
                deed: reason === "fraud" ? "fraud" : "cancelled",
                // What the customer has read cannot be taken back, and neither can money that went out.
                isUndoable: !endsRunning && !isMailed && money === "keep",
              }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const refusal = Option.getOrNull(refusalIn(form.whole.value));
            return fields.form(
              ...refusalFields(form.whole.value, fields, words, texts, paid),
              Array.some(order.services, ({ status }) => isLiveService(status)) &&
                visit.may("services.commands") &&
                fields.checkbox(fields.cell("endsRunning"), { label: own.endsRunning, hint: own.endsRunningHint }),
              refusal !== null && RefusalEffects(h, { props: { orders: [id], refusal, email } }),
              fields.finish(order.status === "pending" ? own.refuse : own.cancel, back, "bad"),
            );
          },
        });
      };

      const labelling = () =>
        Loaded(h, words, h.queries.labels, (labels) =>
          LabelForm(h, {
            props: { subject: id, initial: { labelId: order.label?.id ?? null } },
            onEmit,
            view: (form) => {
              const fields = Fields.of(h, words, form);
              return fields.form(
                fields.optionalSelect(fields.cell("labelId"), {
                  label: own.label,
                  options: Array.map(
                    Array.filter(labels, ({ status }) => status === order.status),
                    ({ id: value, name: label }) => ({ value, label }),
                  ),
                }),
                fields.finish(common.save, back),
              );
            },
          }),
        );

      const attributing = () =>
        AffiliateForm(h, {
          props: { subject: id, initial: { customerId: order.affiliate?.id ?? null } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const { path, set, value } = fields.cell("customerId");
            return fields.form(
              CustomerField(
                h,
                { texts, words },
                form,
                { path, value: value ?? "", set: (chosen) => set(chosen === "" ? null : chosen) },
                { label: titles.Affiliate, hint: own.affiliateHint },
              ),
              fields.finish(common.save, back),
            );
          },
        });

      return {
        accept: () =>
          Accepting(h, {
            props: { order, back },
            onEmit: { Accepted: ({ isUndoable }) => Message.Ended({ deed: "accepted", isUndoable }) },
          }),
        refuse: refusing,
        label: labelling,
        affiliate: attributing,
      }[open]();
    },
  })
  .pipe(
    Component.provide([customerQueries, ListLabels.layer, RefuseOrder.layer, LabelOrder.layer, AttributeOrder.layer]),
  );
