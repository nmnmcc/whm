/**
 * How something is paid, an invoice or several at once: from the credit as far as it goes, and the rest with a payment
 * method that is kept, or at a provider, on its page, in its form, or by a code that a telephone scans.
 */
import { Array, Effect, Option, pipe, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Radios, Switch } from "#components/Control";
import { Copyable } from "#components/Copyable";
import { Effects } from "#components/Effects";
import { ProviderForm } from "#components/Element";
import type { IconName } from "#components/Icon";
import { Leave } from "#components/Leave";
import { foreign, Prose } from "#components/Prose";
import { QrCode } from "#components/QrCode";
import { Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { type Wording, Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { PayableId, PayMethodId } from "#domain/Ids";
import { OwnInvoiceEntry } from "#domain/Invoices";
import { GatewayName } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Checkout, hasEnded, WaysToPay } from "#domain/Payments";
import { ownWayName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Entry } from "../store/Quoted.ts";
import { methodName } from "./Charged.ts";
import { CheckOut } from "./CheckOut.ts";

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

/** How much the credit pays before this way does, if it pays anything. */
const credit = Schema.optionalKey(Amount.Positive);

const CheckOutButton = Action.make("CheckOutButton", Schema.Struct({ id: PayableId, gateway: GatewayName, credit }), {
  command: CheckOut,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});
const PayButton = Action.make("PayButton", Schema.Struct({ id: PayableId, payMethodId: PayMethodId, credit }), {
  command: Pay,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});
const CreditButton = Action.make("CreditButton", PayableId, {
  command: PayFromCredit,
  args: (id) => ({ params: { id } }),
});

const { Embedded, Instructions, Scan } = Checkout.cases;

/** One way to pay among the others, each with the ID of what is kept or the name of its provider. */
interface Way {
  readonly value: string;
  readonly label: string;
  readonly about: string;
  readonly icon: IconName;
  readonly by: { readonly payMethodId: PayMethodId } | { readonly gateway: GatewayName };
  /** Whether it can be chosen for someone who chose nothing. */
  readonly isFit: boolean;
}

/** What is kept comes first, as it takes the least work. */
const waysIn = (words: Wording, { gateways, payMethods }: WaysToPay): ReadonlyArray<Way> => {
  const { payMethods: common } = words.messages.common;
  return [
    ...pipe(
      payMethods,
      // Those of a provider that is no longer used are not charged.
      Array.filter(({ isUsable }) => isUsable),
      Array.map((method) => {
        const { expires, id } = method;
        const isOver = hasEnded(method, words.today);
        return {
          value: id,
          label: methodName(method),
          about: isOver
            ? common.expired
            : expires === null
              ? ""
              : words.format.month(CalendarDate.CalendarDate.make(`${expires}-01`)),
          icon: "payment" as const,
          by: { payMethodId: id },
          isFit: !isOver,
        };
      }),
    ),
    ...Array.map(gateways, (way) => ({
      value: way.gateway,
      label: ownWayName(way, words) ?? words.translate(way.pay),
      about: "",
      icon: "external" as const,
      by: { gateway: way.gateway },
      isFit: true,
    })),
  ];
};

const Message = UiSchema.TaggedEnum({
  CheckedOut: { checkout: Checkout, gateway: GatewayName },
  Charged: { isBooked: Schema.Boolean },
  ChoseWay: { way: Schema.String },
  SwitchedCredit: { isOn: Schema.Boolean },
});

const Events = UiSchema.TaggedEnum({
  /** The processor tells later what became of it. The page waits as it does for someone who comes back from there. */
  Begun: {},
  Paid: {},
});

export const Payment = Html.component({
  name: "Payment",
  props: Schema.Struct({
    id: PayableId,
    /** What is paid, in a few words. */
    about: Schema.String,
    balance: Money,
    ways: WaysToPay,
    /** What would be charged by itself, which nothing is any more once this is paid. */
    charge: OwnInvoiceEntry.fields.charge,
    /** The page that this is in front of, if it is. */
    back: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    /** Nothing was chosen as long as it is null, and then the first one that is fit stands there. */
    way: Schema.NullOr(Schema.String),
    usesCredit: Schema.Boolean,
    /** What the customer finishes on the page: the form of the provider, a transfer of their own, or a code to scan. */
    shown: Schema.NullOr(Schema.Union([Embedded, Instructions, Scan])),
    gateway: Schema.NullOr(GatewayName),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    scanned: {
      query: Scanned,
      args: ({ model: { gateway, shown }, props: { id } }) =>
        shown?._tag === "Scan" && gateway !== null ? { params: { id, gateway } } : undefined,
    },
  },
})
  .make({
    init: () => ({ way: null, usesCredit: true, shown: null, gateway: null }),
    update: {
      // What another way has shown is no longer what the customer wants to do.
      ChoseWay: ($, { way }) => ({ ...$.model, way, shown: null, gateway: null }),
      SwitchedCredit: ($, { isOn }) => ({ ...$.model, usesCredit: isOn, shown: null, gateway: null }),
      CheckedOut: ($, { checkout, gateway }) =>
        Checkout.match(checkout, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: (shown) => ({ ...$.model, shown, gateway }),
          Instructions: (shown) => ({ ...$.model, shown, gateway }),
          Scan: (shown) => ({ ...$.model, shown, gateway }),
        }),
      Charged: ($, { isBooked }) => $.emit(isBooked ? Events.Paid() : Events.Begun()),
    },
    // Once the code is paid, the page shows the invoice as it shows one that was paid elsewhere.
    subscriptions: ({ queries: { scanned } }) => [
      AsyncResult.isSuccess(scanned) &&
        scanned.value.isPaid &&
        Subscription.make("paid", [], () => Stream.fromEffect(Effect.succeed(Message.Charged({ isBooked: false })))),
    ],
    view: (h, { shown, usesCredit, way: chosen }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document } = words.messages;
      const { invoice: own } = texts.billing;
      const { about, back, balance, charge, id, ways } = h.props;
      const money = (amount: Amount.Amount) => format.money({ ...balance, amount });

      const offered = waysIn(words, ways);
      const fromCredit = usesCredit ? ways.credit : Amount.zero;
      const rest = Amount.subtract(balance.amount, fromCredit);
      const way = pipe(
        Array.findFirst(offered, ({ value }) => value === chosen),
        Option.orElse(() => Array.findFirst(offered, ({ isFit }) => isFit)),
        Option.orElse(() => Array.head(offered)),
        Option.filter(() => rest > 0),
        Option.getOrNull,
      );
      // Where there is no way to pay the rest, the credit pays what it can.
      const now = way === null ? fromCredit : rest;
      const label = own.payAmount(money(now));

      const PayNow = () => {
        if (now <= 0) return null;
        if (way === null) {
          return CreditButton(h, {
            props: { subject: id, label, look: "main" },
            onEmit: { Done: () => Message.Charged({ isBooked: true }) },
          });
        }
        const { by } = way;
        const paid = { id, ...(fromCredit > 0 ? { credit: Amount.Positive.make(fromCredit) } : {}) };
        return "gateway" in by
          ? CheckOutButton(h, {
              key: by.gateway,
              props: { subject: { ...paid, ...by }, label, look: "main" },
              onEmit: { Done: ({ result }) => Message.CheckedOut({ checkout: result, gateway: by.gateway }) },
            })
          : PayButton(h, {
              key: by.payMethodId,
              props: { subject: { ...paid, ...by }, label, look: "main" },
              onEmit: { Done: ({ result }) => Message.Charged(result) },
            });
      };
      const scan = ({ amount, code, expiresAt, text }: typeof Scan.Type) => {
        const found = words.find(text);
        return h.div
          .class("stack")
          .children(
            found !== undefined && h.div.attr("lang", foreign(words, found)).children(Prose(h, found.text)),
            h.div(QrCode(h, { label: own.scan.label, text: code })),
            Facts(h, [[document.amount, format.money(amount)]]),
            expiresAt !== null && h.p.class("small").children(own.scan.until(format.time(expiresAt))),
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
        );
      };

      return h.div.class("stack").children(
        ways.credit > 0 &&
          Switch(h, {
            label: own.useCredit,
            about: money(ways.credit),
            isChecked: usesCredit,
            onToggle: (isOn) => Message.SwitchedCredit({ isOn }),
          }),
        h.div
          .attr("aria-live", "polite")
          .children(
            fromCredit > 0 &&
              h.ul
                .class("brief")
                .children(
                  Entry(h, "about", about, format.money(balance)),
                  Entry(h, "credit", document.credit, money(Amount.negate(fromCredit))),
                ),
            h.p.class("sum-total").children(h.span(own.toPay), h.strong.class("figure").children(money(rest))),
          ),
        rest > 0 &&
          (Array.isReadonlyArrayNonEmpty(offered)
            ? Radios(h, words, {
                id: h.id("way"),
                name: h.id("way"),
                label: common.payMethods.method,
                options: offered,
                value: way?.value ?? null,
                isRequired: true,
                onPick: (value) => Message.ChoseWay({ way: value }),
              })
            : h.p(own.noWay)),
        shown?._tag === "Instructions" && transfer(shown),
        shown?._tag === "Scan" && scan(shown),
        shown?._tag === "Embedded" &&
          ProviderForm(h, { key: shown.element.clientSecret, props: { element: shown.element, label } }),
        shown === null &&
          now > 0 &&
          Effects(h, words, [
            ...(way === null
              ? [{ icon: "payment" as const, name: document.credit, end: money(Amount.negate(now)) }]
              : [{ icon: way.icon, name: way.label, end: money(Amount.negate(now)) }]),
            // Only of what is paid at once it is sure that nothing else is charged.
            ...(charge !== null && (way === null || "payMethodId" in way.by)
              ? [{ icon: "schedule" as const, name: own.chargeOn(format.day(charge.day)), end: own.chargeOff }]
              : []),
            ...(visit.session === null ? [] : [{ icon: "mail" as const, name: own.receipt, end: visit.session.email }]),
          ]),
        back === null
          ? shown === null && h.div.class("finish").children(PayNow())
          : Finish(h, words, back, shown === null ? PayNow() : null, label),
      );
    },
  })
  .pipe(Component.provide([CheckOut.layer, Scanned.layer, Pay.layer, PayFromCredit.layer]));
