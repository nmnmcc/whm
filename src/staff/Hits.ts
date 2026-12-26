/** What was found, as people see it: a link, what one recognises it by, and its state. */
import { Array, pipe, String } from "effect";
import type { Html } from "effect/ui/html";

import type { IconName } from "#components/Icon";
import {
  CustomerBadge,
  DisputeBadge,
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

import { Recurring } from "./pages/sales/Recurring.ts";
import { StaffRoute } from "./routes.ts";

/** The name of each kind is that of its page, if it has one. */
export const kindNames = ({ logs, search, titles }: StaffTexts): Readonly<Record<HitKind, string>> => ({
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
  Billable: titles.Billables,
  Card: search.cards,
  Dispute: titles.Disputes,
  Mistake: logs.kinds.Mistake,
});

/** What one of each kind is called. */
export const nounOfHit = ({ search: { nouns }, titles }: StaffTexts): Readonly<Record<HitKind, string>> => ({
  Customer: titles.Customer,
  Contact: nouns.contact,
  Service: titles.Service,
  Domain: titles.Domain,
  Invoice: titles.Invoice,
  Order: titles.Order,
  Quote: titles.Quote,
  Ticket: titles.Ticket,
  Project: titles.Project,
  Server: titles.Server,
  Payment: nouns.payment,
  Billable: titles.Billable,
  Card: nouns.card,
  Dispute: titles.Dispute,
  Mistake: nouns.mistake,
});

/** What stands before one of each kind. */
export const iconOfHit: Readonly<Record<HitKind, IconName>> = {
  Customer: "customer",
  Contact: "team",
  Service: "server",
  Domain: "domain",
  Invoice: "invoice",
  Order: "order",
  Quote: "file",
  Ticket: "ticket",
  Project: "board",
  Server: "server",
  Payment: "payment",
  Billable: "file",
  Dispute: "warning",
  Card: "payment",
  Mistake: "bug",
};

const joined = (...parts: ReadonlyArray<string>) => pipe(parts, Array.filter(String.isNonEmpty), Array.join(" · "));

export interface Shown {
  readonly href: string;
  readonly name: string;
  /** What tells it apart from others of the same name, besides whose it is. */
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
      about: email,
    }),
    Service: ({ service: { domain, id, product } }) => ({
      href: StaffRoute.Service.href({ params: { id } }),
      name: domain === null ? translate(product) : format.host(domain),
      about: domain === null ? "" : translate(product),
    }),
    Domain: ({ id, name }) => ({
      href: StaffRoute.Domain.href({ params: { id } }),
      name: format.host(name),
      about: "",
    }),
    Invoice: ({ invoice: { id, number } }) => ({
      href: StaffRoute.Invoice.href({ params: { id } }),
      name: number ?? messages.document.invoice,
      about: "",
    }),
    Order: ({ order: { id, number } }) => ({
      href: StaffRoute.Order.href({ params: { id } }),
      name: number,
      about: "",
    }),
    Quote: ({ id, number, subject }) => ({
      href: StaffRoute.Quote.href({ params: { id } }),
      name: number,
      about: subject,
    }),
    Ticket: ({ id, number, subject }) => ({
      href: StaffRoute.Ticket.href({ params: { id } }),
      name: subject,
      about: number,
    }),
    Project: ({ id, title }) => ({
      href: StaffRoute.Project.href({ params: { id } }),
      name: title,
      about: "",
    }),
    Server: ({ hostname, id, name }) => ({
      href: StaffRoute.Server.href({ params: { id } }),
      name,
      about: format.host(hostname),
    }),
    Payment: ({ id, reference }) => ({
      href: StaffRoute.Transaction.href({ params: { id } }),
      name: reference,
      about: "",
    }),
    Billable: ({ description, id }) => ({
      href: StaffRoute.Billable.href({ params: { id } }),
      name: description,
      about: "",
    }),
    Dispute: ({ id, reference }) => ({
      href: StaffRoute.Dispute.href({ params: { id } }),
      name: reference,
      about: "",
    }),
    Card: ({ customer, label }) => ({
      href: StaffRoute.Customer.href({ params: { id: customer.id } }),
      name: label,
      about: "",
    }),
    Mistake: ({ createdAt, id, method, path, trace }) => ({
      href: StaffRoute.LogEntry.href({ params: { id } }),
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
  Billable: ({ id }) => Related.cases.Billable.make({ id }),
  Dispute: () => null,
  Card: () => null,
  Mistake: () => null,
});

/** Whose it is, if it belongs to anybody. A customer belongs to nobody. */
export const holderOf: (hit: Hit) => string | null = Hit.match({
  Customer: () => null,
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
  Billable: ({ customer }) => customer.name,
  Dispute: ({ customer }) => customer.name,
  Card: ({ customer }) => customer.name,
  Mistake: () => null,
});

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** What it costs, or how much it is about. */
export const amountOf = <M>(h: Html.H<M>, { texts, words }: Reads, hit: Hit) => {
  const { format, messages } = words;
  return Hit.match(hit, {
    Customer: () => null,
    Contact: () => null,
    Service: ({ cycle, recurring }) => Recurring(h, words, recurring, messages.vocabulary.cycle[cycle]),
    Domain: ({ recurring, years }) => Recurring(h, words, recurring, texts.sales.order.years(format.count(years))),
    Invoice: ({ total }) => format.money(total),
    Order: ({ total }) => format.money(total),
    Quote: () => null,
    Ticket: () => null,
    Project: () => null,
    Server: () => null,
    Payment: ({ amount }) => format.money(amount),
    Billable: ({ amount }) => format.money(amount),
    Dispute: ({ amount }) => format.money(amount),
    Card: () => null,
    Mistake: () => null,
  });
};

/** The same in one line, for a list that has no columns: what tells it apart, whose it is, and how much it is about. */
export const summaryOf = (words: Wording, hit: Hit): string =>
  joined(
    shown(words)(hit).about,
    holderOf(hit) ?? "",
    Hit.isAnyOf(["Invoice", "Order"])(hit)
      ? words.format.money(hit.total)
      : Hit.isAnyOf(["Payment", "Billable", "Dispute"])(hit)
        ? words.format.money(hit.amount)
        : "",
  );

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
    Billable: () => null,
    Dispute: ({ state }) => DisputeBadge(h, words, state),
    Card: () => null,
    Mistake: () => null,
  });
