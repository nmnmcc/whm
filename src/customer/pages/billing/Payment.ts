/**
 * How something is paid, an invoice or several at once: from the credit, with a payment method that is kept, or at a
 * processor.
 */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { Leave } from "#components/Leave";
import { foreign, Prose } from "#components/Prose";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { PayableId, PayMethodId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Checkout, WaysToPay } from "#domain/Payments";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class CheckOut extends UiHttpApi.CommandService<CheckOut>()("customer/CheckOut", {
  ...commands,
  group: "billing",
  endpoint: "checkOut",
  invalidates: () => [],
}) {}
class Pay extends UiHttpApi.CommandService<Pay>()("customer/Pay", {
  ...commands,
  group: "billing",
  endpoint: "pay",
}) {}
class PayFromCredit extends UiHttpApi.CommandService<PayFromCredit>()("customer/PayFromCredit", {
  ...commands,
  group: "billing",
  endpoint: "payFromCredit",
}) {}

const CheckOutButton = Action.make("CheckOutButton", Schema.Struct({ id: PayableId, gateway: GatewayName }), {
  command: CheckOut,
  args: ({ gateway, id }) => ({ params: { id }, payload: { gateway } }),
});
const PayButton = Action.make("PayButton", Schema.Struct({ id: PayableId, payMethodId: PayMethodId }), {
  command: Pay,
  args: ({ id, payMethodId }) => ({ params: { id }, payload: { payMethodId } }),
});
const CreditButton = Action.make("CreditButton", PayableId, {
  command: PayFromCredit,
  args: (id) => ({ params: { id } }),
});

const Instructions = Checkout.cases.Instructions;

const Message = UiSchema.TaggedEnum({ CheckedOut: { checkout: Checkout }, Charged: { isBooked: Schema.Boolean } });

const Events = UiSchema.TaggedEnum({
  /** The processor tells later what became of it. The page waits as it does for someone who comes back from there. */
  Begun: {},
});

export const Payment = Html.component({
  name: "Payment",
  props: Schema.Struct({ id: PayableId, balance: Money, ways: WaysToPay }),
  model: Schema.Struct({ instructions: Schema.NullOr(Instructions) }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => ({ instructions: null }),
    update: {
      CheckedOut: ($, { checkout }) =>
        Checkout.match(checkout, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Instructions: (instructions) => ({ instructions }),
        }),
      Charged: ($, { isBooked }) => (isBooked ? $.model : $.emit(Events.Begun())),
    },
    view: (h, { instructions }) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { document } = words.messages;
      const { invoice: own } = texts.billing;
      const { balance, id, ways } = h.props;
      const { credit, gateways, payMethods } = ways;

      if (Array.isReadonlyArrayEmpty(gateways) && Array.isReadonlyArrayEmpty(payMethods) && credit === 0) {
        return h.p(own.noWay);
      }
      const transfer = ({ amount, number, text }: typeof Instructions.Type) => {
        const found = words.find(text);
        return h.div.class("stack").children(
          h.h3(own.transfer.title),
          found !== undefined && h.div.attr("lang", foreign(words, found)).children(Prose(h, found.text)),
          Facts(h, [
            [
              document.amount,
              Copyable(h, {
                key: "amount",
                props: { text: format.money(amount), copied: format.amount(amount) },
              }),
            ],
            [own.transfer.number, Copyable(h, { key: "number", props: { text: number } })],
          ]),
          h.p.class("small faint").children(own.transfer.hint),
        );
      };
      return h.div.class("stack").children(
        h.div.class("row").children(
          credit > 0 &&
            CreditButton(h, {
              props: {
                subject: id,
                label: own.credit(format.money({ ...balance, amount: credit })),
                look: "primary",
              },
            }),
          ...Array.map(payMethods, ({ id: payMethodId, label }, index) =>
            PayButton(h, {
              key: payMethodId,
              props: {
                subject: { id, payMethodId },
                label: own.stored(label),
                look: index === 0 && credit === 0 ? "primary" : "usual",
              },
              onEmit: { Done: ({ result }) => Message.Charged(result) },
            }),
          ),
          ...Array.map(gateways, (gateway, index) =>
            CheckOutButton(h, {
              key: gateway,
              props: {
                subject: { id, gateway },
                label: own.gateway[gateway],
                look: index === 0 && credit === 0 && Array.isReadonlyArrayEmpty(payMethods) ? "primary" : "usual",
              },
              onEmit: { Done: ({ result }) => Message.CheckedOut({ checkout: result }) },
            }),
          ),
        ),
        instructions !== null && transfer(instructions),
      );
    },
  })
  .pipe(Component.provide([CheckOut.layer, Pay.layer, PayFromCredit.layer]));
