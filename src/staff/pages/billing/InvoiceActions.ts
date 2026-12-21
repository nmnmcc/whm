/** What staff can do with an invoice now: issue it, get it paid, send it again, or end it. */
import { Array, Schema, Struct } from "effect";
import { Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { Opening } from "#components/Opening";
import { Words } from "#components/Words";
import { isPaying } from "#domain/Hold";
import { InvoiceId, PayMethodId } from "#domain/Ids";
import { StaffInvoiceView } from "#domain/Invoices";

import { commands } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";

class IssueInvoice extends UiHttpApi.CommandService<IssueInvoice>()("staff/IssueInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "issueInvoice",
}) {}
class ResendInvoice extends UiHttpApi.CommandService<ResendInvoice>()("staff/ResendInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "resendInvoice",
}) {}
class ChargeInvoice extends UiHttpApi.CommandService<ChargeInvoice>()("staff/ChargeInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "charge",
}) {}
class HoldInvoice extends UiHttpApi.CommandService<HoldInvoice>()("staff/HoldInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "holdInvoice",
}) {}
class ReleaseInvoice extends UiHttpApi.CommandService<ReleaseInvoice>()("staff/ReleaseInvoice", {
  ...commands,
  group: "staffBilling",
  endpoint: "releaseInvoice",
}) {}
class PayFromCredit extends UiHttpApi.CommandService<PayFromCredit>()("staff/PayFromCredit", {
  ...commands,
  group: "staffBilling",
  endpoint: "payFromCredit",
}) {}

const IssueButton = Action.make("IssueButton", Schema.Struct({ id: InvoiceId, announce: Schema.Boolean }), {
  command: IssueInvoice,
  args: ({ announce, id }) => ({ params: { id }, payload: { announce } }),
});
const ResendButton = Action.make("ResendButton", InvoiceId, {
  command: ResendInvoice,
  args: (id) => ({ params: { id } }),
});
const ChargeButton = Action.make("ChargeButton", Schema.Struct({ id: InvoiceId, payMethodId: PayMethodId }), {
  command: ChargeInvoice,
  args: ({ id, payMethodId }) => ({ params: { id }, payload: { payMethodId } }),
});
const CreditButton = Action.make("CreditButton", InvoiceId, {
  command: PayFromCredit,
  args: (id) => ({ params: { id } }),
});

const CollectButton = Action.make("CollectButton", InvoiceId, {
  command: HoldInvoice,
  args: (id) => ({ params: { id }, payload: { _tag: "Collections" as const } }),
});
const ReleaseButton = Action.make("ReleaseButton", InvoiceId, {
  command: ReleaseInvoice,
  args: (id) => ({ params: { id } }),
});

/** Whether the money is there already. If not, the processor will tell. */
const Charged = { Charged: { isBooked: Schema.Boolean } };
const Message = UiSchema.TaggedEnum(Charged);
const Events = UiSchema.TaggedEnum(Charged);

/** An invoice that is cancelled or whose money went back is over, and has no actions. */
export const InvoiceActions = Html.component({
  name: "InvoiceActions",
  props: Schema.Struct(
    Struct.pick(StaffInvoiceView.fields, [
      "balance",
      "customer",
      "dueOn",
      "hold",
      "id",
      "isProforma",
      "lines",
      "status",
      "ways",
    ]),
  ),
  model: Schema.Null,
  message: Message,
  events: Events,
  reads: { words: Words, texts: Texts },
})
  .make({
    init: () => null,
    update: { Charged: ($, { isBooked }) => $.emit(Events.Charged({ isBooked })) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages, today } = words;
      const { corrections, invoice: own } = texts.billing;
      const { balance, customer, dueOn, hold, id, isProforma, lines, status, ways } = h.props;

      const opening = (
        form: "await" | "cancel" | "credit" | "debit" | "defer" | "edit" | "payment" | "replace" | "split" | "way",
        label: string,
        look: "bad" | "primary" | "usual" = "usual",
      ) =>
        Opening(h, {
          key: form,
          props: { label, look, href: StaffRoute.Invoice.href({ params: { id }, search: { form } }) },
        });
      const resending = (label: string) => ResendButton(h, { props: { subject: id, label, success: own.resent } });
      // What an invoice says is final as soon as it is issued.
      const correcting = () => [
        opening("credit", corrections.credit),
        opening("debit", corrections.debit),
        ...(hold === null ? [opening("replace", own.replace)] : []),
      ];
      const changing = () => [
        ...(status === "draft" || isProforma
          ? [opening("edit", messages.common.edit)]
          : [opening("defer", own.defer), ...correcting()]),
        opening("way", messages.common.payMethods.chooseWay),
        // It destroys what was asked for.
        opening("cancel", own.cancel, "bad"),
      ];

      if (status === "draft") {
        return h.section.class("card stack").children(
          h.p(own.draftHint),
          h.div.class("row").children(
            IssueButton(h, {
              key: "announced",
              props: { subject: { id, announce: true }, label: own.issue, look: "primary" },
            }),
            IssueButton(h, {
              key: "quiet",
              props: { subject: { id, announce: false }, label: own.issueQuietly },
            }),
            lines.length > 1 && opening("split", own.split),
            ...changing(),
          ),
        );
      }
      const holding = () =>
        hold === null
          ? [
              opening("await", own.await),
              CollectButton(h, {
                key: "collect",
                props: {
                  subject: id,
                  label: own.collect,
                  doubt: { question: own.collectQuestion, consequence: own.collectConsequence },
                },
              }),
            ]
          : [
              ReleaseButton(h, {
                key: "release",
                props: { subject: id, label: hold._tag === "Payment" ? own.awaitNoMore : own.collectNoMore },
              }),
            ];

      if (ways === null) return h.div.class("row").children(resending(own.receipt), ...correcting());
      const sum = format.money(balance);
      return h.section.class("card stack").children(
        h.h2(own.payment),
        h.p(h.strong((dueOn < today ? own.wasDue : own.due)(sum, format.day(dueOn)))),
        hold !== null && h.p.class("notice").children(hold._tag === "Payment" ? own.awaitHint : own.collectHint),
        h.div.class("row").children(
          opening("payment", own.enter, "primary"),
          ways.credit > 0 &&
            !isPaying(hold) &&
            CreditButton(h, {
              props: {
                subject: id,
                label: own.fromCredit(format.money({ amount: ways.credit, currency: balance.currency })),
              },
            }),
          ...Array.map(isPaying(hold) ? [] : ways.payMethods, ({ id: payMethodId, label }) =>
            ChargeButton(h, {
              key: payMethodId,
              props: {
                subject: { id, payMethodId },
                label: own.charge(label),
                doubt: { question: own.chargeQuestion(sum, label), consequence: own.chargeConsequence },
              },
              onEmit: { Done: ({ result }) => Message.Charged(result) },
            }),
          ),
        ),
        h.div.class("row").children(
          resending(own.resend),
          ...holding(),
          hold === null &&
            Opening(h, {
              key: "merge",
              props: {
                label: own.merge,
                href: StaffRoute.MergeInvoices.href({ params: { id: customer.id }, search: { chosen: id } }),
              },
            }),
          hold?._tag !== "Payment" &&
            Opening(h, {
              key: "gather",
              props: {
                label: own.gather,
                href: StaffRoute.GatherInvoices.href({ params: { id: customer.id }, search: { chosen: id } }),
              },
            }),
          ...changing(),
        ),
      );
    },
  })
  .pipe(
    Component.provide([
      IssueInvoice.layer,
      ResendInvoice.layer,
      ChargeInvoice.layer,
      PayFromCredit.layer,
      HoldInvoice.layer,
      ReleaseInvoice.layer,
    ]),
  );
