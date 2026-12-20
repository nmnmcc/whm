/** The forms about one order: how it is accepted or withdrawn, its own status, and who has brought it. */
import { Array, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { OrderId, OrderLabelId } from "#domain/Ids";
import { RegistrarName } from "#domain/Modules";
import { Acceptance, Attribution, Reimbursement, StaffOrderView, Withdrawal, WithdrawnStatus } from "#domain/Orders";
import type { ServicePlaces } from "#domain/Services";
import { isLiveService } from "#domain/Vocabulary";
import { moduleName } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { serviceTitle } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListLabels } from "./Labels.ts";
import { ListPlaces } from "./ServiceForms.ts";

class AcceptOrder extends UiHttpApi.CommandService<AcceptOrder>()("staff/AcceptOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "accept",
}) {}
class WithdrawOrder extends UiHttpApi.CommandService<WithdrawOrder>()("staff/WithdrawOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "withdraw",
}) {}
class RefundOrder extends UiHttpApi.CommandService<RefundOrder>()("staff/RefundOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "refund",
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

const AcceptForm = Form.about("AcceptForm", OrderId, {
  input: Acceptance,
  command: AcceptOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Ending = Schema.Struct({
  ...Withdrawal.fields,
  /** What becomes of what was paid. */
  money: Schema.Literals(["keep", ...Reimbursement.fields.way.literals]),
});

const End: Form.Sender<
  { readonly id: OrderId; readonly ending: typeof Ending.Type },
  void,
  RefundOrder | WithdrawOrder
> = {
  success: WithdrawOrder.success,
  make: ({ ending: { money: way, ...withdrawal }, id }) =>
    way === "keep"
      ? WithdrawOrder.make({ params: { id }, payload: withdrawal })
      : RefundOrder.make({ params: { id }, payload: { ...withdrawal, way } }),
};

const WithdrawForm = Form.about("WithdrawForm", OrderId, {
  input: Ending,
  command: End,
  args: (ending, id) => ({ id, ending }),
});

const LabelForm = Form.about("LabelForm", OrderId, {
  input: Schema.Struct({ labelId: Schema.NullOr(OrderLabelId) }),
  command: LabelOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const AffiliateForm = Form.about("AffiliateForm", OrderId, {
  input: Attribution,
  command: AttributeOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

const Message = UiSchema.TaggedEnum({ Finished: {} });
const Events = UiSchema.TaggedEnum({ Finished: {} });

export const OrderForms = Html.component({
  name: "OrderForms",
  props: Schema.Struct({
    order: StaffOrderView,
    form: Schema.Literals(["accept", "withdraw", "label", "affiliate"]),
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    places: { query: ListPlaces, args: ({ props: { form } }) => (form === "accept" ? {} : undefined) },
    labels: { query: ListLabels, args: ({ props: { form } }) => (form === "label" ? {} : undefined) },
  },
})
  .make({
    init: () => null,
    update: { Finished: ($) => $.emit(Events.Finished()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { common, vocabulary } = words.messages;
      const { sales, titles } = texts;
      const { domain, domains, order: own, service } = sales;
      const { form: open, order } = h.props;
      const { id, waiting } = order;
      const back = StaffRoute.Order.href({ params: { id } });
      const onEmit = { Sent: () => Message.Finished() };

      const accepting = (places: ServicePlaces) =>
        AcceptForm(h, {
          props: {
            subject: id,
            initial: {
              services: Array.map(waiting.services, ({ isDue, serverId, username, ...each }) => ({
                id: each.id,
                isSetUp: isDue,
                isWelcomed: true,
                serverId,
                username,
              })),
              domains: Array.map(waiting.domains, ({ isDue, registrar, ...each }) => ({
                id: each.id,
                isOrdered: isDue,
                registrar,
              })),
            },
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              (Array.isReadonlyArrayNonEmpty(waiting.services) || Array.isReadonlyArrayNonEmpty(waiting.domains)) &&
                h.p(own.acceptHint),
              ...Array.zipWith(Form.entriesOf(fields.cell("services")), waiting.services, (cell, each) =>
                h.fieldset
                  .key(each.id)
                  .class("field")
                  .children(
                    h.legend(serviceTitle(words, texts, each)),
                    fields.checkbox(Form.at(cell, "isSetUp"), { label: service.create }),
                    fields.checkbox(Form.at(cell, "isWelcomed"), { label: own.welcome }),
                    // Without a panel there is nowhere that it could be.
                    ...(each.panel === null
                      ? []
                      : [
                          fields.optionalSelect(Form.at(cell, "serverId"), {
                            label: titles.Server,
                            none: own.anyServer,
                            options: Array.map(
                              Array.filter(places.servers, ({ module }) => module === each.panel),
                              ({ id: value, name: label }) => ({ value, label }),
                            ),
                          }),
                          fields.text(Form.at(cell, "username"), { label: sales.username, hint: own.madeUp }),
                          fields.secret(Form.at(cell, "password"), {
                            label: service.storedPassword,
                            hint: own.madeUp,
                            isStored: false,
                          }),
                        ]),
                  ),
              ),
              ...Array.zipWith(
                Form.entriesOf(fields.cell("domains")),
                waiting.domains,
                (cell, { id: key, kind, name }) =>
                  h.fieldset
                    .key(key)
                    .class("field")
                    .children(
                      h.legend(words.format.host(name)),
                      fields.checkbox(Form.at(cell, "isOrdered"), { label: domain[kind] }),
                      fields.optionalSelect(Form.at(cell, "registrar"), {
                        label: domains.registrar,
                        none: domain.byHand,
                        options: Array.map(RegistrarName.literals, (value) => ({
                          value,
                          label: moduleName(value, words.messages),
                        })),
                      }),
                    ),
              ),
              fields.submit(own.accept),
            );
          },
        });

      const withdrawing = () => {
        const isPaid = order.invoice?.status === "paid";
        return WithdrawForm(h, {
          props: { subject: id, initial: { as: "cancelled", endsRunning: false, money: "keep" } },
          onEmit,
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              h.p(own.withdrawHint),
              fields.select(fields.cell("as"), {
                label: sales.state,
                options: Array.map(WithdrawnStatus.literals, (value) => ({
                  value,
                  label: vocabulary.orderStatus[value],
                })),
              }),
              Array.some(order.services, ({ status }) => isLiveService(status)) &&
                fields.checkbox(fields.cell("endsRunning"), { label: own.endsRunning, hint: own.endsRunningHint }),
              isPaid &&
                visit.may("billing.refunds") &&
                fields.select(fields.cell("money"), {
                  label: own.money,
                  hint: own.moneyHint,
                  options: Array.map(Ending.fields.money.literals, (value) => ({ value, label: own.ways[value] })),
                }),
              fields.finish(own.cancel, back),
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
                  hint: own.labelHint,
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

      return h.section.class("card stack").children(
        ...{
          accept: () => [h.h2(own.accept), Loaded(h, words, h.queries.places, accepting)] as const,
          withdraw: () => [h.h2(own.cancel), withdrawing()] as const,
          label: () => [h.h2(own.label), labelling()] as const,
          affiliate: () => [h.h2(titles.Affiliate), attributing()] as const,
        }[open](),
      );
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListPlaces.layer,
      ListLabels.layer,
      AcceptOrder.layer,
      WithdrawOrder.layer,
      RefundOrder.layer,
      LabelOrder.layer,
      AttributeOrder.layer,
    ]),
  );
