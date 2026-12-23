/**
 * Everything one needs to know when a customer is on the phone: who it is, what they have, and what is open. What there
 * is nothing of takes no room but one line, with the ways to the first of it.
 */
import { Array, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import { Brief } from "#components/Brief";
import type { Failure } from "#components/Failure";
import { Front } from "#components/Front";
import { Prose } from "#components/Prose";
import { Part } from "#components/Record";
import { Badge, Breaking } from "#components/Show";
import { DomainBadge, OrderBadge, ProjectBadge, QuoteBadge, ServiceBadge, TicketBadge } from "#components/Status";
import { Words } from "#components/Words";

import { InvoiceLink, OrderLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Tile } from "../../Tile.ts";
import { Visit } from "../../Visit.ts";
import { planText } from "../billing/BillableFields.ts";
import { DueInvoices } from "../billing/DueInvoices.ts";
import { activityText } from "../logs/ActivityText.ts";
import { ListProjects } from "../projects/Queries.ts";
import { AboutCustomer } from "./About.ts";
import { CustomerActions } from "./CustomerActions.ts";
import { Endings } from "./Endings.ts";
import { type Customer as Found, CustomerPage, GetCustomer } from "./Frame.ts";
import * as Records from "./Records.ts";
import { Standing } from "./Standing.ts";
import { ListNotes } from "./StickyNotes.ts";
import { CustomerTerms } from "./Terms.ts";
import { Totals } from "./Totals.ts";

type Making = Extract<StaffRoute["_tag"], `New${string}`>;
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

export const Customer = Html.component({
  name: "Customer",
  props: Schema.Struct({ route: StaffRoute.subset(["Customer"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    customer: { query: GetCustomer, args: ({ props }) => ({ params: props.route.params }) },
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
      query: Records.ListCustomerActivities,
      args: ({ props: { route }, reads: { visit } }) =>
        visit.sees("Activities") ? { query: { customerId: route.params.id } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { format, messages } = words;
      const { customer: own, erase, fields: labels, marks, merge, notes: noted } = texts.customers;
      const { billing, titles } = texts;
      const { activities, billables, customer, domains, invoices, mails, notes, orders, projects, quotes } = h.queries;
      const { services, tickets } = h.queries;
      const { params, search } = h.props.route;
      const ofCustomer = { customerId: params.id };
      const making = { customer: params.id };

      const faint = (text: string) => h.div.class("faint small").children(text);

      const money = ({ credit, overdue, unpaid }: Found) =>
        h.ul.class("tiles").children(
          h.li(
            Tile(h, {
              label: overdue.amount > 0 ? marks.overdue(format.money(overdue)) : labels.unpaid,
              value: format.money(unpaid),
              isWaiting: overdue.amount > 0,
              href: visit.sees("Invoices")
                ? StaffRoute.Invoices.href({ search: { ...ofCustomer, status: "unpaid" } })
                : undefined,
            }),
          ),
          h.li(
            Tile(h, {
              label: labels.credit,
              value: format.money(credit),
              href: visit.sees("CustomerCredit") ? StaffRoute.CustomerCredit.href({ params }) : undefined,
            }),
          ),
        );

      /** What sticks to the customer stands above already. */
      const others = few(AsyncResult.map(notes, (all) => ({ entries: Array.filter(all, ({ sticky }) => !sticky) })));
      const about = (found: Found) => [
        Part(
          h,
          {
            title: own.about,
            more: h.a.attr("href", StaffRoute.CustomerProfile.href({ params })).children(texts.customers.tabs.profile),
          },
          AboutCustomer(h, { props: { customer: found } }),
        ),
        !isEmpty(others) &&
          Brief(h, words, others, {
            title: titles.CustomerNotes,
            all: { label: own.all.notes, href: StaffRoute.CustomerNotes.href({ params }) },
            empty: { add: null },
            what: ({ author, createdAt, text }) =>
              h.div(
                h.div.class("lines").children(Prose(h, text)),
                faint(noted.byline(author?.name ?? null, format.instant(createdAt))),
              ),
            state: () => null,
          }),
      ];

      const holdings = [
        visit.sees("Services") &&
          !isEmpty(services) &&
          Brief(h, words, few(services), {
            title: titles.Services,
            all: { label: own.all.services, href: StaffRoute.Services.href({ search: ofCustomer }) },
            empty: { add: null },
            what: (service) => ServiceLink(h, words, visit, service),
            state: ({ status }) => ServiceBadge(h, words, status),
          }),
        visit.sees("Domains") &&
          !isEmpty(domains) &&
          Brief(h, words, few(domains), {
            title: titles.Domains,
            all: { label: own.all.domains, href: StaffRoute.Domains.href({ search: ofCustomer }) },
            empty: { add: null },
            what: ({ expiresOn, id, name }) =>
              h.div(
                h.a.attr("href", StaffRoute.Domain.href({ params: { id } })).children(Breaking(h, format.host(name))),
                expiresOn !== null && faint(own.expires(format.day(expiresOn))),
              ),
            state: ({ status }) => DomainBadge(h, words, status),
          }),
        visit.sees("Projects") &&
          !isEmpty(projects) &&
          Brief(h, words, few(projects), {
            title: titles.Projects,
            all: { label: texts.projects.of.all, href: StaffRoute.Projects.href({ search: ofCustomer }) },
            empty: { add: null },
            what: ({ id, title }) => h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(title),
            state: ({ status }) => ProjectBadge(h, words, status),
          }),
        visit.sees("Quotes") &&
          !isEmpty(quotes) &&
          Brief(h, words, few(quotes), {
            title: titles.Quotes,
            all: { label: own.all.quotes, href: StaffRoute.Quotes.href({ search: ofCustomer }) },
            empty: { add: null },
            what: ({ id, number, subject }) =>
              h.div(h.a.attr("href", StaffRoute.Quote.href({ params: { id } })).children(subject), faint(number)),
            state: ({ stage }) => QuoteBadge(h, words, stage),
          }),
        visit.sees("Billables") &&
          !isEmpty(billables) &&
          Brief(h, words, few(billables), {
            title: titles.Billables,
            all: { label: own.all.billables, href: StaffRoute.Billables.href({ search: ofCustomer }) },
            empty: { add: null },
            what: ({ description, id, plan }) =>
              h.div(
                h.a.attr("href", StaffRoute.Billable.href({ params: { id } })).children(description),
                faint(planText({ texts, words }, plan)),
              ),
            state: ({ cost }) => h.span(format.money(cost)),
          }),
      ];

      const affairs = (found: Found) => [
        visit.sees("Invoices") &&
          !isEmpty(invoices) &&
          Brief(
            h,
            words,
            openFirst(invoices, ({ status }) => status === "unpaid"),
            {
              title: titles.Invoices,
              all: { label: own.all.invoices, href: StaffRoute.Invoices.href({ search: ofCustomer }) },
              empty: { add: null },
              what: (invoice) =>
                h.div(
                  InvoiceLink(h, words, visit, invoice),
                  faint(own.due(format.day(invoice.dueOn))),
                  invoice.status === "unpaid" && invoice.dueOn < words.today && Badge(h, "bad", billing.overdue),
                ),
              state: ({ total }) => h.div.class("number").children(format.money(total)),
            },
          ),
        visit.sees("Tickets") &&
          !isEmpty(tickets) &&
          Brief(
            h,
            words,
            openFirst(tickets, ({ status }) => status.meaning !== "done"),
            {
              title: titles.Tickets,
              all: { label: own.all.tickets, href: StaffRoute.Tickets.href({ search: ofCustomer }) },
              empty: { add: null },
              what: ({ id, lastReplyAt, subject }) =>
                h.div(
                  h.a.attr("href", StaffRoute.Ticket.href({ params: { id } })).children(subject),
                  faint(format.instant(lastReplyAt)),
                ),
              state: ({ status }) => TicketBadge(h, words, status),
            },
          ),
        visit.sees("Orders") &&
          !isEmpty(orders) &&
          Brief(
            h,
            words,
            openFirst(orders, ({ status }) => status === "pending"),
            {
              title: titles.Orders,
              all: { label: own.all.orders, href: StaffRoute.Orders.href({ search: ofCustomer }) },
              empty: { add: null },
              what: (order) => h.div(OrderLink(h, visit, order), faint(format.day(order.placedOn))),
              state: ({ status }) => OrderBadge(h, words, status),
            },
          ),
        CustomerTerms(h, { props: { id: found.id, terms: found.terms, group: found.group } }),
        !isEmpty(mails) &&
          Brief(h, words, few(mails), {
            title: titles.CustomerMails,
            all: { label: own.all.mails, href: StaffRoute.CustomerMails.href({ params }) },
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
        visit.sees("Activities") &&
          Brief(h, words, few(activities), {
            title: titles.Activities,
            all: { label: own.all.activities, href: StaffRoute.Activities.href({ search: ofCustomer }) },
            empty: { add: null },
            what: ({ activity, actor, createdAt, name }) =>
              h.div(
                activityText(h.reads, activity),
                faint(`${name ?? messages.vocabulary.actorKind[actor]} · ${format.instant(createdAt)}`),
              ),
            state: () => null,
          }),
      ];

      /** What there can be, with the way to the first one for whoever may make it. */
      const kinds: ReadonlyArray<readonly [title: string, found: Listed<unknown>, page: Making, href: string]> = [
        [titles.Services, services, "NewService", StaffRoute.NewService.href({ params })],
        [titles.Domains, domains, "NewDomain", StaffRoute.NewDomain.href({ params })],
        [titles.Invoices, invoices, "NewInvoice", StaffRoute.NewInvoice.href({ params })],
        [titles.Tickets, tickets, "NewTicket", StaffRoute.NewTicket.href({ search: making })],
        [titles.Orders, orders, "NewOrder", StaffRoute.NewOrder.href({ params })],
        [titles.Projects, projects, "NewProject", StaffRoute.NewProject.href({ search: making })],
        [titles.Quotes, quotes, "NewQuote", StaffRoute.NewQuote.href({ search: making })],
        [titles.Billables, billables, "NewBillable", StaffRoute.NewBillable.href({ params })],
      ];
      const missing = Array.filter(kinds, ([, found]) => isEmpty(found));
      const firsts = ({ status }: Found) =>
        h.div.class("stack stack-s").children(
          h.p.class("faint").children(own.missing(format.list(Array.map(missing, ([title]) => title)))),
          h.div.class("row").children(
            ...Array.map(
              Array.filter(missing, ([, , page]) => status !== "closed" && visit.sees(page)),
              ([, , page, href]) => h.a.attr("href", href).children(titles[page]),
            ),
          ),
        );

      /** What the form in front of the page is about, if the address asks for one that is allowed. */
      const headlineOf = ({ name }: Found): string | null => {
        if (search.form === undefined) return null;
        if (search.form === "due") return visit.may("billing.change") ? billing.ahead.due : null;
        const isAllowed = visit.may("customers.delete") && (search.form === "erase" || visit.may("customers.access"));
        return isAllowed ? { merge, erase }[search.form].title(name) : null;
      };

      return CustomerPage(
        h,
        h.reads,
        customer,
        "Customer",
        (found) =>
          h.div.class("stack-l stack").children(
            found.status !== "active" && Standing(h, { props: { id: found.id, status: found.status } }),
            h.div
              .class("glance")
              .children(
                h.div.class("glance-money").children(money(found)),
                h.div.class("glance-about stack stack-l").children(...about(found)),
                h.div
                  .class("glance-holdings stack stack-l")
                  .children(...holdings, Array.isReadonlyArrayNonEmpty(missing) && firsts(found)),
                h.div.class("glance-affairs stack stack-l").children(...affairs(found)),
              ),
            missing.length < kinds.length && Totals(h, { props: { id: params.id } }),
            Front(h, {
              props: { title: headlineOf(found), name: "form" },
              slots: {
                form:
                  search.form === undefined
                    ? null
                    : search.form === "due"
                      ? DueInvoices(h, { props: { id: params.id } })
                      : Endings(h, { props: { customer: found, form: search.form } }),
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
      Records.ListCustomerActivities.layer,
    ]),
  );
