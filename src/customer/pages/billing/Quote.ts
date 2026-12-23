/** A quote, which the customer accepts or declines. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { LinkButton } from "#components/Button";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { Prose } from "#components/Prose";
import { QuoteLines } from "#components/QuoteLines";
import { Detail, Figures, Part } from "#components/Record";
import { Day } from "#components/Show";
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
import { Ask } from "../support/Ask.ts";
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

      /** What the customer can still do about it. */
      const answers = ({ currency, deposit, id, isExpired, stage, total, version }: QuoteView) => {
        const money = (amount: Amount) => format.money({ amount, currency });
        return stage === "delivered" && !isExpired
          ? ([
              AcceptButton(h, {
                props: {
                  subject: { id, version },
                  label: own.accept,
                  look: "main",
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
            ] as const)
          : [];
      };

      return LoadedPage(h, words, h.queries.quote, (quote) => {
        const { createdOn, id, introduction, notes, number, subject, validUntil } = quote;
        return Page(h, {
          props: { title: subject, isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: QuoteState(h, words, own, quote),
                actions: [
                  ...answers(quote),
                  LinkButton(h, {
                    label: texts.billing.invoice.pdf,
                    href: addressIn(visit.site, addresses.documents.quote({ params: { id } })),
                  }).attrs({ rel: "external", download: "" }),
                ],
                figures: Figures(h, [
                  [own.number, number],
                  [document.quotedOn, Day(h, words, createdOn)],
                  [document.validUntil, Day(h, words, validUntil)],
                  [document.total, format.money({ amount: quote.total, currency: quote.currency })],
                ]),
                aside: [
                  Array.isReadonlyArrayNonEmpty(quote.invoices) &&
                    Part(
                      h,
                      { title: texts.titles.Invoices },
                      h.ul
                        .class("lines")
                        .children(
                          ...Array.map(quote.invoices, ({ id: invoice, number: raised }) =>
                            h.li
                              .key(invoice)
                              .children(
                                h.a
                                  .attr("href", CustomerRoute.Invoice.href({ params: { id: invoice } }))
                                  .children(raised ?? texts.titles.Invoice),
                              ),
                          ),
                        ),
                    ),
                  Ask(h, { props: { about: { subject } } }),
                ],
              },
              introduction !== "" && Prose(h, introduction),
              QuoteLines(h, words, quote),
              notes !== "" && Part(h, { title: document.notes }, h.p.class("written").children(notes)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetQuote.layer, AcceptQuote.layer, DeclineQuote.layer]));
