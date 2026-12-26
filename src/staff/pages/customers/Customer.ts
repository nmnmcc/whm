/** Everything one needs to know when a customer is on the phone: who it is, what they have, and what is open. */
import { Array, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import type { Failure } from "#components/Failure";
import { Front } from "#components/Front";
import { Loaded } from "#components/Loaded";
import { Log } from "#components/Log";
import { Prose } from "#components/Prose";
import { Beside, Figures, Part } from "#components/Record";
import { Breaking, Day, Moment } from "#components/Show";
import { DomainBadge, OrderBadge, ProjectBadge, QuoteBadge, ServiceBadge, TicketBadge } from "#components/Status";
import { Table } from "#components/Table";
import { Timeline } from "#components/Timeline";
import { Words } from "#components/Words";
import { moduleName } from "#localization/Cells";

import { queries } from "../../Client.ts";
import { InvoiceNumber, OrderLink, ServiceLink } from "../../Links.ts";
import { NotesAbout } from "../../NotesAbout.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "../billing/BillableFields.ts";
import { DueInvoices } from "../billing/DueInvoices.ts";
import { InvoiceState } from "../billing/InvoiceState.ts";
import { actorOf, entryName, ListTimeline } from "../logs/LogParts.ts";
import { ListProjects } from "../projects/Queries.ts";
import { Recurring } from "../sales/Recurring.ts";
import { AboutCustomer } from "./About.ts";
import { Calling } from "./Calling.ts";
import { CustomerActions } from "./CustomerActions.ts";
import { Erasing, ErasureOn } from "./Erasing.ts";
import { ErrandForm } from "./ErrandForm.ts";
import { type Customer as Found, CustomerPage, GetCustomer } from "./Frame.ts";
import { mayCheckCallers } from "./PinCheck.ts";
import * as Records from "./Records.ts";
import { Splitting } from "./Splitting.ts";
import { Standing } from "./Standing.ts";
import { ListNotes } from "./StickyNotes.ts";
import { CustomerTerms } from "./Terms.ts";
import { Totals } from "./Totals.ts";

type Listed<A> = AsyncResult.AsyncResult<{ readonly entries: ReadonlyArray<A> }, Failure>;

const isEmpty = (found: Listed<unknown>) =>
  Option.exists(AsyncResult.value(found), ({ entries }) => Array.isReadonlyArrayEmpty(entries));

/** Few enough that the parts below are seen too. */
const most = 3;

const few = <A>(found: Listed<A>): Listed<A> =>
  AsyncResult.map(found, ({ entries }) => ({ entries: Array.take(entries, most) }));

/** The first few of them, those that wait for something before the others. */
const openFirst = <A>(found: Listed<A>, isOpen: (entry: A) => boolean): Listed<A> =>
  few(
    AsyncResult.map(found, ({ entries }) => ({
      entries: [...Array.filter(entries, isOpen), ...Array.filter(entries, Predicate.not(isOpen))],
    })),
  );

class GetMerger extends UiHttpApi.QueryService<GetMerger>()("staff/GetMerger", {
  ...queries,
  group: "customers",
  endpoint: "merger",
}) {}

export const Customer = Html.component({
  name: "Customer",
  props: Schema.Struct({ route: StaffRoute.subset(["Customer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
    merger: { query: GetMerger, args: ({ props }) => ({ params: props.route.params }) },
    notes: { query: ListNotes, args: ({ props }) => ({ params: props.route.params }) },
    services: {
      query: Records.ListCustomerServices,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Services") ? { query: { customerId: route.params.id } } : undefined,
    },
    domains: {
      query: Records.ListCustomerDomains,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Domains") ? { query: { customerId: route.params.id } } : undefined,
    },
    invoices: {
      query: Records.ListCustomerInvoices,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Invoices") ? { query: { customerId: route.params.id } } : undefined,
    },
    billables: {
      query: Records.ListCustomerBillables,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Billables") ? { query: { customerId: route.params.id } } : undefined,
    },
    quotes: {
      query: Records.ListCustomerQuotes,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Quotes") ? { query: { customerId: route.params.id } } : undefined,
    },
    orders: {
      query: Records.ListCustomerOrders,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Orders") ? { query: { customerId: route.params.id } } : undefined,
    },
    tickets: {
      query: Records.ListCustomerTickets,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Tickets") ? { query: { customerId: route.params.id } } : undefined,
    },
    projects: {
      query: ListProjects,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Projects") ? { query: { customerId: route.params.id } } : undefined,
    },
    mails: {
      query: Records.ListCustomerMails,
      args: ({ props }) => ({ params: { customerId: props.route.params.id }, query: {} }),
    },
    activities: {
      query: ListTimeline,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Log") ? { query: { kind: "Activity" as const, about: route.params.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { common } = messages;
      const { call, closure, customer: own, erase, fields: labels, notes: noted } = texts.customers;
      const { billing, sales, titles } = texts;
      const { activities, billables, customer, domains, invoices, mails, notes, orders, projects, quotes } = h.queries;
      const { services, tickets } = h.queries;
      const { params, search } = h.props.route;
      const ofCustomer = { customerId: params.id };
      const forThem = { customer: params.id };
      const merger = Option.getOrNull(AsyncResult.value(h.queries.merger));
      // Nothing begins in an account that is closed, and what there never was needs no word any more.
      const isClosed = Option.exists(AsyncResult.value(customer), ({ status }) => status === "closed");

      const faint = (text: string) => h.div.class("faint small").children(text);

      /** The first few of something. What there is nothing of has its name, and the way to the first of it. */
      const held = <A, R>(
        page: StaffRoute["_tag"],
        found: Listed<A>,
        {
          all,
          making: [making, href],
          title,
        }: {
          readonly title: string;
          readonly all: string;
          readonly making: readonly [page: StaffRoute["_tag"], href: string];
        },
        view: (entries: ReadonlyArray<A>) => View.Content<never, R>,
      ) =>
        visit.sees(page) &&
        !(isClosed && isEmpty(found)) &&
        Part(
          h,
          {
            title,
            more: h.div
              .class("row")
              .children(
                !isClosed && visit.sees(making) && h.a.attr("href", href).children(common.new),
                !isEmpty(found) && h.a.attr("href", all).children(common.all),
              ),
          },
          Loaded(h, words, found, ({ entries }) => view(entries)),
        );
      const plain = { key: ({ id }: { readonly id: string }) => id, empty: { add: null } } as const;

      const holdings = [
        held(
          "Services",
          few(services),
          {
            title: titles.Services,
            all: StaffRoute.Services.href({ search: ofCustomer }),
            making: ["NewService", StaffRoute.NewService.href({ params })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                { name: titles.Service, cell: (service) => ServiceLink(h, words, visit, service) },
                {
                  name: sales.nextDue,
                  cell: ({ nextDue }) => (nextDue === null ? null : Day(h, words, nextDue)),
                },
                { name: sales.state, cell: ({ status }) => ServiceBadge(h, words, status) },
                {
                  name: sales.price,
                  isNumber: true,
                  cell: ({ cycle, recurring }) => Recurring(h, words, recurring, messages.vocabulary.cycle[cycle]),
                },
              ],
            }),
        ),
        held(
          "Domains",
          few(domains),
          {
            title: titles.Domains,
            all: StaffRoute.Domains.href({ search: ofCustomer }),
            making: ["NewDomain", StaffRoute.NewDomain.href({ params })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                {
                  name: titles.Domain,
                  cell: ({ id, name }) =>
                    h.a
                      .attr("href", StaffRoute.Domain.href({ params: { id } }))
                      .children(Breaking(h, format.host(name))),
                },
                {
                  name: sales.domains.expiresOn,
                  cell: ({ expiresOn }) => (expiresOn === null ? null : Day(h, words, expiresOn)),
                },
                { name: sales.state, cell: ({ status }) => DomainBadge(h, words, status) },
              ],
            }),
        ),
        held(
          "Invoices",
          openFirst(invoices, ({ status }) => status === "unpaid"),
          {
            title: titles.Invoices,
            all: StaffRoute.Invoices.href({ search: ofCustomer }),
            making: ["NewInvoice", StaffRoute.NewInvoice.href({ params })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                { name: titles.Invoice, cell: (invoice) => InvoiceNumber(h, words, visit, invoice) },
                { name: messages.document.dueOn, cell: ({ dueOn }) => Day(h, words, dueOn) },
                { name: sales.state, cell: (invoice) => InvoiceState(h, words, texts, { ...invoice, hold: null }) },
                { name: messages.document.total, isNumber: true, cell: ({ total }) => format.money(total) },
              ],
            }),
        ),
        held(
          "Tickets",
          openFirst(tickets, ({ status }) => status.meaning !== "done"),
          {
            title: titles.Tickets,
            all: StaffRoute.Tickets.href({ search: ofCustomer }),
            making: ["NewTicket", StaffRoute.NewTicket.href({ search: forThem })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                {
                  name: titles.Ticket,
                  cell: ({ id, subject }) =>
                    h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
                },
                { name: texts.support.tickets.lastReply, cell: ({ lastReplyAt }) => Moment(h, words, lastReplyAt) },
                { name: sales.state, cell: ({ status }) => TicketBadge(h, words, status) },
              ],
            }),
        ),
        held(
          "Orders",
          openFirst(orders, ({ status }) => status === "pending"),
          {
            title: titles.Orders,
            all: StaffRoute.Orders.href({ search: ofCustomer }),
            making: ["NewOrder", StaffRoute.NewOrder.href({ params })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                { name: titles.Order, cell: (order) => OrderLink(h, visit, order) },
                { name: sales.orderedOn, cell: ({ placedOn }) => Day(h, words, placedOn) },
                { name: sales.state, cell: ({ status }) => OrderBadge(h, words, status) },
                { name: messages.document.total, isNumber: true, cell: ({ total }) => format.money(total) },
              ],
            }),
        ),
        held(
          "Quotes",
          few(quotes),
          {
            title: titles.Quotes,
            all: StaffRoute.Quotes.href({ search: ofCustomer }),
            making: ["NewQuote", StaffRoute.NewQuote.href({ search: forThem })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                {
                  name: titles.Quote,
                  cell: ({ id, number, subject }) =>
                    h.div(h.a.attr("href", StaffRoute.Quote.href({ params: { id } })).children(subject), faint(number)),
                },
                { name: messages.document.validUntil, cell: ({ validUntil }) => Day(h, words, validUntil) },
                { name: sales.state, cell: ({ stage }) => QuoteBadge(h, words, stage) },
              ],
            }),
        ),
        held(
          "Billables",
          few(billables),
          {
            title: titles.Billables,
            all: StaffRoute.Billables.href({ search: ofCustomer }),
            making: ["NewBillable", StaffRoute.NewBillable.href({ params })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                {
                  name: titles.Billable,
                  cell: ({ description, id }) =>
                    h.a.attr("href", StaffRoute.Billable.href({ params: { id } })).children(description),
                },
                { name: texts.billing.billables.plan, cell: (entry) => planText({ texts, words }, entry) },
                { name: messages.document.amount, isNumber: true, cell: ({ cost }) => format.money(cost) },
              ],
            }),
        ),
        held(
          "Projects",
          few(projects),
          {
            title: titles.Projects,
            all: StaffRoute.Projects.href({ search: ofCustomer }),
            making: ["NewProject", StaffRoute.NewProject.href({ search: forThem })],
          },
          (rows) =>
            Table(h, words, {
              ...plain,
              rows,
              columns: [
                {
                  name: titles.Project,
                  cell: ({ id, title }) =>
                    h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(title),
                },
                { name: sales.state, cell: ({ status }) => ProjectBadge(h, words, status) },
              ],
            }),
        ),
      ];

      /** What sticks to the customer stands above already. */
      const others = few(AsyncResult.map(notes, (all) => ({ entries: Array.filter(all, ({ sticky }) => !sticky) })));
      const beside = (found: Found) =>
        [
          Part(
            h,
            {
              title: own.about,
              more: !isClosed && h.a.attr("href", StaffRoute.CustomerProfile.href({ params })).children(common.edit),
            },
            AboutCustomer(h, { props: { customer: found } }),
          ),
          !isEmpty(others) &&
            Brief(h, words, others, {
              title: titles.CustomerNotes,
              all: { label: common.all, href: StaffRoute.CustomerNotes.href({ params }) },
              empty: { add: null },
              what: ({ author, createdAt, text }) =>
                h.div(
                  h.div.class("lines").children(Prose(h, text)),
                  faint(noted.byline(author?.name ?? null, format.instant(createdAt))),
                ),
              state: () => null,
            }),
          NotesAbout(h, { props: { about: { _tag: "Customer", id: found.id } } }),
          !isClosed && CustomerTerms(h, { props: { id: found.id, terms: found.terms, group: found.group } }),
          visit.sees("Log") &&
            Part(
              h,
              {
                title: texts.logs.views.Activity,
                more: h.a
                  .attr("href", StaffRoute.Log.href({ search: { kind: "Activity", about: params.id } }))
                  .children(messages.common.all),
              },
              Loaded(h, words, activities, ({ entries }) =>
                Log(
                  h,
                  Array.map(Array.take(entries, most), (entry) => ({
                    key: entry.id,
                    when: format.instant(entry.createdAt),
                    who: actorOf(h.reads, entry),
                    what: entryName(h.reads)(entry),
                  })),
                ),
              ),
            ),
          !isEmpty(mails) &&
            Brief(h, words, few(mails), {
              title: titles.CustomerMails,
              all: { label: common.all, href: StaffRoute.CustomerMails.href({ params }) },
              empty: { add: null },
              what: ({ createdAt, id, subject }) =>
                h.div(
                  h.a
                    .attr("href", StaffRoute.CustomerMail.href({ params: { id: params.id, mail: id } }))
                    .children(subject),
                  faint(format.instant(createdAt)),
                ),
              state: () => null,
            }),
        ] as const;

      /** From the first day of the customer to the one on which nothing tells of them any more. */
      const course = ({ closing, createdAt }: Found) =>
        Timeline(h, words, words.messages.vocabulary.customerStatus.closed, [
          [labels.since, format.dayOf(createdAt)],
          [closure.closing, closing?.closesOn ?? null],
          [closure.erased, closing?.erasesOn ?? null],
        ]);

      const figures = ({ closing, createdAt, gateway, lastLoginAt, money }: Found) => {
        const owed = money && h.span.class(money.overdue.amount > 0 && "late").children(format.money(money.unpaid));
        const end = isClosed ? closing : null;
        return Figures(h, [
          [closure.closed, end === null ? null : Day(h, words, end.closesOn)],
          [closure.erased, end === null || end.erasesOn === null ? null : Day(h, words, end.erasesOn)],
          [
            labels.unpaid,
            owed !== undefined && visit.sees("Invoices")
              ? h.a
                  .attr("href", StaffRoute.Invoices.href({ search: { ...ofCustomer, status: "unpaid" } }))
                  .children(owed)
              : (owed ?? null),
          ],
          [
            labels.credit,
            money === undefined
              ? null
              : h.a.attr("href", StaffRoute.CustomerCredit.href({ params })).children(format.money(money.credit)),
          ],
          [labels.gateway, gateway === null ? null : moduleName(gateway, words.naming)],
          [labels.lastLogin, lastLoginAt === null ? labels.never : Moment(h, words, lastLoginAt)],
          [labels.since, Day(h, words, format.dayOf(createdAt))],
        ]);
      };

      /** What the form in front of the page is about, if the address asks for one that is allowed. */
      const headlineOf = ({ name, status }: Found): string | null => {
        if (search.form === undefined) return null;
        if (search.form === "due") return visit.may("billing.change") ? billing.ahead.due : null;
        if (search.form === "call") return mayCheckCallers(visit) ? call.open : null;
        if (search.form !== "erase" && search.form !== "erasing") return visit.may("customers.act") ? own.act : null;
        if (status !== "closed" || !visit.may("customers.delete")) return null;
        return search.form === "erase" ? erase.title(name) : erase.day;
      };

      return CustomerPage(
        h,
        h.reads,
        customer,
        "Customer",
        (found) =>
          h.div.class("stack-l stack").children(
            (found.status === "inactive" || found.closing !== null) && Standing(h, { props: found }),
            merger !== null && Splitting(h, { props: { id: found.id, merger } }),
            figures(found),
            isClosed && course(found),
            Beside(h, beside(found), ...holdings, Totals(h, { props: { id: params.id } })),
            Front(h, {
              props: { title: headlineOf(found), name: "form" },
              slots: {
                form:
                  search.form === undefined
                    ? null
                    : search.form === "due"
                      ? DueInvoices(h, { props: { id: params.id } })
                      : search.form === "call"
                        ? Calling(h, { props: { customer: found } })
                        : search.form === "erase"
                          ? Erasing(h, { props: { id: params.id, name: found.name } })
                          : search.form === "erasing"
                            ? ErasureOn(h, { props: { id: params.id, day: found.closing?.erasesOn ?? null } })
                            : ErrandForm(h, {
                                props: {
                                  customer: found,
                                  as: search.as ?? null,
                                  mayChange: search.form === "act",
                                },
                              }),
              },
            }),
          ),
        (found) => CustomerActions(h, { props: found }),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      GetMerger.layer,
      ListNotes.layer,
      ListProjects.layer,
      Records.ListCustomerServices.layer,
      Records.ListCustomerBillables.layer,
      Records.ListCustomerDomains.layer,
      Records.ListCustomerInvoices.layer,
      Records.ListCustomerQuotes.layer,
      Records.ListCustomerOrders.layer,
      Records.ListCustomerTickets.layer,
      Records.ListCustomerMails.layer,
      ListTimeline.layer,
    ]),
  );
