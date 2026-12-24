/**
 * What waits, beside the queue: the very page on which somebody does something about it, so that nobody has to leave the
 * queue for that, and nothing of it is there twice.
 */
import { Option, Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Arriving } from "#components/Loaded";
import { opening } from "#components/Panes";
import { Around } from "#components/Place";
import { Figures } from "#components/Record";
import { Rights } from "#components/Rights";
import { PatchAddress } from "#components/Searching";
import { Empty } from "#components/Show";
import { Wrong } from "#components/Submission";
import { Words } from "#components/Words";
import { RecordId } from "#domain/Matter";
import { QueueEntry, Waiting } from "#domain/Workbench";

import { shown } from "../../Hits.ts";
import { StaffRoute, usualOn } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { aboutOf, customerOf, placeOf } from "./Entries.ts";

/** They are loaded once one of them is looked at, as those of the frame are. */
const pages = {
  Ticket: Component.lazy("Ticket", () => import("../support/Ticket.ts").then((file) => file.Ticket)),
  Order: Component.lazy("Order", () => import("../sales/Order.ts").then((file) => file.Order)),
  Service: Component.lazy("Service", () => import("../sales/Service.ts").then((file) => file.Service)),
  Domain: Component.lazy("Domain", () => import("../sales/Domain.ts").then((file) => file.Domain)),
  Invoice: Component.lazy("Invoice", () => import("../billing/Invoice.ts").then((file) => file.Invoice)),
  Dispute: Component.lazy("Dispute", () => import("../billing/Dispute.ts").then((file) => file.Dispute)),
  PayoutRequest: Component.lazy("PayoutRequest", () =>
    import("../billing/PayoutRequest.ts").then((file) => file.PayoutRequest),
  ),
  Quote: Component.lazy("Quote", () => import("../billing/Quote.ts").then((file) => file.Quote)),
  Todo: Component.lazy("Todo", () => import("../planning/Todo.ts").then((file) => file.Todo)),
  Failures: Component.lazy("Failures", () => import("../logs/Failures.ts").then((file) => file.Failures)),
};

const Previewed = StaffRoute.subset([
  "Ticket",
  "Order",
  "Service",
  "Domain",
  "Invoice",
  "Dispute",
  "PayoutRequest",
  "Quote",
  "Todo",
  "Failures",
]);

const Message = UiSchema.TaggedEnum({
  /** It has come from the server anew. */
  Loaded: { entry: QueueEntry },
  Offered: { id: RecordId },
});

export const Preview = Html.component({
  name: "Preview",
  /** What is open, or nothing if it does not wait any more. */
  props: Schema.Struct({
    entry: Schema.NullOr(QueueEntry),
    /** The queue with the entry after it. */
    next: Schema.String,
    /** Nobody has opened it: the queue begins with it. */
    isOffered: Schema.Boolean,
  }),
  /** It stays there once it does not wait any more, with whatever somebody was still writing about it. */
  model: Schema.Struct({ entry: Schema.NullOr(QueueEntry) }),
  message: Message,
  reads: { words: Words, texts: Texts, visit: Visit },
})
  .make({
    init: ($) => ({ entry: $.props.entry }),
    onPropsChange: ({ entry }) => (entry === null ? undefined : Message.Loaded({ entry })),
    update: {
      Loaded: (_, { entry }) => ({ entry }),
      Offered: ($, { id }) => $.run(opening(id)),
    },
    subscriptions: ({ props: { entry, isOffered } }) => [
      // The address keeps it from now on, so that it stays when a colleague is done with it first.
      isOffered &&
        entry !== null &&
        Subscription.make("offered", entry.id, (id) => Stream.succeed(Message.Offered({ id }))),
    ],
    view: (h, { entry }) => {
      const { reads } = h;
      const { texts, visit, words } = reads;
      const { queue: own } = texts.overview;
      if (entry === null) return Empty(h, { text: own.gone });

      const of = <R extends typeof Previewed.Type>(route: R) => ({
        props: { route },
        fallback: ({ _tag }: Component.Lazy.Result) =>
          _tag === "Failure" ? Wrong(h, words.messages.common.failure.broken) : Arriving(h, words),
      });

      const { record, what } = entry;
      const { href, name } = placeOf(reads, entry);
      // What is wrong with a domain is on its own page as well.
      const page = Waiting.guards.Domain(what) && record !== null ? shown(words)(record).href : href;
      const route = Option.filter(Option.flatMap(Option.fromNullOr(page), StaffRoute.parse), Schema.is(Previewed));
      const open = { label: own.open, href: page ?? "" };

      return Option.match(route, {
        onNone: () =>
          h.article.class("stack stack-l").children(
            h.header
              .class("head")
              .children(
                h.div.class("head-text").children(h.h2(name)),
                page !== null && h.div.class("head-actions").children(LinkButton(h, open)),
              ),
            Figures(h, [
              [texts.titles.Customer, customerOf(reads, entry)],
              [words.messages.document.total, aboutOf(reads, entry)],
            ]),
          ),
        onSome: (at) =>
          Rights(h, {
            props: { granted: visit.session?.permissions ?? [], usual: usualOn(at) },
            view: () =>
              Around(h, {
                props: { beside: { title: texts.titles.Queue, next: h.props.next, open } },
                view: () =>
                  h.div.class("as-is").children(
                    Previewed.match(at, {
                      Ticket: (one) => pages.Ticket(h, of(one)),
                      Order: (one) => pages.Order(h, of(one)),
                      Service: (one) => pages.Service(h, of(one)),
                      Domain: (one) => pages.Domain(h, of(one)),
                      Invoice: (one) => pages.Invoice(h, of(one)),
                      Dispute: (one) => pages.Dispute(h, of(one)),
                      PayoutRequest: (one) => pages.PayoutRequest(h, of(one)),
                      Quote: (one) => pages.Quote(h, of(one)),
                      Todo: (one) => pages.Todo(h, of(one)),
                      Failures: (one) => pages.Failures(h, of(one)),
                    }),
                  ),
              }),
          }),
      });
    },
  })
  .pipe(Component.provide(PatchAddress.layer));
