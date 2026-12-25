/** What staff do with several orders of the list at once. */
import { Array, Option, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Labelling, OrderLabel, paymentOf, Refusal, StaffOrderEntry } from "#domain/Orders";
import { Refusals } from "#domain/Several";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { firstRefusal, RefusalEffects, refusalFields, refusalIn } from "./Refusing.ts";

class Accept extends UiHttpApi.CommandService<Accept>()("staff/AcceptOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "acceptSeveral",
}) {}
class Refuse extends UiHttpApi.CommandService<Refuse>()("staff/RefuseOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "refuseSeveral",
}) {}
class Remove extends UiHttpApi.CommandService<Remove>()("staff/RemoveOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "removeSeveral",
}) {}
class Label extends UiHttpApi.CommandService<Label>()("staff/LabelOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "labelSeveral",
}) {}

const Orders = Schema.Array(OrderId);
type Orders = typeof Orders.Type;
const needs = "orders.change";

const Deeds = More.make("OrdersDeeds", Orders, {
  accept: More.doing({ command: Accept, needs, args: (orders: Orders) => ({ payload: { orders } }) }),
  remove: More.doing({ command: Remove, needs: "orders.delete", args: (orders: Orders) => ({ payload: { orders } }) }),
});

const LabelForm = Form.about("LabelOrdersForm", Orders, {
  input: Labelling,
  command: Label,
  args: (labelling, orders) => ({ payload: { orders, ...labelling } }),
});

const RefuseForm = Form.about("RefuseOrdersForm", Orders, {
  input: Refusal,
  command: Refuse,
  args: (refusal, orders) => ({ payload: { orders, ...refusal } }),
});

const Refused = { refused: Refusals(Schema.String) };
const Message = UiSchema.TaggedEnum({ Done: Refused, Sent: Refused });

/** What fits none of those that are chosen is not offered. What fits only some is done to these, and says why not to the others. */
export const OrdersActions = Html.component({
  name: "OrdersActions",
  props: Schema.Struct({
    route: StaffRoute.subset(["Orders"]),
    chosen: Schema.NonEmptyArray(StaffOrderEntry),
    labels: Schema.Array(OrderLabel),
  }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: {
      Done: ($, { refused }) => $.send(Several.Chosen, Several.Worked({ refused })),
      Sent: ($, { refused }) =>
        $.run(Close.make({ name: "form" }).pipe(Command.asNoop)).send(Several.Chosen, Several.Worked({ refused })),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { sales } = texts;
      const { deeds, giveLabel, noLabel, refuse, remove, removeHint } = sales.orders;
      const { chosen, labels, route } = h.props;
      const subject = Array.map(chosen, Struct.get("id"));
      const isAny = (...statuses: ReadonlyArray<StaffOrderEntry["status"]>) =>
        Array.some(chosen, ({ status }) => Array.contains(statuses, status));
      const fitting = Array.filter(labels, ({ status }) => isAny(status));
      const mayLabel =
        visit.may(needs) &&
        (Array.isReadonlyArrayNonEmpty(fitting) || Array.some(chosen, ({ label }) => label !== null));
      const mayRefuse = visit.may(needs) && isAny("pending", "active");
      const back = StaffRoute.Orders.href({ search: Struct.omit(route.search, ["form"]) });
      const at = (form: "labellings" | "refusals") => StaffRoute.Orders.href({ search: { ...route.search, form } });

      const labelling = () =>
        LabelForm(h, {
          props: { subject, initial: { labelId: fitting[0]?.id ?? null }, success: null },
          onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            return fields.form(
              fields.optionalSelect(fields.cell("labelId"), {
                label: sales.order.label,
                isDemanded: true,
                none: noLabel,
                options: Array.map(fitting, ({ id, name }) => ({ value: id, label: name })),
              }),
              fields.finish(words.messages.common.save, back),
            );
          },
        });
      const refusing = () => {
        const { hint, several } = sales.order.money;
        const paid =
          visit.may("billing.refunds") && Array.some(chosen, (order) => paymentOf(order) === "paid")
            ? { label: several.paid, hint, provider: several.provider }
            : null;
        return RefuseForm(h, {
          props: { subject, initial: firstRefusal(paid), success: null },
          onEmit: { Sent: ({ result }) => Message.Sent({ refused: result }) },
          view: (form) => {
            const fields = Fields.of(h, words, form);
            const refusal = Option.getOrNull(refusalIn(form.whole.value));
            const [first, ...others] = chosen;
            return fields.form(
              ...refusalFields(form.whole.value, fields, words, texts, paid),
              refusal !== null &&
                RefusalEffects(h, { props: { orders: [first.id, ...Array.map(others, Struct.get("id"))], refusal } }),
              fields.finish(refuse, back, "bad"),
            );
          },
        });
      };
      const { form: asked } = route.search;
      const front =
        asked === "labellings" && mayLabel
          ? { title: giveLabel, form: labelling() }
          : asked === "refusals" && mayRefuse
            ? { title: refuse, form: refusing() }
            : { title: null, form: null };

      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject,
            entries: More.possible([
              isAny("pending") && { name: "accept", label: deeds.accept, icon: "check" },
              mayRefuse && { label: deeds.refuse, icon: "close", href: at("refusals") },
              mayLabel && { label: giveLabel, icon: "flag", href: at("labellings") },
              visit.sees("WriteMail") && {
                label: sales.writeToCustomers,
                icon: "mail",
                href: StaffRoute.WriteMail.href({ search: { orders: subject } }),
              },
              {
                label: texts.reports.exports.export,
                icon: "download",
                isFile: true,
                href: addressIn(visit.site, addresses.staffOrders.file({ query: { orders: subject } })),
              },
              isAny("cancelled", "fraud") && {
                name: "remove",
                label: deeds.remove,
                icon: "delete",
                isBad: true,
                doubt: { question: remove, consequence: removeHint },
              },
            ]),
            shown: 4,
          },
          onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
        }),
        Front(h, { props: { name: "form", title: front.title }, slots: { form: front.form } }),
      );
    },
  })
  .pipe(Component.provide([Accept.layer, Refuse.layer, Remove.layer, Label.layer, Close.layer]));
