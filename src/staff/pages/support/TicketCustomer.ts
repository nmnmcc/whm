/** The customer who asks: what they have and owe here, and what staff have noted. Everyone sees of it what they may see elsewhere. */
import { Array, Option, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, type View } from "effect/ui";
import { Html } from "effect/ui/html";

import { Prose } from "#components/Prose";
import { Part } from "#components/Record";
import { Facts } from "#components/Show";
import { CustomerBadge, DomainBadge, ServiceBadge } from "#components/Status";
import { Words } from "#components/Words";
import { type CustomerId, TicketId, UserId } from "#domain/Ids";
import type { StaffInvoiceFilter } from "#domain/Invoices";
import { CustomerName } from "#domain/Reference";
import type { TicketFilter } from "#domain/Support";
import { Email } from "#domain/Text";

import { CustomerLink, DomainLink, InvoiceLink, ServiceLink } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { GetCustomer } from "../customers/Frame.ts";
import { mayCheckCallers, PinCheck } from "../customers/PinCheck.ts";
import * as Records from "../customers/Records.ts";
import { ListStickyNotes } from "../customers/StickyNotes.ts";
import { ListProjects } from "../projects/Queries.ts";

/** Few enough that the whole card is seen beside the conversation. */
const few = 5;

const unpaidOf = (customerId: CustomerId): StaffInvoiceFilter => ({ customerId, status: "unpaid" });
export const openOf = (customerId: CustomerId): TicketFilter => ({ customerId, status: "pending" });

export const TicketCustomer = Html.component({
  name: "TicketCustomer",
  props: Schema.Struct({
    customer: CustomerName,
    /** Who asks for them, and with which address. */
    contact: Schema.NullOr(Schema.String),
    email: Email,
    /** The same person, if they sign in. */
    userId: Schema.NullOr(UserId),
    ticketId: TicketId,
    /** Whether only what an answer needs is there, for want of room: what they have and owe, and what is noted. */
    isBrief: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: GetCustomer,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Customer") ? { params: { id: customer.id } } : undefined,
    },
    invoices: {
      query: Records.ListCustomerInvoices,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Invoices") ? { query: unpaidOf(customer.id) } : undefined,
    },
    services: {
      query: Records.ListCustomerServices,
      args: ({ props: { customer }, reads: { visit } }) =>
        visit.sees("Services") ? { query: { customerId: customer.id } } : undefined,
    },
    domains: {
      query: Records.ListCustomerDomains,
      args: ({ props: { customer, isBrief }, reads: { visit } }) =>
        !isBrief && visit.sees("Domains") ? { query: { customerId: customer.id } } : undefined,
    },
    tickets: {
      query: Records.ListCustomerTickets,
      args: ({ props: { customer, isBrief } }) => (isBrief ? undefined : { query: openOf(customer.id) }),
    },
    projects: {
      query: ListProjects,
      args: ({ props: { isBrief, ticketId }, reads: { visit } }) =>
        isBrief && visit.sees("Projects") ? { query: { ticketId } } : undefined,
    },
    notes: { query: ListStickyNotes, args: ({ props: { customer } }) => ({ params: { id: customer.id } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { contact, customer, email, isBrief, ticketId, userId } = h.props;
      const { domains, found, invoices, notes, projects, services, tickets } = h.queries;
      const { format, messages } = words;
      const { fields: labels } = texts.customers;
      const { ticket: own } = texts.support;
      const { titles } = texts;
      const search = { customerId: customer.id };

      const known = Option.getOrNull(AsyncResult.value(found));
      const balances = visit.sees("Invoices") ? known : null;
      /** The first of some records, and the way to the others if there are more. */
      const some = <A extends { readonly id: string }, const C extends View.Children<never>>(
        result: AsyncResult.AsyncResult<{ readonly entries: ReadonlyArray<A> }, unknown>,
        href: string,
        show: (entry: A) => C,
      ) => {
        const entries = Option.match(AsyncResult.value(result), { onNone: () => [], onSome: (page) => page.entries });
        return Array.isReadonlyArrayEmpty(entries)
          ? null
          : h.div
              .class("stack stack-s")
              .children(
                ...Array.map(Array.take(entries, few), (entry) => h.div.key(entry.id).children(...show(entry))),
                entries.length > few && h.a.class("small").attr("href", href).children(messages.common.all),
              );
      };
      const others = Option.match(AsyncResult.value(tickets), {
        onNone: () => [],
        onSome: ({ entries }) => Array.filter(entries, ({ id }) => id !== ticketId),
      });
      const sticky = Option.getOrElse(AsyncResult.value(notes), Array.empty);

      return h.div.class("stack stack-l").children(
        Part(
          h,
          {
            title: titles.Customer,
            more:
              visit.sees("Customer") &&
              h.a.attr("href", StaffRoute.Customer.href({ params: { id: customer.id } })).children(own.openCustomer),
          },
          Facts(h, [
            [labels.name, CustomerLink(h, words, visit, customer)],
            // That all is well with the account needs no words.
            [
              texts.customers.list.status,
              known === null || known.status === "active" ? null : CustomerBadge(h, words, known.status),
            ],
            [own.contact, isBrief ? null : contact],
            [texts.support.newTicket.email, isBrief ? null : h.a.attr("href", `mailto:${email}`).children(email)],
            [
              titles.Services,
              some(services, StaffRoute.Services.href({ search }), (service) => [
                ServiceLink(h, words, visit, service),
                service.status !== "active" && ServiceBadge(h, words, service.status),
              ]),
            ],
            [
              titles.Domains,
              some(domains, StaffRoute.Domains.href({ search }), (domain) => [
                h.div
                  .class("row")
                  .children(
                    DomainLink(h, words, visit, domain),
                    domain.status !== "active" && DomainBadge(h, words, domain.status),
                  ),
              ]),
            ],
            [
              labels.unpaid,
              balances === null || balances.unpaid.amount === 0
                ? null
                : h.div.class("stack stack-s").children(
                    h.strong(format.money(balances.unpaid)),
                    some(invoices, StaffRoute.Invoices.href({ search: unpaidOf(customer.id) }), (invoice) => [
                      InvoiceLink(h, words, visit, invoice),
                    ]),
                  ),
            ],
            [
              titles.Projects,
              some(projects, StaffRoute.Projects.href({ search: { ticketId } }), ({ id, title }) => [
                h.a.attr("href", StaffRoute.Project.href({ params: { id } })).children(title),
              ]),
            ],
            [
              labels.credit,
              isBrief || balances === null || balances.credit.amount === 0 ? null : format.money(balances.credit),
            ],
            [
              titles.Tickets,
              Array.isReadonlyArrayEmpty(others)
                ? null
                : h.a
                    .attr("href", StaffRoute.Tickets.href({ search: openOf(customer.id) }))
                    .children(own.moreOpen(format.count(others.length))),
            ],
            [
              texts.customers.notes.stickyNote,
              Array.isReadonlyArrayEmpty(sticky)
                ? null
                : h.div
                    .class("stack stack-s")
                    .children(...Array.map(sticky, ({ id, text }) => h.div.key(id).children(Prose(h, text)))),
            ],
          ]),
        ),
        !isBrief &&
          Predicate.isNotNull(userId) &&
          mayCheckCallers(visit) &&
          Part(h, { title: texts.customers.people.pin.title }, PinCheck(h, { key: userId, props: { userId } })),
      );
    },
  })
  .pipe(
    Component.provide([
      GetCustomer.layer,
      Records.ListCustomerInvoices.layer,
      Records.ListCustomerServices.layer,
      Records.ListCustomerDomains.layer,
      Records.ListCustomerTickets.layer,
      ListStickyNotes.layer,
      ListProjects.layer,
    ]),
  );
