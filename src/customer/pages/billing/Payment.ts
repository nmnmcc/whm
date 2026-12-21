/**
 * How something is paid, an invoice or several at once: from the credit, with a payment method that is kept, or at a
 * provider, on its page, in its form, or by a code that a telephone scans.
 */
import { Array, Effect, Option, Schema, Stream, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Copyable } from "#components/Copyable";
import { ProviderForm } from "#components/Element";
import { Leave } from "#components/Leave";
import { foreign, Prose } from "#components/Prose";
import { QrCode } from "#components/QrCode";
import { Facts } from "#components/Show";
import { Words } from "#components/Words";
import { PayableId, PayMethodId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Checkout, WaysToPay } from "#domain/Payments";
import { ownWayName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";

class CheckOut extends UiHttpApi.CommandService<CheckOut>()("customer/CheckOut", {
  ...commands,
  group: "billing",
  endpoint: "checkOut",
  invalidates: () => [],
}) {}
/** Whether a code was paid, asked every three seconds while it is shown, until it is. */
class Scanned extends UiHttpApi.QueryService<Scanned>()("customer/Scanned", {
  ...queries,
  group: "billing",
  endpoint: "scanned",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) && result.value.isPaid ? undefined : "3 seconds"),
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

const { Embedded, Instructions, Scan } = Checkout.cases;

const Message = UiSchema.TaggedEnum({
  CheckedOut: { checkout: Checkout, gateway: GatewayName },
  Charged: { isBooked: Schema.Boolean },
});

const Events = UiSchema.TaggedEnum({
  /** The processor tells later what became of it. The page waits as it does for someone who comes back from there. */
  Begun: {},
});

export const Payment = Html.component({
  name: "Payment",
  props: Schema.Struct({ id: PayableId, balance: Money, ways: WaysToPay }),
  /** What the customer finishes on the page: the form of the provider, a transfer of their own, or a code to scan. */
  model: Schema.Struct({
    shown: Schema.NullOr(Schema.Union([Embedded, Instructions, Scan])),
    gateway: Schema.NullOr(GatewayName),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
  queries: {
    scanned: {
      query: Scanned,
      args: ({ model: { gateway, shown }, props: { id } }) =>
        shown?._tag === "Scan" && gateway !== null ? { params: { id, gateway } } : undefined,
    },
  },
})
  .make({
    init: () => ({ shown: null, gateway: null }),
    update: {
      CheckedOut: ($, { checkout, gateway }) =>
        Checkout.match(checkout, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: (shown) => ({ shown, gateway }),
          Instructions: (shown) => ({ shown, gateway }),
          Scan: (shown) => ({ shown, gateway }),
        }),
      Charged: ($, { isBooked }) => (isBooked ? $.model : $.emit(Events.Begun())),
    },
    // Once the code is paid, the page shows the invoice as it shows one that was paid elsewhere.
    subscriptions: ({ queries: { scanned } }) => [
      AsyncResult.isSuccess(scanned) &&
        scanned.value.isPaid &&
        Subscription.make("paid", [], () => Stream.fromEffect(Effect.succeed(Message.Charged({ isBooked: false })))),
    ],
    view: (h, { shown }) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { document } = words.messages;
      const { invoice: own } = texts.billing;
      const { balance, id, ways } = h.props;
      const { credit, gateways } = ways;
      // Those of a provider that is no longer used are not charged.
      const payMethods = Array.filter(ways.payMethods, Struct.get("isUsable"));

      if (Array.isReadonlyArrayEmpty(gateways) && Array.isReadonlyArrayEmpty(payMethods) && credit === 0) {
        return h.p(own.noWay);
      }
      const scan = ({ amount, code, expiresAt, text }: typeof Scan.Type) => {
        const found = words.find(text);
        return h.div
          .class("stack")
          .children(
            found !== undefined && h.div.attr("lang", foreign(words, found)).children(Prose(h, found.text)),
            h.div(QrCode(h, { label: own.scan.label, text: code })),
            Facts(h, [[document.amount, format.money(amount)]]),
            expiresAt !== null && h.p.class("small").children(own.scan.until(format.time(expiresAt))),
            h.p.class("small faint").attr("role", "status").children(own.scan.waiting),
          );
      };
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
          ...Array.map(gateways, (way, index) =>
            CheckOutButton(h, {
              key: way.gateway,
              props: {
                subject: { id, gateway: way.gateway },
                label: Option.match(Option.fromUndefinedOr(ownWayName(way, words)), {
                  onNone: () => words.translate(way.pay),
                  onSome: own.stored,
                }),
                look: index === 0 && credit === 0 && Array.isReadonlyArrayEmpty(payMethods) ? "primary" : "usual",
              },
              onEmit: { Done: ({ result }) => Message.CheckedOut({ checkout: result, gateway: way.gateway }) },
            }),
          ),
        ),
        shown?._tag === "Instructions" && transfer(shown),
        shown?._tag === "Scan" && scan(shown),
        shown?._tag === "Embedded" &&
          ProviderForm(h, {
            key: shown.element.clientSecret,
            props: { element: shown.element, label: own.payAmount(format.money(balance)) },
          }),
      );
    },
  })
  .pipe(Component.provide([CheckOut.layer, Scanned.layer, Pay.layer, PayFromCredit.layer]));
