/** The forms in front of an order: how it is accepted or refused, its label, and who has brought it. */
import { Array, Option, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Acceptance, Attribution, Labelling, Refusal, StaffOrderView } from "#domain/Orders";
import type { ServicePlaces } from "#domain/Services";
import { isLiveService } from "#domain/Vocabulary";
import { paymentName, registrarChoices } from "#localization/Cells";

import { commands } from "../../Client.ts";
import { CustomerField, customerQueries } from "../../CustomerField.ts";
import { serviceTitle } from "../../Links.ts";
import { OrderForm } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ListLabels } from "./Labels.ts";
import { domainFate, serviceFate } from "./OrderParts.ts";
import { firstRefusal, RefusalEffects, refusalFields, refusalIn } from "./Refusing.ts";
import { ListPlaces } from "./ServiceFields.ts";

export class AcceptOrder extends UiHttpApi.CommandService<AcceptOrder>()("staff/AcceptOrder", {
  ...commands,
  group: "staffOrders",
  endpoint: "accept",
}) {}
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

const AcceptForm = Form.about("AcceptForm", OrderId, {
  input: Acceptance,
  command: AcceptOrder,
  args: (payload, id) => ({ params: { id }, payload }),
});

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

/** What waits, by the ID that stands in the form. What does not wait any more has left it. */
const known = <A extends { readonly id: string }>(all: ReadonlyArray<A>, wanted: string) =>
  Option.toArray(Array.findFirst(all, ({ id }) => id === wanted));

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
    places: { query: ListPlaces, args: ({ props: { form } }) => (form === "accept" ? {} : undefined) },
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
      const { domain, domains, order: own, service } = sales;
      const { back, form: open, order } = h.props;
      const { email, id, waiting } = order;
      const onEmit = { Sent: () => Message.Finished() };

      const accepting = (places: ServicePlaces) =>
        AcceptForm(h, {
          props: {
            subject: id,
            success: null,
            initial: {
              services: Array.map(waiting.services, ({ server, username, waitsFor, ...each }) => ({
                id: each.id,
                isSetUp: waitsFor === "acceptance",
                isWelcomed: true,
                serverId: server?.id ?? null,
                username,
              })),
              domains: Array.map(waiting.domains, ({ registrar, waitsFor, ...each }) => ({
                id: each.id,
                isOrdered: waitsFor === "acceptance",
                registrar,
              })),
            },
          },
          onEmit: {
            Sent: ({ values }) =>
              Message.Ended({
                deed: "accepted",
                isUndoable:
                  !Array.some(values.services, Struct.get("isSetUp")) &&
                  !Array.some(values.domains, Struct.get("isOrdered")),
              }),
          },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              ...Array.flatMap(Form.entriesOf(fields.cell("services")), (cell) =>
                Array.map(known(waiting.services, cell.value.id), (each) => {
                  const { isSetUp, isWelcomed, serverId } = cell.value;
                  const chosen = Array.findFirst(places.servers, (server) => server.id === serverId);
                  const fate = serviceFate(h.reads, each, {
                    isSetUp,
                    email: isWelcomed ? email : null,
                    server: Option.getOrElse(chosen, () => each.next)?.name ?? null,
                  });
                  return fields.group(
                    cell.path,
                    { label: serviceTitle(words, texts, each) },
                    fields.checkbox(Form.at(cell, "isSetUp"), { label: service.create }),
                    isSetUp && fields.checkbox(Form.at(cell, "isWelcomed"), { label: own.welcome }),
                    h.p.attr("aria-live", "polite").children(fate),
                    // Without a panel there is nowhere that it could be.
                    each.panel !== null &&
                      Unfold(
                        h,
                        own.account,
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
                      ),
                  );
                }),
              ),
              ...Array.flatMap(Form.entriesOf(fields.cell("domains")), (cell) =>
                Array.map(known(waiting.domains, cell.value.id), (each) =>
                  fields.group(
                    cell.path,
                    { label: words.format.host(each.name) },
                    fields.checkbox(Form.at(cell, "isOrdered"), { label: domain[each.kind] }),
                    h.p.attr("aria-live", "polite").children(domainFate(h.reads, each, cell.value)),
                    fields.optionalSelect(Form.at(cell, "registrar"), {
                      label: domains.registrar,
                      none: domain.byHand,
                      options: registrarChoices(words.naming),
                    }),
                  ),
                ),
              ),
              fields.finish(own.accept, back),
            );
          },
        });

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
        accept: () => Loaded(h, words, h.queries.places, accepting),
        refuse: refusing,
        label: labelling,
        affiliate: attributing,
      }[open]();
    },
  })
  .pipe(
    Component.provide([
      customerQueries,
      ListPlaces.layer,
      ListLabels.layer,
      AcceptOrder.layer,
      RefuseOrder.layer,
      LabelOrder.layer,
      AttributeOrder.layer,
    ]),
  );
