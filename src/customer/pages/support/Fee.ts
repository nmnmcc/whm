/** Paid work that staff have proposed in a ticket: what it is, what it costs and what follows, to accept or to decline. */
import { Array, Schema } from "effect";
import { Command, Component, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { Effects } from "#components/Effects";
import { Close } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Prose } from "#components/Prose";
import { Day, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { costOf } from "#domain/Billables";
import type { FeeView } from "#domain/Fees";
import { TicketFeeId } from "#domain/Ids";
import { TicketNumber } from "#domain/Support";
import { taxesOf } from "#localization/Sums";

import { commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Entry } from "../store/Quoted.ts";

class GetFee extends UiHttpApi.QueryService<GetFee>()("customer/GetFee", {
  ...queries,
  group: "tickets",
  endpoint: "fee",
}) {}
class AcceptFee extends UiHttpApi.CommandService<AcceptFee>()("customer/AcceptFee", {
  ...commands,
  group: "tickets",
  endpoint: "acceptFee",
}) {}
class DeclineFee extends UiHttpApi.CommandService<DeclineFee>()("customer/DeclineFee", {
  ...commands,
  group: "tickets",
  endpoint: "declineFee",
}) {}

const Reference = Schema.Struct({ number: TicketNumber, id: TicketFeeId });
const AcceptButton = Action.make("AcceptFeeButton", Reference, { command: AcceptFee, args: (params) => ({ params }) });
const DeclineButton = Action.make("DeclineFeeButton", Reference, {
  command: DeclineFee,
  args: (params) => ({ params }),
});

const Message = UiSchema.TaggedEnum({ Answered: {} });

export const Fee = Html.component({
  name: "Fee",
  props: Reference,
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts },
  queries: { fee: { query: GetFee, args: ({ props: params }) => ({ params }) } },
})
  .make({
    init: () => null,
    update: { Answered: ($) => $.run(Close.make({ name: "fee" }).pipe(Command.asNoop)) },
    view: (h) => {
      const { texts, words } = h.reads;
      const { format, messages } = words;
      const { fee: own } = texts.support;
      const subject = h.props;

      /** What it costs, with the taxes in it or on top. Of hours the sum is the most that it can come to. */
      const sums = (fee: FeeView) => {
        const { currency, description, terms, total } = fee;
        const money = (amount: FeeView["total"]) => format.money({ amount, currency });
        const isByHours = terms._tag === "Hours";
        return h.div
          .class("stack")
          .children(
            h.ul
              .class("brief")
              .children(
                Entry(
                  h,
                  "work",
                  isByHours ? own.hours(format.decimal(terms.hours), money(terms.rate)) : description,
                  money(costOf(terms)),
                ),
                ...Array.map(taxesOf(fee, words), ({ label, value }) => Entry(h, label, label, value)),
              ),
            h.p
              .class("sum-total")
              .children(
                h.span(isByHours ? own.limit : messages.document.total),
                h.strong.class("figure").children(money(total)),
              ),
          );
      };

      return Loaded(h, words, h.queries.fee, (fee) => {
        const { currency, description, details, dueOn, invoice, proposer, terms, total, validUntil } = fee;
        return h.div.class("stack stack-l").children(
          Facts(h, [
            [own.work, description],
            [own.details, details === "" ? null : Prose(h, details)],
            [own.billing, terms._tag === "Hours" ? own.byHours : own.fixed],
            [own.dueOn, dueOn === null ? null : Day(h, words, dueOn)],
            [messages.document.validUntil, Day(h, words, validUntil)],
          ]),
          sums(fee),
          Effects(h, words, [
            ...(terms._tag === "Hours"
              ? [{ icon: "plan" as const, name: own.project(description), end: proposer ?? "" }]
              : []),
            ...(invoice === null
              ? []
              : [{ icon: "invoice" as const, name: texts.titles.Invoice, end: format.day(invoice.issuedOn) }]),
            ...(invoice === null || invoice.method === null
              ? []
              : [{ icon: "payment" as const, name: invoice.method, end: format.day(invoice.dueOn) }]),
          ]),
          h.div.class("row").children(
            AcceptButton(h, {
              props: { subject, label: own.acceptFor(format.money({ amount: total, currency })), look: "main" },
              onEmit: { Done: () => Message.Answered() },
            }),
            LinkButton(h, {
              label: messages.common.cancel,
              href: CustomerRoute.Ticket.href({ params: { number: subject.number } }),
            }),
            DeclineButton(h, {
              props: {
                subject,
                label: own.decline,
                doubt: { question: own.declineQuestion(description), consequence: own.declineConsequence },
              },
              onEmit: { Done: () => Message.Answered() },
            }),
          ),
        );
      });
    },
  })
  .pipe(Component.provide([GetFee.layer, AcceptFee.layer, DeclineFee.layer, Close.layer]));
