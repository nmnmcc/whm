/** Where a customer begins: what they have, what they owe, what they asked, and what is paid for next. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Head, Part } from "#components/Record";
import { Day, Moment } from "#components/Show";
import { OwnTicketBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Words } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import type { ContactPermission } from "#domain/Vocabulary";
import { purchasesName } from "#localization/Purchases";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { areLate, GetOwed, isPayable, OwedBrief, OwedTable } from "../billing/Owed.ts";
import { PayInvoices } from "../billing/PayInvoices.ts";
import { OrderState } from "../orders/OrderState.ts";
import { GetOutlook } from "../renewals/Queries.ts";
import { RenewalTable } from "../renewals/RenewalTable.ts";
import { OwnTable } from "../services/OwnTable.ts";
import { ListTickets } from "../support/Queries.ts";

class ListOwn extends UiHttpApi.QueryService<ListOwn>()("customer/home/ListOwn", {
  ...queries,
  group: "services",
  endpoint: "list",
}) {}
class ListOrders extends UiHttpApi.QueryService<ListOrders>()("customer/home/ListOrders", {
  ...queries,
  group: "orders",
  endpoint: "list",
}) {}
class ListProjects extends UiHttpApi.QueryService<ListProjects>()("customer/home/ListProjects", {
  ...queries,
  group: "ownProjects",
  endpoint: "list",
}) {}
class ListQuotes extends UiHttpApi.QueryService<ListQuotes>()("customer/home/ListQuotes", {
  ...queries,
  group: "quotes",
  endpoint: "list",
}) {}

/** So many of each are shown here. The rest is in the list of its own. */
const most = 5;

/** Asks only if the reader may know it, or whoever may less would get a page full of refusals. */
const permitted = <A>(session: CustomerSession | null, needed: ContactPermission, args: A): A | undefined =>
  session !== null && mayAccess(session, needed) ? args : undefined;

export const Overview = Html.component({
  name: "Overview",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    services: {
      query: ListOwn,
      args: ({ reads: { visit } }) => permitted(visit.session, "services", { query: {} }),
    },
    owed: { query: GetOwed, args: ({ reads: { visit } }) => permitted(visit.session, "billing", {}) },
    tickets: {
      query: ListTickets,
      args: ({ reads: { visit } }) => permitted(visit.session, "support", { query: { turn: "pending" } as const }),
    },
    outlook: { query: GetOutlook, args: () => ({ query: { first: most } }) },
    orders: {
      query: ListOrders,
      args: ({ reads: { visit } }) => permitted(visit.session, "orders", { query: { part: "open" } as const }),
    },
    projects: {
      query: ListProjects,
      args: ({ reads: { visit } }) =>
        visit.session?.hasProjects === true
          ? permitted(visit.session, "projects.change", { query: { state: "open" } as const })
          : undefined,
    },
    quotes: {
      query: ListQuotes,
      args: ({ reads: { visit } }) => permitted(visit.session, "quotes", { query: { state: "open" } as const }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { document } = words.messages;
      const { home: own, titles } = texts;
      const { session } = visit;
      const { orders, outlook, owed, projects, quotes, services, tickets } = h.queries;
      if (session === null) return h.div.attr("hidden", "");
      const may = (needed: ContactPermission): boolean => mayAccess(session, needed);

      const isLate = Option.exists(AsyncResult.value(owed), ({ invoices }) => areLate(words, invoices));
      // Whoever has nothing yet has one way to begin, which then stands where the first thing will.
      const isNew = Option.exists(AsyncResult.value(services), ({ entries }) => Array.isReadonlyArrayEmpty(entries));
      const all = (href: string, title: string) =>
        isNew
          ? null
          : h.a
              .attrs({ href, "aria-label": words.messages.common.about(own.allOffers, title) })
              .children(own.allOffers);

      const ownServices = () => {
        const title = Option.exists(AsyncResult.value(services), ({ entries }) =>
          Array.some(entries, ({ isWebsite }) => !isWebsite),
        )
          ? own.websitesAndServices
          : own.websites;
        return Part(
          h,
          { title, more: all(CustomerRoute.Services.href(), title) },
          Loaded(h, words, services, ({ entries }) =>
            OwnTable(h, words, texts, Array.take(entries, most), {
              text: own.noWebsites,
              add: may("orders")
                ? { label: texts.services.list.order, href: CustomerRoute.Store.href(), look: "main" }
                : null,
            }),
          ),
        );
      };

      const unpaid = () => {
        const { title } = texts.billing.owed;
        const together = Option.match(AsyncResult.value(owed), {
          onNone: () => null,
          onSome: ({ invoices }) =>
            Array.countBy(invoices, isPayable) > 1 && PayInvoices(h, { props: { invoices, look: "text" } }),
        });
        return Part(
          h,
          { title, more: h.div.class("row").children(together, all(CustomerRoute.Invoices.href(), title)) },
          Loaded(h, words, owed, ({ invoices }) =>
            isLate ? OwedTable(h, words, texts, invoices) : OwedBrief(h, words, texts, invoices),
          ),
        );
      };

      const asked = () =>
        Part(
          h,
          {
            title: titles.Tickets,
            more: h.a.attr("href", CustomerRoute.NewTicket.href()).children(titles.NewTicket),
          },
          Loaded(h, words, tickets, ({ entries }) =>
            Table(h, words, {
              rows: Array.take(entries, most),
              key: ({ id }) => id,
              empty: { text: own.noTickets, add: null },
              columns: [
                {
                  name: texts.support.tickets.subject,
                  cell: ({ number, subject }) =>
                    h.a.attr("href", CustomerRoute.Ticket.href({ params: { number } })).children(subject),
                },
                { name: texts.support.tickets.lastReply, cell: ({ lastReplyAt }) => Moment(h, words, lastReplyAt) },
                { name: texts.support.tickets.state, cell: ({ status }) => OwnTicketBadge(h, words, status) },
              ],
            }),
          ),
        );

      const renewals = () =>
        Part(
          h,
          { title: titles.Renewals, more: all(CustomerRoute.Renewals.href(), titles.Renewals) },
          Loaded(h, words, outlook, ({ entries }) =>
            RenewalTable(h, words, texts, session, entries, { text: texts.renewals.empty, add: null }),
          ),
        );

      const pending = Option.match(AsyncResult.value(orders), {
        onNone: () => null,
        onSome: ({ entries }) =>
          Array.isReadonlyArrayNonEmpty(entries)
            ? Part(
                h,
                { title: titles.Orders, more: all(CustomerRoute.Orders.href(), titles.Orders) },
                Table(h, words, {
                  rows: Array.take(entries, most),
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: texts.billing.owed.number,
                      cell: ({ id, number }) =>
                        h.a
                          .class("number")
                          .attr("href", CustomerRoute.Order.href({ params: { id } }))
                          .children(number),
                    },
                    { name: texts.billing.owed.contents, cell: ({ about }) => purchasesName(words, about) },
                    { name: document.day, cell: ({ placedOn }) => Day(h, words, placedOn) },
                    { name: texts.services.list.status, cell: (entry) => OrderState(h, words, entry) },
                    { name: document.total, cell: ({ total }) => words.format.money(total), isNumber: true },
                  ],
                }),
              )
            : null,
      });

      const offered = Option.match(AsyncResult.value(quotes), {
        onNone: () => null,
        onSome: ({ entries }) => {
          const open = Array.filter(entries, ({ isExpired }) => !isExpired);
          return Array.isReadonlyArrayNonEmpty(open)
            ? Part(
                h,
                { title: titles.Quotes, more: all(CustomerRoute.Quotes.href(), titles.Quotes) },
                Table(h, words, {
                  rows: Array.take(open, most),
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: texts.billing.owed.number,
                      cell: ({ id, number }) =>
                        h.a
                          .class("number")
                          .attr("href", CustomerRoute.Quote.href({ params: { id } }))
                          .children(number),
                    },
                    { name: texts.billing.owed.contents, cell: ({ subject }) => subject },
                    { name: document.validUntil, cell: ({ validUntil }) => Day(h, words, validUntil) },
                  ],
                }),
              )
            : null;
        },
      });

      const confirmed = Option.match(AsyncResult.value(projects), {
        onNone: () => null,
        onSome: ({ entries }) => {
          const waiting = Array.flatMap(entries, ({ id, title, waiting: tasks }) =>
            Array.map(tasks, (task) => ({ ...task, project: { id, title } })),
          );
          return Array.isReadonlyArrayNonEmpty(waiting)
            ? Part(
                h,
                { title: titles.Projects, more: all(CustomerRoute.Projects.href(), titles.Projects) },
                Table(h, words, {
                  rows: Array.take(waiting, most),
                  key: ({ id }) => id,
                  empty: { add: null },
                  columns: [
                    {
                      name: words.messages.vocabulary.taskState.waiting,
                      cell: ({ id: task, project: { id }, title }) =>
                        h.a
                          .attr("href", CustomerRoute.Project.href({ params: { id }, search: { do: "accept", task } }))
                          .children(title),
                    },
                    { name: texts.projects.title, cell: ({ project }) => project.title },
                    {
                      name: words.messages.common.project.dueOn,
                      cell: ({ dueOn }) => dueOn !== null && Day(h, words, dueOn),
                    },
                  ],
                }),
              )
            : null;
        },
      });

      const beside = isLate
        ? [pending, may("support") && asked()]
        : [may("billing") && unpaid(), may("support") && asked()];
      return Page(h, {
        props: { title: own.title, isPrivate: true },
        view: (page) =>
          h.section.class("stack stack-l").children(
            Head(h, {
              title: page.title(h.h1),
              actions: [
                may("orders") &&
                  !isNew &&
                  LinkButton(h, {
                    label: texts.services.list.order,
                    icon: "add",
                    href: CustomerRoute.Store.href(),
                  }),
              ],
            }),
            // What is late comes first and has the whole width.
            isLate && unpaid(),
            may("services") && ownServices(),
            h.div.class("columns columns-l").children(...beside),
            renewals(),
            h.div.class("columns columns-l").children(!isLate && pending, confirmed, offered),
          ),
      });
    },
  })
  .pipe(
    Component.provide([
      ListOwn.layer,
      GetOwed.layer,
      ListTickets.layer,
      GetOutlook.layer,
      ListOrders.layer,
      ListProjects.layer,
      ListQuotes.layer,
    ]),
  );
