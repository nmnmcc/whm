/** What staff do with several orders of the list at once. */
import { Array, Schema, Struct } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Close, Front } from "#components/Front";
import * as More from "#components/More";
import * as Several from "#components/Several";
import { Words } from "#components/Words";
import { OrderId } from "#domain/Ids";
import { Labelling, OrderLabel, StaffOrderEntry, type WithdrawnStatus } from "#domain/Orders";
import { Refusals } from "#domain/Several";
import { addressIn } from "#domain/Site";

import { addresses, commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class Accept extends UiHttpApi.CommandService<Accept>()("staff/AcceptOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "acceptSeveral",
}) {}
class Withdraw extends UiHttpApi.CommandService<Withdraw>()("staff/WithdrawOrders", {
  ...commands,
  group: "staffOrders",
  endpoint: "withdrawSeveral",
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

const withdrawing = (as: WithdrawnStatus) =>
  More.doing({ command: Withdraw, needs, args: (orders: Orders) => ({ payload: { orders, as, endsRunning: false } }) });

const Deeds = More.make("OrdersDeeds", Orders, {
  accept: More.doing({ command: Accept, needs, args: (orders: Orders) => ({ payload: { orders } }) }),
  cancel: withdrawing("cancelled"),
  reject: withdrawing("fraud"),
  remove: More.doing({ command: Remove, needs: "orders.delete", args: (orders: Orders) => ({ payload: { orders } }) }),
});

const LabelForm = Form.about("LabelOrdersForm", Orders, {
  input: Labelling,
  command: Label,
  args: (labelling, orders) => ({ payload: { orders, ...labelling } }),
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
      const { deeds, giveLabel, noLabel, questions, removeHint, withdrawHint } = sales.orders;
      const { chosen, labels, route } = h.props;
      const subject = Array.map(chosen, Struct.get("id"));
      const isAny = (...statuses: ReadonlyArray<StaffOrderEntry["status"]>) =>
        Array.some(chosen, ({ status }) => Array.contains(statuses, status));
      const fitting = Array.filter(labels, ({ status }) => isAny(status));
      const mayLabel =
        visit.may(needs) &&
        (Array.isReadonlyArrayNonEmpty(fitting) || Array.some(chosen, ({ label }) => label !== null));
      const isOpen = mayLabel && route.search.form === "labels";

      return h.div.class("as-is").children(
        Deeds(h, {
          props: {
            subject,
            entries: More.possible([
              isAny("pending") && { name: "accept", label: deeds.accept, icon: "check" },
              isAny("pending", "active") && {
                name: "cancel",
                label: deeds.cancelled,
                icon: "close",
                doubt: { question: questions.cancelled, consequence: withdrawHint },
              },
              mayLabel && {
                label: giveLabel,
                icon: "flag",
                href: StaffRoute.Orders.href({ search: { ...route.search, form: "labels" } }),
              },
              visit.sees("Mailings") && {
                label: sales.writeToCustomers,
                icon: "mail",
                href: StaffRoute.Mailings.href({ search: { orders: subject } }),
              },
              isAny("pending", "active") && {
                name: "reject",
                label: deeds.fraud,
                icon: "shield",
                isBad: true,
                doubt: { question: questions.fraud, consequence: withdrawHint },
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
                doubt: { question: questions.remove, consequence: removeHint },
              },
            ]),
            shown: 4,
          },
          onEmit: { Done: ({ refused }) => Message.Done({ refused }) },
        }),
        Front(h, {
          props: { name: "form", title: isOpen ? giveLabel : null },
          slots: {
            form: isOpen
              ? LabelForm(h, {
                  props: {
                    subject,
                    initial: { labelId: fitting[0]?.id ?? null },
                    success: null,
                  },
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
                      fields.finish(
                        words.messages.common.save,
                        StaffRoute.Orders.href({ search: Struct.omit(route.search, ["form"]) }),
                      ),
                    );
                  },
                })
              : null,
          },
        }),
      );
    },
  })
  .pipe(Component.provide([Accept.layer, Withdraw.layer, Remove.layer, Label.layer, Close.layer]));
