/** Money that leaves the account: the form that asks for it, and what waits to be sent to a bank account. */
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { Lines } from "#components/Lines";
import { Part } from "#components/Record";
import { Words } from "#components/Words";
import * as Amount from "#domain/Amount";
import { PayoutRequestId } from "#domain/Ids";
import { Money } from "#domain/Money";
import { AccountEnding, OwnPayoutRequest, PayoutAccount, PayoutSource } from "#domain/Payouts";

import { commands } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class PayOutCommission extends UiHttpApi.CommandService<PayOutCommission>()("customer/PayOutCommission", {
  ...commands,
  group: "affiliate",
  endpoint: "payOut",
}) {}
class RequestCommission extends UiHttpApi.CommandService<RequestCommission>()("customer/RequestCommission", {
  ...commands,
  group: "affiliate",
  endpoint: "requestPayout",
}) {}
class RequestCredit extends UiHttpApi.CommandService<RequestCredit>()("customer/RequestCredit", {
  ...commands,
  group: "billing",
  endpoint: "requestPayout",
}) {}
class WithdrawCommission extends UiHttpApi.CommandService<WithdrawCommission>()("customer/WithdrawCommission", {
  ...commands,
  group: "affiliate",
  endpoint: "withdrawPayout",
}) {}
class WithdrawCredit extends UiHttpApi.CommandService<WithdrawCredit>()("customer/WithdrawCredit", {
  ...commands,
  group: "billing",
  endpoint: "withdrawPayout",
}) {}

/** Where the money can go: into the credit, to the account that the last money was to go to, or to another one. */
const Way = Schema.Literals(["credit", "kept", "other"]);
type Way = typeof Way.Type;

const Wanted = Schema.Struct({ amount: Amount.Positive, way: Way, account: Schema.NullOr(PayoutAccount) });

const Pay: Form.Sender<
  { readonly source: PayoutSource; readonly wanted: typeof Wanted.Type },
  void,
  PayOutCommission | RequestCommission | RequestCredit
> = {
  success: Schema.Void,
  make: ({ source, wanted: { account, amount, way } }) => {
    if (way === "credit") return PayOutCommission.make({ payload: { amount } });
    const payload = { amount, account };
    return source === "credit" ? RequestCredit.make({ payload }) : RequestCommission.make({ payload });
  },
};

const PayoutForm = Form.about("PayoutForm", PayoutSource, {
  input: Wanted,
  command: Pay,
  args: (wanted, source) => ({ source, wanted }),
});

const blank: typeof PayoutAccount.Encoded = { holder: "", number: "", bank: "", bic: "" };

const Message = UiSchema.TaggedEnum({ Sent: {} });
const Events = UiSchema.TaggedEnum({ Requested: {} });

export const Payout = Html.component({
  name: "Payout",
  props: Schema.Struct({
    source: PayoutSource,
    available: Money,
    minimum: Schema.NullOr(Money),
    /** Whether it can go to a bank account. Commission can always become credit. */
    toBank: Schema.Boolean,
    /** The account that the last money was to go to. */
    kept: Schema.NullOr(AccountEnding),
    back: Schema.String,
  }),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: () => null,
    update: { Sent: ($) => $.emit(Events.Requested()) },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { credit, invoice, payouts: own } = texts.billing;
      const { available, back, kept, minimum, source, toBank } = h.props;
      const { currency } = available;
      const money = (amount: Amount.Amount) => format.money({ amount, currency });
      const ways: ReadonlyArray<{ readonly value: Way; readonly label: string; readonly end?: string }> = [
        ...(source === "commission" ? [{ value: "credit" as const, label: credit.balance, end: own.atOnce }] : []),
        ...(toBank && kept !== null ? [{ value: "kept" as const, label: own.kept(kept.ending) }] : []),
        ...(toBank ? [{ value: "other" as const, label: kept === null ? own.bank : own.other }] : []),
      ];
      const first = Option.match(Array.head(ways), { onNone: () => "other" as const, onSome: ({ value }) => value });

      return PayoutForm(h, {
        props: {
          subject: source,
          initial: { amount: available.amount, way: first, account: first === "other" ? blank : null },
        },
        onEmit: { Sent: () => Message.Sent() },
        view: (form) => {
          const fields = Fields.of(h, words, form);
          const { value: wanted } = form.whole;
          const { path, set, value: account } = fields.cell("account");
          const amount = Option.getOrElse(Schema.decodeOption(Amount.Positive)(wanted.amount), () => Amount.zero);
          const name = Option.match(
            Array.findFirst(ways, ({ value }) => value === wanted.way),
            { onNone: () => own.bank, onSome: ({ label }) => label },
          );
          const effects: ReadonlyArray<Effect> = [
            ...(source === "credit"
              ? [{ icon: "minus" as const, name: credit.balance, end: money(Amount.negate(amount)) }]
              : []),
            {
              icon: wanted.way === "credit" ? "add" : "send",
              name,
              end: format.moneyChange({ amount, currency }),
            },
            ...(visit.session === null
              ? []
              : [{ icon: "mail" as const, name: own.confirmation, end: visit.session.email }]),
          ];
          return fields.form(
            fields.amount(fields.cell("amount"), currency, {
              label: messages.document.amount,
              hint:
                minimum === null
                  ? credit.atMost(format.money(available))
                  : credit.between(format.money(minimum), format.money(available)),
            }),
            ways.length > 1 &&
              fields.radios<Way>(
                {
                  path: "way",
                  value: wanted.way,
                  // The bank account is asked for only as long as it is needed.
                  set: (way) => ({ ...wanted, way, account: way === "other" ? (account ?? blank) : null }),
                },
                { label: own.to, options: ways },
              ),
            account !== null &&
              h.div
                .key("account")
                .class("stack")
                .children(
                  fields.text(Form.at({ path, set, value: account }, "holder"), { label: invoice.transfer.holder }),
                  fields.text(Form.at({ path, set, value: account }, "number"), { label: own.number }),
                  fields.text(Form.at({ path, set, value: account }, "bic"), { label: "BIC" }),
                  fields.text(Form.at({ path, set, value: account }, "bank"), { label: invoice.transfer.bank }),
                ),
            Effects(h, words, effects),
            fields.finish(amount > 0 ? own.submit(money(amount)) : own.payOut, back),
          );
        },
      });
    },
  })
  .pipe(Component.provide([PayOutCommission.layer, RequestCommission.layer, RequestCredit.layer]));

const args = (id: PayoutRequestId) => ({ params: { id } });
const CommissionButton = Action.make("WithdrawCommissionButton", PayoutRequestId, {
  command: WithdrawCommission,
  args,
}).pipe(Component.provide(WithdrawCommission.layer));
const CreditButton = Action.make("WithdrawCreditButton", PayoutRequestId, { command: WithdrawCredit, args }).pipe(
  Component.provide(WithdrawCredit.layer),
);

/** What was asked for and is not sent yet. The customer can still have it back. */
export const WaitingPayouts = Html.component({
  name: "WaitingPayouts",
  props: Schema.Struct({ source: PayoutSource, waiting: Schema.Array(OwnPayoutRequest) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) => {
    const { texts, words } = h.reads;
    const { format } = words;
    const { payouts: own } = texts.billing;
    const { source, waiting } = h.props;
    const Withdraw = source === "credit" ? CreditButton : CommissionButton;
    return Array.isReadonlyArrayEmpty(waiting)
      ? h.div
      : Part(
          h,
          { title: own.waiting },
          Lines(
            h,
            own.waiting,
            Array.map(waiting, ({ account, amount, createdAt, id }) => ({
              key: id,
              name: `${format.money(amount)}, ${own.kept(account.ending)}`,
              about: own.requested(format.day(format.dayOf(createdAt))),
              end: Withdraw(h, { key: id, props: { subject: id, label: own.withdraw, look: "text" } }),
            })),
          ),
        );
  },
});
