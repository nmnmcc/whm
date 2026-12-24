/**
 * How something is paid, an invoice or several at once: from the credit as far as it goes, and the rest with a payment
 * method that is kept, or at a provider, on its page, in its form, or by a code that a telephone scans. Whoever pays
 * for a customer with a link does so here too, without the credit and what is kept.
 */
import { Array, Effect, Option, pipe, Redacted, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Radios, Switch } from "#components/Control";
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
import { convert, Money } from "#domain/Money";
import { Checkout, hasEnded, type OfferedWay, WaysToPay } from "#domain/Payments";
import { ownWayName } from "#localization/Cells";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Entry } from "../store/Quoted.ts";
import { methodName } from "./Charged.ts";
import { CheckOut } from "./CheckOut.ts";
import { OtherPayment, SharedLink } from "./OtherPayment.ts";

/** Whether a code was paid, asked every three seconds while it is shown, until it is. */
class Scanned extends UiHttpApi.QueryService<Scanned>()("customer/Scanned", {
  ...queries,
  group: "billing",
  endpoint: "scanned",
  refetchInterval: (result) => (AsyncResult.isSuccess(result) && result.value.isPaid ? undefined : "3 seconds"),
}) {}
/** The same for whoever pays with a link. */
class ScannedByOther extends UiHttpApi.QueryService<ScannedByOther>()("customer/ScannedByOther", {
  ...queries,
  group: "paymentLinks",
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

const { BankTransfer, SharedTransfer } = Router.navigable(CustomerRoute);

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

const { Elsewhere, Embedded, Scan } = Checkout.cases;

/** One way to pay among the others, each with the ID of what is kept or the name of its provider. */
interface Way {
  readonly value: string;
  readonly label: string;
  readonly about: string;
  readonly icon: IconName;
  readonly by: { readonly payMethodId: PayMethodId } | { readonly gateway: GatewayName };
  readonly converts: OfferedWay["converts"];
  /** Whether it can be chosen for someone who chose nothing. */
  readonly isFit: boolean;
}

/** What is kept comes first, as it takes the least work. */
const waysIn = (words: Wording, { gateways, payMethods }: WaysToPay): ReadonlyArray<Way> => {
  const { payMethods: common } = words.messages.common;
  const conversionOf = (name: GatewayName) =>
    Array.findFirst(gateways, ({ gateway }) => gateway === name).pipe(
      Option.match({ onNone: () => null, onSome: ({ converts }) => converts }),
    );
  return [
    ...pipe(
      payMethods,
      // Those of a provider that is no longer used are not charged.
      Array.filter(({ isUsable }) => isUsable),
      Array.map((method) => {
        const { expires, gateway, id } = method;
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
          converts: conversionOf(gateway),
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
      converts: way.converts,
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
    /** With what somebody pays who is not the customer. */
    link: Schema.optionalKey(SharedLink),
  }),
  model: Schema.Struct({
    /** Nothing was chosen as long as it is null, and then the first one that is fit stands there. */
    way: Schema.NullOr(Schema.String),
    usesCredit: Schema.Boolean,
    /** What the customer finishes on the page, the form of the provider or a code to scan, or why they cannot. */
    shown: Schema.NullOr(Schema.Union([Embedded, Scan, Elsewhere])),
    gateway: Schema.NullOr(GatewayName),
  }),
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    scanned: {
      query: Scanned,
      args: ({ model: { gateway, shown }, props: { id, link } }) =>
        shown?._tag === "Scan" && gateway !== null && link === undefined ? { params: { id, gateway } } : undefined,
    },
    scannedByOther: {
      query: ScannedByOther,
      args: ({ model: { gateway, shown }, props: { link } }) =>
        shown?._tag === "Scan" && gateway !== null && link !== undefined
          ? { params: { token: link.token, gateway } }
          : undefined,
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
          Transfer: () => {
            const { id, link } = $.props;
            return $.run(
              (link === undefined
                ? BankTransfer.push({ params: { id, gateway } })
                : SharedTransfer.push({ params: { token: Redacted.value(link.token), gateway } })
              ).pipe(Command.asNoop),
            );
          },
          Scan: (shown) => ({ ...$.model, shown, gateway }),
          Elsewhere: (shown) => ({ ...$.model, shown, gateway }),
        }),
      Charged: ($, { isBooked }) => $.emit(isBooked ? Events.Paid() : Events.Begun()),
    },
    // Once the code is paid, the page shows the invoice as it shows one that was paid elsewhere.
    subscriptions: ({ queries: { scanned, scannedByOther } }) => [
      Array.some([scanned, scannedByOther], (asked) => AsyncResult.isSuccess(asked) && asked.value.isPaid) &&
        Subscription.make("paid", [], () => Stream.fromEffect(Effect.succeed(Message.Charged({ isBooked: false })))),
    ],
    view: (h, { shown, usesCredit, way: chosen }) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { common, document } = words.messages;
      const { invoice: own } = texts.billing;
      const { about, back, balance, charge, id, link, ways } = h.props;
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
      const converts = way?.converts ?? null;
      const taken: Money =
        converts === null
          ? { ...balance, amount: now }
          : {
              amount: convert(now, { ...balance.currency, rate: 1 }, { ...converts.currency, rate: converts.rate }),
              currency: converts.currency,
            };
      const label = own.payAmount(format.money(taken));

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
      const saying = (text: typeof Scan.Type.text) => {
        const found = words.find(text);
        return found === undefined ? null : h.div.attr("lang", foreign(words, found)).children(Prose(h, found.text));
      };
      const scan = ({ amount, code, expiresAt, text }: typeof Scan.Type) =>
        h.div
          .class("stack")
          .children(
            saying(text),
            h.div(QrCode(h, { label: own.scan.label, text: code })),
            Facts(h, [[document.amount, format.money(amount)]]),
            expiresAt !== null && h.p.class("small").children(own.scan.until(format.time(expiresAt))),
          );

      const taking = (one: Way) => ({
        icon: one.icon,
        name: one.label,
        end: format.money({ ...taken, amount: Amount.negate(taken.amount) }),
      });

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
            converts !== null &&
              h.ul
                .class("brief")
                .children(
                  Entry(
                    h,
                    "rate",
                    own.rate,
                    own.rateOf(
                      money(Amount.Amount.make(10 ** balance.currency.decimals)),
                      `${format.exchangeRate(converts.rate)} ${converts.currency.code}`,
                    ),
                  ),
                  Entry(h, "taken", way?.label ?? "", format.money(taken)),
                ),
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
        shown?._tag === "Scan" && scan(shown),
        shown?._tag === "Elsewhere" && h.div.class("notice notice-warn").children(saying(shown.text)),
        shown?._tag === "Embedded" &&
          ProviderForm(h, { key: shown.element.clientSecret, props: { element: shown.element, label } }),
        link !== undefined &&
          shown === null &&
          way !== null &&
          "gateway" in way.by &&
          OtherPayment(h, {
            props: { link, gateway: way.by.gateway, label, effect: taking(way) },
            onEmit: { Begun: ({ checkout, gateway }) => Message.CheckedOut({ checkout, gateway }) },
          }),
        link === undefined &&
          shown === null &&
          now > 0 &&
          Effects(h, words, [
            way === null ? { icon: "payment", name: document.credit, end: money(Amount.negate(now)) } : taking(way),
            // Only of what is paid at once it is sure that nothing else is charged.
            ...(charge !== null && (way === null || "payMethodId" in way.by)
              ? [{ icon: "schedule" as const, name: own.chargeOn(format.day(charge.day)), end: own.chargeOff }]
              : []),
            ...(visit.session === null ? [] : [{ icon: "mail" as const, name: own.receipt, end: visit.session.email }]),
          ]),
        link === undefined &&
          (back === null
            ? shown === null && h.div.class("finish").children(PayNow())
            : Finish(h, words, back, shown === null ? PayNow() : null, label)),
      );
    },
  })
  .pipe(Component.provide([CheckOut.layer, Scanned.layer, ScannedByOther.layer, Pay.layer, PayFromCredit.layer]));
