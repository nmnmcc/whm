/**
 * How something is paid, an invoice or several at once: from the credit as far as it goes, and the rest with a payment
 * method that is kept, or at a provider, on its page, in its form, or by a code that a telephone scans. Whoever pays
 * for a customer with a link does so here too, without the credit and what is kept.
 */
import { Array, Effect, Option, Redacted, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, Subscription, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Radios, Switch } from "#components/Control";
import { Effects } from "#components/Effects";
import { ProviderForm } from "#components/Element";
import { Leave } from "#components/Leave";
import { foreign, Prose } from "#components/Prose";
import { QrCode } from "#components/QrCode";
import { Facts } from "#components/Show";
import { Finish } from "#components/Submission";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { OrderId, PayableId, PayMethodId } from "#domain/Ids";
import { OwnInvoiceEntry } from "#domain/Invoices";
import { GatewayName } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Checkout, WaysToPay } from "#domain/Payments";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Entry } from "../store/Quoted.ts";
import { CheckOut } from "./CheckOut.ts";
import { OtherPayment, SharedLink } from "./OtherPayment.ts";
import { AnnounceTransfer } from "./Transferring.ts";
import { taking, takenBy, wayAmong, waysIn } from "./Ways.ts";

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

/** For what somebody has just ordered, if it is that. They come back to it from the page of a provider. */
const order = Schema.optionalKey(OrderId);

/** How much the credit pays before this way does, if it pays anything. */
const credit = Schema.optionalKey(Amount.Positive);

const CheckOutButton = Action.make(
  "CheckOutButton",
  Schema.Struct({ id: PayableId, gateway: GatewayName, credit, order }),
  { command: CheckOut, args: ({ id, ...payload }) => ({ params: { id }, payload }) },
);
const PayButton = Action.make("PayButton", Schema.Struct({ id: PayableId, payMethodId: PayMethodId, credit }), {
  command: Pay,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});
const CreditButton = Action.make("CreditButton", PayableId, {
  command: PayFromCredit,
  args: (id) => ({ params: { id } }),
});

const { Elsewhere, Embedded, Scan } = Checkout.cases;
/** What a customer finishes on the page. Everything else leads away from it. */
const Shown = Schema.Union([Embedded, Scan, Elsewhere]);
export const Begun = Schema.Struct({ gateway: GatewayName, shown: Shown });

const Message = UiSchema.TaggedEnum({
  CheckedOut: { checkout: Checkout, gateway: GatewayName },
  Charged: { isBooked: Schema.Boolean },
  /** The money of an order is waited for now, or else its customer has to say when they have sent it. */
  Announced: { gateway: GatewayName, isAwaited: Schema.Boolean },
  ChoseWay: { way: Schema.String },
  SwitchedCredit: { isOn: Schema.Boolean },
});

const Events = UiSchema.TaggedEnum({
  /** The processor tells later what became of it. The page waits as it does for someone who comes back from there. */
  Begun: {},
  /** It is paid, or the money that the customer sends themselves is waited for. */
  Done: {},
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
    /** What was begun already, and goes on here. */
    begun: Schema.optionalKey(Begun),
    order,
    /** Whether it begins by itself, in the way that they have chosen with their order. */
    begins: Schema.optionalKey(Schema.Boolean),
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
    shown: Schema.NullOr(Shown),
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
    init: ($) => {
      const { begins = false, begun, id, order: ordered, ways } = $.props;
      const next = $.set({
        way: begun?.gateway ?? null,
        usesCredit: true,
        shown: begun?.shown ?? null,
        gateway: begun?.gateway ?? null,
      });
      const chosen = Array.head(ways.gateways);
      if (!begins || ordered === undefined || Option.isNone(chosen)) return next;
      const { gateway } = chosen.value;
      return next.run(
        CheckOut.make({ params: { id }, payload: { gateway, order: ordered } }).pipe(
          Command.match({
            onSuccess: (checkout) => Message.CheckedOut({ checkout, gateway }),
            // The button is still there, and tells what stands in the way.
            onFailure: () => Message.ChoseWay({ way: gateway }),
          }),
        ),
      );
    },
    update: {
      // What another way has shown is no longer what the customer wants to do.
      ChoseWay: ($, { way }) => ({ ...$.model, way, shown: null, gateway: null }),
      SwitchedCredit: ($, { isOn }) => ({ ...$.model, usesCredit: isOn, shown: null, gateway: null }),
      CheckedOut: ($, { checkout, gateway }) =>
        Checkout.match(checkout, {
          Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
          Embedded: (shown) => ({ ...$.model, shown, gateway }),
          Transfer: () => {
            const { id, link, order: ordered } = $.props;
            if (ordered !== undefined) {
              return $.run(
                AnnounceTransfer.make({ params: { id, gateway } }).pipe(
                  Command.match({
                    onSuccess: () => Message.Announced({ gateway, isAwaited: true }),
                    onFailure: () => Message.Announced({ gateway, isAwaited: false }),
                  }),
                ),
              );
            }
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
      // The page of an order says itself where the money goes that is waited for.
      Announced: ($, { gateway, isAwaited }) =>
        isAwaited
          ? $.emit(Events.Done())
          : $.run(BankTransfer.push({ params: { id: $.props.id, gateway } }).pipe(Command.asNoop)),
      Charged: ($, { isBooked }) => $.emit(isBooked ? Events.Done() : Events.Begun()),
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
      const { about, back, balance, charge, id, link, order: ordered, ways } = h.props;
      const money = (amount: Amount.Amount) => format.money({ ...balance, amount });

      const offered = waysIn(words, ways);
      const fromCredit = usesCredit ? ways.credit : Amount.zero;
      const rest = Amount.subtract(balance.amount, fromCredit);
      const way = rest > 0 ? Option.getOrNull(wayAmong(offered, chosen)) : null;
      // Where there is no way to pay the rest, the credit pays what it can.
      const now = way === null ? fromCredit : rest;
      const converts = way?.converts ?? null;
      const taken = takenBy(way, { ...balance, amount: now });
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
              props: {
                subject: { ...paid, ...by, ...(ordered === undefined ? {} : { order: ordered }) },
                label,
                look: "main",
              },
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
            props: { link, gateway: way.by.gateway, label, effect: taking(way, { ...balance, amount: now }, words) },
            onEmit: { Begun: ({ checkout, gateway }) => Message.CheckedOut({ checkout, gateway }) },
          }),
        link === undefined &&
          shown === null &&
          now > 0 &&
          Effects(h, words, [
            way === null
              ? { icon: "payment", name: document.credit, end: money(Amount.negate(now)) }
              : taking(way, { ...balance, amount: now }, words),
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
  .pipe(
    Component.provide([
      CheckOut.layer,
      AnnounceTransfer.layer,
      Scanned.layer,
      ScannedByOther.layer,
      Pay.layer,
      PayFromCredit.layer,
    ]),
  );
