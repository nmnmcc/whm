/**
 * What waits for the reader, each with one thing to do about it. What there is
 * to pay stands first, and has the only filled button of the page.
 */
import { LinkButton } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Schema } from "effect";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Words } from "#components/Words";
import { mayAccess } from "#domain/Access";
import type * as Domain from "#domain/Waiting";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { hasUnconfirmedAddress, UnconfirmedAddress } from "../../UnconfirmedAddress.ts";
import { Visit } from "../../Visit.ts";

class ShowWaiting extends UiHttpApi.QueryService<ShowWaiting>()("customer/home/ShowWaiting", {
  ...queries,
  group: "account",
  endpoint: "waiting",
}) {}

/** Things of a kind: the first of them, and how many there are. */
interface Some<A> {
  readonly first: ReadonlyArray<A>;
  readonly count: number;
}

/** The only one of its kind, to which a button can lead. */
const onlyOf = <A>({ count, first }: Some<A>): Option.Option<A> => Option.filter(Array.head(first), () => count === 1);

type Content = View.Children<never, never>[number];

/** What a button leads to. */
interface Way {
  readonly label: string;
  readonly href: string;
  readonly color?: "filled" | "tonal";
}

export const Waiting = Html.component({
  name: "Waiting",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: { waiting: { query: ShowWaiting, args: () => ({}) } },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { billing, home, titles } = texts;
      const { waiting: own } = home;
      const { format } = words;

      const line = (icon: string, text: string, about: ReadonlyArray<Content>, { color = "tonal", href, label }: Way) =>
        h.li
          .key(icon)
          .class("notice")
          .children(Icon(h, icon), h.div(h.strong(text), ...about), LinkButton(h, { color, href, label }));
      const link = (name: string, href: string) => h.a.attr("href", href).children(name);
      const aside = (text: string) => h.span.class("faint").children(text);

      /** The first by their names, and the way to those that have no room here. */
      const named = <A>({ count, first }: Some<A>, list: string, name: (one: A) => ReadonlyArray<Content>) => [
        ...Array.map(first, (one) => h.div.class("row").children(...name(one))),
        count > first.length && h.div(link(own.more(format.count(count - first.length)), list)),
      ];

      const unpaid = CustomerRoute.Invoices.href({ search: { status: "unpaid" } });
      const payment = ({ balance, invoices, overdue }: NonNullable<Domain.Waiting["payment"]>) =>
        line(
          "receipt_long",
          own.pay(format.money(balance)),
          [
            overdue !== null &&
              h.p
                .class("late")
                .children(
                  overdue.balance.amount === balance.amount
                    ? own.overdue(format.day(overdue.since))
                    : own.partOverdue(format.money(overdue.balance), format.day(overdue.since)),
                ),
            ...named(invoices, unpaid, (invoice) => [
              link(invoice.number ?? "", CustomerRoute.Invoice.href({ params: { id: invoice.id } })),
              invoices.count > 1 && h.span.class("number").children(format.money(invoice.balance)),
              aside((invoice.dueOn < words.today ? home.wasDue : home.due)(format.day(invoice.dueOn))),
            ]),
          ],
          {
            label: billing.invoice.pay,
            color: "filled",
            href: Option.match(onlyOf(invoices), {
              onNone: () => (visit.site.jointPayments ? CustomerRoute.GatherInvoices.href() : unpaid),
              onSome: ({ id }) => CustomerRoute.Invoice.href({ params: { id } }),
            }),
          },
        );

      const ending = (domains: Domain.Waiting["domains"]) => {
        const canOrder = visit.session !== null && mayAccess(visit.session, "orders");
        return line(
          "language",
          own.domains(format.count(domains.count)),
          named(domains, CustomerRoute.Domains.href(), ({ expiresOn, id, name }) => [
            link(format.host(name), CustomerRoute.Domain.href({ params: { id } })),
            expiresOn !== null && aside(own.until(format.day(expiresOn))),
          ]),
          canOrder
            ? {
                label: own.renew,
                href: CustomerRoute.Renewals.href({
                  search: Option.match(onlyOf(domains), {
                    onNone: () => ({}),
                    onSome: ({ name }) => ({ search: name }),
                  }),
                }),
              }
            : { label: titles.Domains, href: CustomerRoute.Domains.href() },
        );
      };

      const answered = (tickets: Domain.Waiting["tickets"]) =>
        line(
          "mark_chat_unread",
          own.tickets(format.count(tickets.count)),
          named(
            tickets,
            CustomerRoute.Tickets.href({ search: { turn: "yours" } }),
            ({ lastReplyAt, number, subject }) => [
              link(subject, CustomerRoute.Ticket.href({ params: { number } })),
              aside(format.instant(lastReplyAt)),
            ],
          ),
          Option.match(onlyOf(tickets), {
            onNone: () => ({ label: home.allTickets, href: CustomerRoute.Tickets.href() }),
            onSome: ({ number }) => ({ label: own.read, href: CustomerRoute.Ticket.href({ params: { number } }) }),
          }),
        );

      const offered = (quotes: Domain.Waiting["quotes"]) =>
        line(
          "request_quote",
          own.quotes(format.count(quotes.count)),
          named(quotes, CustomerRoute.Quotes.href(), ({ id, subject, validUntil }) => [
            link(subject, CustomerRoute.Quote.href({ params: { id } })),
            aside(home.validUntil(format.day(validUntil))),
          ]),
          Option.match(onlyOf(quotes), {
            onNone: () => ({ label: home.allQuotes, href: CustomerRoute.Quotes.href() }),
            onSome: ({ id }) => ({ label: own.consider, href: CustomerRoute.Quote.href({ params: { id } }) }),
          }),
        );

      return Loaded(h, words, h.queries.waiting, ({ domains, payMethod, quotes, tickets, ...found }) => {
        const lines = Array.filter(
          [
            found.payment !== null && payment(found.payment),
            domains.count > 0 && ending(domains),
            tickets.count > 0 && answered(tickets),
            quotes.count > 0 && offered(quotes),
            payMethod !== null &&
              line("credit_card", own.ended, [h.p(payMethod.name === "" ? payMethod.label : payMethod.name)], {
                label: titles.PayMethods,
                href: CustomerRoute.PayMethods.href(),
              }),
            hasUnconfirmedAddress(visit) && h.li.key("address").children(UnconfirmedAddress(h, { props: {} })),
          ],
          (one) => one !== false,
        );
        return Array.isReadonlyArrayNonEmpty(lines)
          ? h.section.class("stack").children(h.h2(own.title), h.ul.class("notices").children(...lines))
          : h.p.class("notice notice-good").children(own.nothing);
      });
    },
  })
  .pipe(Component.provide(ShowWaiting.layer));
