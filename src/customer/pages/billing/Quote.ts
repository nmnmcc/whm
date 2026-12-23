/** A quote, which the customer accepts or declines. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Prose } from "#components/Prose";
import { QuoteLines } from "#components/QuoteLines";
import { Head } from "#components/Record";
import { Day, Facts } from "#components/Show";
import { Words } from "#components/Words";
import type { Amount } from "#domain/Amount";
import * as CalendarDate from "#domain/CalendarDate";
import { InvoiceId, QuoteId } from "#domain/Ids";
import { QuoteRead, type QuoteView } from "#domain/Quotes";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { QuoteState } from "./QuoteState.ts";

class GetQuote extends UiHttpApi.QueryService<GetQuote>()("customer/GetQuote", {
  ...queries,
  group: "quotes",
  endpoint: "get",
}) {}
class AcceptQuote extends UiHttpApi.CommandService<AcceptQuote>()("customer/AcceptQuote", {
  ...commands,
  group: "quotes",
  endpoint: "accept",
}) {}
class DeclineQuote extends UiHttpApi.CommandService<DeclineQuote>()("customer/DeclineQuote", {
  ...commands,
  group: "quotes",
  endpoint: "decline",
}) {}

const AcceptButton = Action.make("AcceptButton", Schema.Struct({ id: QuoteId, ...QuoteRead.fields }), {
  command: AcceptQuote,
  args: ({ id, ...payload }) => ({ params: { id }, payload }),
});
const DeclineButton = Action.make("DeclineButton", QuoteId, {
  command: DeclineQuote,
  args: (id) => ({ params: { id } }),
});

const Message = UiSchema.TaggedEnum({ Accepted: { invoice: InvoiceId } });

const { Invoice: address } = Router.navigable(CustomerRoute);

export const Quote = Html.component({
  name: "Quote",
  props: Schema.Struct({ route: CustomerRoute.subset(["Quote"]) }),
  model: Schema.Null,
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { quote: { query: GetQuote, args: ({ props }) => ({ params: props.route.params }) } },
})
  .make({
    init: () => null,
    update: {
      Accepted: ($, { invoice }) => $.run(address.push({ params: { id: invoice } }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format } = words;
      const { document } = words.messages;
      const { quotes: own } = texts.billing;

      /** What the customer can still do about it, or what they have done. */
      const answer = ({ currency, deposit, id, invoices, isExpired, stage, total, validUntil, version }: QuoteView) => {
        const day = format.day(validUntil);
        const money = (amount: Amount) => format.money({ amount, currency });
        if (stage === "accepted") {
          return h.div.class("notice notice-good row").children(
            h.p(own.accepted),
            ...Array.map(invoices, ({ id: invoice, number }) =>
              h.a
                .key(invoice)
                .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice } }))
                .children(invoices.length === 1 || number === null ? own.toInvoice : number),
            ),
          );
        }
        if (stage === "on_hold") return h.p.class("notice").children(own.onHold);
        if (stage !== "delivered") return h.p.class("notice").children(own.lost);
        if (isExpired) return h.p.class("notice").children(own.expired(day));
        return h.div.class("card stack").children(
          h.p(own.open(day)),
          h.div.class("row").children(
            AcceptButton(h, {
              props: {
                subject: { id, version },
                label: own.accept,
                look: "primary",
                doubt: {
                  question: own.acceptQuestion,
                  consequence:
                    deposit === null
                      ? own.acceptConsequence(money(total))
                      : own.acceptInTwo(
                          money(deposit.now),
                          money(deposit.rest),
                          format.day(CalendarDate.addDays(words.today, deposit.restAfter)),
                        ),
                },
              },
              onEmit: { Done: ({ result }) => Message.Accepted({ invoice: result }) },
            }),
            DeclineButton(h, {
              props: {
                subject: id,
                label: own.decline,
                doubt: { question: own.declineQuestion, consequence: own.declineConsequence },
              },
            }),
          ),
        );
      };

      return LoadedPage(h, words, h.queries.quote, (quote) => {
        const { createdOn, id, introduction, notes, number, subject, validUntil } = quote;
        return Page(h, {
          props: { title: subject, isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              Head(h, {
                title: page.title(h.h1),
                state: QuoteState(h, words, own, quote),
                actions: [
                  LinkButton(h, {
                    label: texts.billing.invoice.pdf,
                    href: addressIn(visit.site, addresses.documents.quote({ params: { id } })),
                    color: "outlined",
                  }).attrs({ rel: "external", download: "" }),
                ],
              }),
              h.div.attr("role", "status").children(answer(quote)),
              Facts(h, [
                [own.number, number],
                [document.quotedOn, Day(h, words, createdOn)],
                [document.validUntil, Day(h, words, validUntil)],
              ]),
              introduction !== "" && Prose(h, introduction),
              QuoteLines(h, words, quote),
              notes !== "" &&
                h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetQuote.layer, AcceptQuote.layer, DeclineQuote.layer]));
