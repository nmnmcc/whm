/** The form in front of the credit that adds to it, and pays for that in the same step. */
import { Array, Option, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import { Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Leave } from "#components/Leave";
import { Finish, Outcome } from "#components/Submission";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { CreditOffer, OwnCreditPurchase, PurchasedCredit } from "#domain/Credit";
import { InvoiceId } from "#domain/Ids";
import { GatewayName } from "#domain/Modules";
import { Money } from "#domain/Money";
import { Checkout, type Unpaid } from "#domain/Payments";
import { noNumber } from "#domain/Problem";

import { commands } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { Entry } from "../store/Quoted.ts";
import { Begun, Payment } from "./Payment.ts";
import { taking, wayAmong, waysIn } from "./Ways.ts";

class BuyCredit extends UiHttpApi.CommandService<BuyCredit>()("customer/BuyCredit", {
  ...commands,
  group: "billing",
  endpoint: "buyCredit",
}) {}

const { amount } = OwnCreditPurchase.fields;
/** What is chosen is the name of a provider or the ID of what is kept, or nothing where there is no way to pay. */
const TopUpForm = Form.about("TopUpForm", CreditOffer.fields.ways, {
  input: Schema.Struct({ amount, way: Schema.String }),
  command: BuyCredit,
  args: ({ amount: wanted, way }, { gateways, payMethods }) => {
    const kept = Array.findFirst(payMethods, ({ id }) => id === way);
    const provider = Array.findFirst(gateways, ({ gateway }) => gateway === way);
    return {
      payload: {
        amount: wanted,
        ...(Option.isSome(kept) ? { way: { payMethodId: kept.value.id } } : {}),
        ...(Option.isSome(provider) ? { way: { gateway: provider.value.gateway } } : {}),
      },
    };
  },
});

const Message = UiSchema.TaggedEnum({
  Bought: { bought: PurchasedCredit, amount: Amount.Amount, gateway: Schema.NullOr(GatewayName) },
  Pending: {},
  Finished: {},
});

const { BankTransfer, Credit, Invoice } = Router.navigable(CustomerRoute);

export const TopUp = Html.component({
  name: "TopUp",
  props: Schema.Struct({ balance: Money, offer: CreditOffer }),
  model: Schema.Struct({
    /** What is to be finished here, such as the form of a provider. */
    going: Schema.NullOr(Schema.Struct({ id: InvoiceId, amount: Amount.Amount, begun: Begun })),
  }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => ({ going: null }),
    update: ($, message) => {
      const toInvoice = (id: InvoiceId, payment?: Unpaid) =>
        $.run(
          Invoice.push({
            params: { id },
            search:
              payment === "pending" ? { payment } : { form: "pay", ...(payment === undefined ? {} : { payment }) },
          }).pipe(Command.asNoop),
        );
      const toCredit = () => $.run(Credit.replace({}).pipe(Command.asNoop));
      return Message.match(message, {
        Bought: ({ amount: wanted, bought: { invoiceId, payment }, gateway }) => {
          if (payment._tag === "Booked") return toCredit();
          if (payment._tag === "Pending") return toInvoice(invoiceId, "pending");
          if (payment._tag === "Failed") return toInvoice(invoiceId, "failed");
          if (payment._tag === "Open" || gateway === null) return toInvoice(invoiceId);
          const go = (shown: typeof Begun.Type.shown) => ({
            going: { id: invoiceId, amount: wanted, begun: { gateway, shown } },
          });
          return Checkout.match(payment.checkout, {
            Redirect: ({ url }) => $.run(Leave.make({ to: url.href }).pipe(Command.asNoop)),
            Transfer: () => $.run(BankTransfer.push({ params: { id: invoiceId, gateway } }).pipe(Command.asNoop)),
            Embedded: go,
            Scan: go,
            Elsewhere: go,
          });
        },
        Pending: () => ($.model.going === null ? $.model : toInvoice($.model.going.id, "pending")),
        Finished: toCredit,
      });
    },
    view: (h, { going }) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common, document } = messages;
      const { credit: own, invoice, invoices } = texts.billing;
      const { balance, offer } = h.props;
      const { currency } = balance;
      const money = (sum: Amount.Amount) => format.money({ amount: sum, currency });
      const back = CustomerRoute.Credit.href({});

      if (going !== null) {
        return Payment(h, {
          props: {
            id: going.id,
            about: own.buy,
            balance: { amount: going.amount, currency },
            ways: offer.ways,
            charge: null,
            begun: going.begun,
            back,
          },
          onEmit: { Begun: () => Message.Pending(), Done: () => Message.Finished() },
        });
      }

      const { maximum, minimum, steps } = offer;
      const range = () => {
        if (maximum === null) return minimum === null ? undefined : own.atLeast(money(minimum));
        return minimum === null ? own.atMost(money(maximum)) : own.between(money(minimum), money(maximum));
      };
      /** Whether so much cannot be added, of which the range below the field says why. */
      const isOut = (sum: Amount.Amount) => sum < (minimum ?? 0) || (maximum !== null && sum > maximum);
      const offered = waysIn(words, offer.ways);
      const first = Option.getOrNull(wayAmong(offered, null));
      return TopUpForm(h, {
        props: {
          success: null,
          subject: offer.ways,
          initial: { amount: steps[0] ?? noNumber, way: first?.value ?? "" },
        },
        onEmit: {
          Sent: ({ result, values }) => {
            const chosen = Array.findFirst(offer.ways.gateways, ({ gateway }) => gateway === values.way);
            return Message.Bought({
              bought: result,
              amount: Amount.Amount.make(values.amount),
              gateway: Option.isSome(chosen) ? chosen.value.gateway : null,
            });
          },
        },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const cell = fields.cell("amount");
          // What does not read as an amount yet adds nothing, and the form says so once it is sent.
          const entered = Schema.decodeOption(amount)(cell.value);
          const added = Option.getOrElse(entered, () => Amount.zero);
          const way = Option.getOrNull(wayAmong(offered, form.whole.value.way));
          return fields.form(
            Array.isReadonlyArrayNonEmpty(steps) &&
              h.div
                .class("segments")
                .attrs({ role: "group", "aria-label": own.steps })
                .children(
                  ...Array.map(steps, (step) =>
                    form.changes(
                      h.button
                        .key(`${step}`)
                        .attr("aria-pressed", `${step === cell.value}`)
                        .children(money(step)),
                      cell.set(step),
                    ),
                  ),
                ),
            fields.amount(cell, currency, { label: document.amount, hint: range() }),
            Array.isReadonlyArrayNonEmpty(offered)
              ? fields.select(fields.cell("way"), {
                  label: common.payMethods.method,
                  isDemanded: true,
                  options: Array.map(offered, ({ about, label, value }) => ({
                    value,
                    label: about === "" ? label : `${label} (${about})`,
                  })),
                })
              : h.p(invoice.noWay),
            h.div
              .attr("aria-live", "polite")
              .children(
                h.ul
                  .class("brief")
                  .children(
                    Entry(h, "now", own.balance, format.money(balance)),
                    Entry(h, "add", own.buy, format.moneyChange({ amount: added, currency })),
                  ),
                h.p
                  .class("sum-total")
                  .children(
                    h.span(own.after),
                    h.strong.class("figure").children(money(Amount.sum(balance.amount, added))),
                  ),
              ),
            Effects(h, words, [
              ...(way === null ? [] : [taking(way, { amount: added, currency }, words)]),
              { icon: "file", name: invoices.invoice, end: money(added) },
              ...(visit.session === null
                ? []
                : [{ icon: "mail" as const, name: invoice.receipt, end: visit.session.email }]),
            ]),
            Option.exists(entered, isOut)
              ? h.div
                  .class("stack")
                  .children(
                    Outcome(h, words, form.submission),
                    Finish(h, words, back, Button(h, { label: own.buy, look: "main", isOff: true })),
                  )
              : fields.finish(Option.isNone(entered) ? own.buy : own.submit(money(added)), back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([BuyCredit.layer]));
