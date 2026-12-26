/** A quote, which the customer accepts, declines, or wants to have changed. */
import { Array, Schema } from "effect";
import { Command, Component, Router, UiHttpApi, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Action from "#components/Action";
import { DownloadButton, LinkButton } from "#components/Button";
import { Front } from "#components/Front";
import { LoadedPage } from "#components/Loaded";
import * as More from "#components/More";
import { OrderedWith } from "#components/OrderedWith";
import { Page } from "#components/Page";
import { PartyLines } from "#components/PartyLines";
import { Prose } from "#components/Prose";
import { QuoteLines } from "#components/QuoteLines";
import { QuoteMessages } from "#components/QuoteMessages";
import { QuoteSteps } from "#components/QuoteSteps";
import { Detail, Figures, Part } from "#components/Record";
import { Day, Facts, Status } from "#components/Show";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import { InvoiceId, QuoteId } from "#domain/Ids";
import type { QuoteView } from "#domain/Quotes";
import { addressIn } from "#domain/Site";

import { addresses, commands, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { AcceptQuote } from "./AcceptQuote.ts";
import { ChangeQuote } from "./ChangeQuote.ts";
import { QuoteReply } from "./QuoteReply.ts";
import { QuoteState } from "./QuoteState.ts";

class GetQuote extends UiHttpApi.QueryService<GetQuote>()("customer/GetQuote", {
  ...queries,
  group: "quotes",
  endpoint: "get",
}) {}
class DeclineQuote extends UiHttpApi.CommandService<DeclineQuote>()("customer/DeclineQuote", {
  ...commands,
  group: "quotes",
  endpoint: "decline",
}) {}
class AskAgain extends UiHttpApi.CommandService<AskAgain>()("customer/AskAgain", {
  ...commands,
  group: "quotes",
  endpoint: "askAgain",
}) {}

const DeclineButton = Action.make("DeclineButton", QuoteId, {
  command: DeclineQuote,
  args: (id) => ({ params: { id } }),
});
const AskAgainButton = Action.make("AskAgainButton", QuoteId, {
  command: AskAgain,
  args: (id) => ({ params: { id } }),
});

/** It only leads to the form in front of the page, so it needs nothing itself. */
const QuoteMenu = More.make<QuoteId, string, Readonly<Record<string, never>>>("QuoteMenu", QuoteId, {});

const Message = UiSchema.TaggedEnum({ Accepted: { invoice: InvoiceId }, Asked: {} });

const { Invoice: invoicePage, Quote: address } = Router.navigable(CustomerRoute);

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
      // Its invoice is there only now, and is paid there.
      Accepted: ($, { invoice }) =>
        $.run(invoicePage.push({ params: { id: invoice }, search: { form: "pay" } }).pipe(Command.asNoop)),
      Asked: ($) => $.run(address.push({ params: $.props.route.params }).pipe(Command.asNoop)),
    },
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { document } = messages;
      const { invoice, quotes: own } = texts.billing;
      const { form } = h.props.route.search;

      /** Whether whoever looks may accept it, which places an order if it was made of a cart. */
      const mayAccept = (order: QuoteView["order"]) =>
        order === null || (visit.session !== null && mayAccess(visit.session, "orders"));

      /** What the customer can still do about it. */
      const answers = ({ id, isAsked, isExpired, order, stage }: QuoteView) =>
        stage === "accepted"
          ? []
          : stage === "delivered" && !isExpired
            ? ([
                mayAccept(order) &&
                  LinkButton(h, {
                    label: own.accept,
                    look: "main",
                    href: CustomerRoute.Quote.href({ params: { id }, search: { form: "accept" } }),
                  }),
                DeclineButton(h, {
                  props: {
                    subject: id,
                    label: own.decline,
                    doubt: { question: own.declineQuestion, consequence: own.declineConsequence },
                  },
                }),
              ] as const)
            : // Nobody makes a new version of what a customer put together. They order it again.
              isAsked || order !== null
              ? []
              : ([AskAgainButton(h, { props: { subject: id, label: own.askAgain, look: "main" } })] as const);

      const paidIn = ({ deposit }: QuoteView) =>
        deposit === null
          ? own.atOnce
          : h.div(
              h.div(document.deposit(format.rate(deposit.share))),
              h.div(document.rest(format.count(deposit.restAfter))),
            );

      return LoadedPage(h, words, h.queries.quote, (quote) => {
        const { currency, id, introduction, isExpired, notes, number, stage, subject, total, validUntil } = quote;
        const isOpen = stage === "delivered" && !isExpired;
        const isAccepting = isOpen && mayAccept(quote.order) && form === "accept";
        const mayChange = isOpen && quote.order === null;
        const isChanging = mayChange && form === "change";
        const back = CustomerRoute.Quote.href({ params: { id } });
        return Page(h, {
          props: { title: subject, isPrivate: true },
          view: (page) =>
            Detail(
              h,
              {
                title: page.title(h.h1),
                state: QuoteState(h, words, texts, quote),
                actions: [
                  ...answers(quote),
                  DownloadButton(h, visit.site, {
                    label: invoice.pdf,
                    path: addresses.documents.quote({ params: { id } }),
                  }),
                  QuoteMenu(h, {
                    props: {
                      subject: id,
                      entries: [
                        mayChange && {
                          label: own.change,
                          icon: "edit",
                          href: CustomerRoute.Quote.href({ params: { id }, search: { form: "change" } }),
                        },
                      ],
                    },
                  }),
                ],
                notices: [
                  Front(h, {
                    key: "accept",
                    props: { title: isAccepting ? own.acceptTitle(number) : null, name: "form" },
                    slots: {
                      form: isAccepting
                        ? AcceptQuote(h, { props: { quote, back }, onEmit: { Accepted: Message.Accepted } })
                        : null,
                    },
                  }),
                  Front(h, {
                    key: "change",
                    props: { title: isChanging ? own.change : null, name: "form" },
                    slots: {
                      form: isChanging
                        ? ChangeQuote(h, {
                            props: { id, version: quote.version, lines: quote.lines, back },
                            onEmit: { Asked: () => Message.Asked() },
                          })
                        : null,
                    },
                  }),
                ],
                figures: Figures(h, [
                  [own.number, number],
                  [own.sentOn, quote.sentOn === null ? null : Day(h, words, quote.sentOn)],
                  [document.validUntil, Day(h, words, validUntil)],
                  [own.version, format.number(quote.version)],
                  [document.total, format.money({ amount: total, currency })],
                ]),
                aside: [
                  Part(
                    h,
                    { title: own.details },
                    Facts(h, [
                      [own.contact, quote.contact],
                      [own.payment, paidIn(quote)],
                      [document.billTo, PartyLines(h, words, quote.buyer)],
                      [invoice.issuer, PartyLines(h, words, quote.seller)],
                      [
                        texts.titles.Invoices,
                        Array.isReadonlyArrayEmpty(quote.invoices)
                          ? null
                          : h.div.class("row").children(
                              ...Array.map(quote.invoices, ({ id: raised, number: numbered }) =>
                                h.a
                                  .key(raised)
                                  .attr("href", CustomerRoute.Invoice.href({ params: { id: raised } }))
                                  .children(numbered ?? texts.titles.Invoice),
                              ),
                            ),
                      ],
                    ]),
                  ),
                  Part(
                    h,
                    { title: own.messages, more: quote.isAsked && Status(h, "info", own.asked) },
                    Array.isReadonlyArrayNonEmpty(quote.messages) &&
                      QuoteMessages(h, words, quote.messages, {
                        href: (fileId) => addressIn(visit.site, addresses.quotes.download({ params: { id, fileId } })),
                        operator: visit.site.companyName,
                      }),
                    QuoteReply(h, { props: { id } }),
                  ),
                ],
              },
              introduction !== "" && Part(h, { title: own.about }, Prose(h, introduction)),
              Part(h, { title: own.items }, QuoteLines(h, words, quote)),
              OrderedWith(h, words, quote),
              Array.isReadonlyArrayNonEmpty(quote.steps) &&
                Part(h, { title: document.steps }, QuoteSteps(h, words, quote.steps)),
              notes !== "" && Part(h, { title: document.notes }, h.p.class("written").children(notes)),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([GetQuote.layer, DeclineQuote.layer, AskAgain.layer]));
