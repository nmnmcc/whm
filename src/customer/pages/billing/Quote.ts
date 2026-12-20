/** A quote, which the customer accepts or declines. */
import { Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { QuoteLines } from "#components/QuoteLines";
import { Day, Facts } from "#components/Show";
import { Words } from "#components/Words";
import { InvoiceId, QuoteId } from "#domain/Ids";
import type { QuoteView } from "#domain/Quotes";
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

const AcceptButton = Action.make("AcceptButton", QuoteId, {
  command: AcceptQuote,
  args: (id) => ({ params: { id } }),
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
      const answer = ({ currency, id, invoice, isExpired, stage, total, validUntil }: QuoteView) => {
        const day = format.day(validUntil);
        if (stage === "accepted") {
          return h.div
            .class("notice notice-good row")
            .children(
              h.p(own.accepted),
              invoice !== null &&
                h.a.attr("href", CustomerRoute.Invoice.href({ params: { id: invoice.id } })).children(own.toInvoice),
            );
        }
        if (stage !== "delivered") return h.p.class("notice").children(own.lost);
        if (isExpired) return h.p.class("notice").children(own.expired(day));
        return h.div.class("card stack").children(
          h.p(own.open(day)),
          h.div.class("row").children(
            AcceptButton(h, {
              props: {
                subject: id,
                label: own.accept,
                look: "primary",
                doubt: {
                  question: own.acceptQuestion,
                  consequence: own.acceptConsequence(format.money({ amount: total, currency })),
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
        const { createdOn, id, notes, number, subject, validUntil } = quote;
        return Page(h, {
          props: { title: subject, isPrivate: true },
          view: (page) =>
            h.section.class("stack stack-l").children(
              h.div.class("row-apart").children(
                h.div.class("row").children(page.title(h.h1), QuoteState(h, words, own, quote)),
                h.a
                  .class("button")
                  .attrs({
                    href: addressIn(visit.site, addresses.documents.quote({ params: { id } })),
                    rel: "external",
                  })
                  .children(texts.billing.invoice.pdf),
              ),
              h.div.attr("role", "status").children(answer(quote)),
              Facts(h, [
                [own.number, number],
                [document.quotedOn, Day(h, words, createdOn)],
                [document.validUntil, Day(h, words, validUntil)],
              ]),
              QuoteLines(h, words, quote),
              notes !== "" &&
                h.section.class("stack").children(h.h2(document.notes), h.p.class("written").children(notes)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetQuote.layer, AcceptQuote.layer, DeclineQuote.layer]));
