/** What was found, as people see it: a link, what one recognises it by, and its state. */
import { Array, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import {
  CustomerBadge,
  DomainBadge,
  InvoiceBadge,
  OrderBadge,
  ProjectBadge,
  QuoteBadge,
  ServiceBadge,
  TicketBadge,
} from "#components/Status";
import type { Wording } from "#components/Words";
import { codeOf } from "#domain/Logs";
import { Related } from "#domain/Matter";
import { Hit, type HitKind } from "#domain/Search";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "./routes.ts";

/** The name of each kind is that of its page, if it has one. */
export const kindNames = ({ search, titles }: StaffTexts): Readonly<Record<HitKind, string>> => ({
  Customer: titles.Customers,
  Contact: titles.CustomerContacts,
  Service: titles.Services,
  Domain: titles.Domains,
  Invoice: titles.Invoices,
  Order: titles.Orders,
  Quote: titles.Quotes,
  Ticket: titles.Tickets,
  Project: titles.Projects,
  Server: titles.Servers,
  Payment: titles.Transactions,
  Card: search.cards,
  Mistake: titles.Mistakes,
});

const lists = {
  Customer: StaffRoute.Customers,
  Contact: null,
  Service: StaffRoute.Services,
  Domain: StaffRoute.Domains,
  Invoice: StaffRoute.Invoices,
  Order: StaffRoute.Orders,
  Quote: StaffRoute.Quotes,
  Ticket: StaffRoute.Tickets,
  Project: StaffRoute.Projects,
  Server: null,
  Payment: StaffRoute.Transactions,
  Card: null,
  Mistake: StaffRoute.Mistakes,
};

/** The address of the list that has all of a kind, for whoever wants to see more of it. */
export const listOf = (kind: HitKind, search: string): string | null =>
  lists[kind]?.href({ search: { search } }) ?? null;

const joined = (...parts: ReadonlyArray<string>) => pipe(parts, Array.filter(String.isNonEmpty), Array.join(" · "));

export interface Shown {
  readonly href: string;
  readonly name: string;
  /** What tells it apart from others of the same name. */
  readonly about: string;
}

export const shown = ({ format, messages, translate }: Wording): ((hit: Hit) => Shown) =>
  Hit.match({
    Customer: ({ company, customer: { id, name }, email }) => ({
      href: StaffRoute.Customer.href({ params: { id } }),
      name,
      about: joined(company, email),
    }),
    Contact: ({ customer, email, id, name }) => ({
      href: StaffRoute.CustomerContacts.href({ params: { id: customer.id }, search: { edit: id } }),
      name,
      about: joined(email, customer.name),
    }),
    Service: ({ customer, service: { domain, id, product } }) => ({
      href: StaffRoute.Service.href({ params: { id } }),
      name: domain === null ? translate(product) : format.host(domain),
      about: joined(domain === null ? "" : translate(product), customer.name),
    }),
    Domain: ({ customer, id, name }) => ({
      href: StaffRoute.Domain.href({ params: { id } }),
      name: format.host(name),
      about: customer.name,
    }),
    Invoice: ({ customer, invoice: { id, number }, total }) => ({
      href: StaffRoute.Invoice.href({ params: { id } }),
      name: number ?? messages.document.invoice,
      about: joined(customer.name, format.money(total)),
    }),
    Order: ({ customer, order: { id, number } }) => ({
      href: StaffRoute.Order.href({ params: { id } }),
      name: number,
      about: customer.name,
    }),
    Quote: ({ id, number, recipient, subject }) => ({
      href: StaffRoute.Quote.href({ params: { id } }),
      name: number,
      about: joined(subject, recipient),
    }),
    Ticket: ({ id, number, requester, subject }) => ({
      href: StaffRoute.Ticket.href({ params: { id } }),
      name: subject,
      about: joined(number, requester),
    }),
    Project: ({ customer, id, title }) => ({
      href: StaffRoute.Project.href({ params: { id } }),
      name: title,
      about: customer?.name ?? "",
    }),
    Server: ({ hostname, id, name }) => ({
      href: StaffRoute.Server.href({ params: { id } }),
      name,
      about: format.host(hostname),
    }),
    Payment: ({ amount, customer, id, reference }) => ({
      href: StaffRoute.Transaction.href({ params: { id } }),
      name: reference,
      about: joined(customer.name, format.money(amount)),
    }),
    Card: ({ customer, label }) => ({
      href: StaffRoute.Customer.href({ params: { id: customer.id } }),
      name: label,
      about: customer.name,
    }),
    Mistake: ({ createdAt, method, path, trace }) => ({
      href: StaffRoute.Mistakes.href({ search: { search: trace } }),
      name: codeOf(trace),
      about: joined(`${method} ${path}`, format.instant(createdAt)),
    }),
  });

/** What else is about a hit names it by this. What has no page of its own cannot be named. */
export const relatedOf: (hit: Hit) => Related | null = Hit.match({
  Customer: ({ customer: { id } }) => Related.cases.Customer.make({ id }),
  Contact: () => null,
  Service: ({ service: { id } }) => Related.cases.Service.make({ id }),
  Domain: ({ id }) => Related.cases.Domain.make({ id }),
  Invoice: ({ invoice: { id } }) => Related.cases.Invoice.make({ id }),
  Order: ({ order: { id } }) => Related.cases.Order.make({ id }),
  Quote: ({ id }) => Related.cases.Quote.make({ id }),
  Ticket: ({ id }) => Related.cases.Ticket.make({ id }),
  Project: ({ id }) => Related.cases.Project.make({ id }),
  Server: ({ id }) => Related.cases.Server.make({ id }),
  Payment: ({ id }) => Related.cases.Payment.make({ id }),
  Card: () => null,
  Mistake: () => null,
});

/** Whose it is, if it belongs to anybody. */
export const holderOf: (hit: Hit) => string | null = Hit.match({
  Customer: ({ customer }) => customer.name,
  Contact: ({ customer }) => customer.name,
  Service: ({ customer }) => customer.name,
  Domain: ({ customer }) => customer.name,
  Invoice: ({ customer }) => customer.name,
  Order: ({ customer }) => customer.name,
  Quote: ({ recipient }) => recipient,
  Ticket: ({ requester }) => requester,
  Project: ({ customer }) => customer?.name ?? null,
  Server: () => null,
  Payment: ({ customer }) => customer.name,
  Card: ({ customer }) => customer.name,
  Mistake: () => null,
});

/** A link to a hit, by its name. */
export const HitLink = <M>(h: Html.H<M>, words: Wording, hit: Hit) => {
  const { href, name } = shown(words)(hit);
  return h.a.attr("href", href).children(name);
};

/** The state of a hit, for those that have one. */
export const HitBadge = <M>(h: Html.H<M>, words: Wording, hit: Hit) =>
  Hit.match(hit, {
    Customer: ({ status }) => CustomerBadge(h, words, status),
    Contact: () => null,
    Service: ({ status }) => ServiceBadge(h, words, status),
    Domain: ({ status }) => DomainBadge(h, words, status),
    Invoice: ({ invoice: { status } }) => InvoiceBadge(h, words, status),
    Order: ({ status }) => OrderBadge(h, words, status),
    Quote: ({ stage }) => QuoteBadge(h, words, stage),
    Ticket: ({ status }) => TicketBadge(h, words, status),
    Project: ({ status }) => ProjectBadge(h, words, status),
    Server: () => null,
    Payment: () => null,
    Card: () => null,
    Mistake: () => null,
  });
