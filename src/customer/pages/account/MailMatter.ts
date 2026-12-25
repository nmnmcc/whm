/** What a mail is about: what it is called, where it is, and how it stands. */
import type { Html } from "effect/ui/html";

import {
  DomainBadge,
  InvoiceBadge,
  OwnOrderBadge,
  OwnTicketBadge,
  ProjectBadge,
  QuoteBadge,
  ServiceBadge,
} from "#components/Status";
import type { Wording } from "#components/Words";
import { OwnMatter } from "#domain/OwnMatter";
import type { ServiceName } from "#domain/Reference";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";

interface Reads {
  readonly words: Wording;
  readonly texts: CustomerTexts;
}

/** A service that has a domain is known by it. */
export const serviceTitle = (
  { format, translate }: Wording,
  { domain, product }: Pick<typeof ServiceName.Type, "domain" | "product">,
): string => (domain === null ? translate(product) : format.host(domain));

/** What tells a mail from others of its kind, in a few words. */
export const hintOf = (words: Wording, matter: OwnMatter): string =>
  OwnMatter.match(matter, {
    Invoice: ({ total }) => words.format.money(total),
    Order: ({ number }) => number,
    Quote: ({ number }) => number,
    Service: (service) => serviceTitle(words, service),
    Domain: ({ name }) => words.format.host(name),
    Ticket: ({ subject }) => subject,
    Project: ({ title }) => title,
  });

export const wayTo = ({ texts, words }: Reads, matter: OwnMatter): { readonly label: string; readonly href: string } =>
  OwnMatter.match(matter, {
    Invoice: ({ id, number }) => ({
      label: texts.billing.invoice.title(number ?? ""),
      href: CustomerRoute.Invoice.href({ params: { id } }),
    }),
    Order: ({ id, number }) => ({
      label: texts.orders.title(number),
      href: CustomerRoute.Order.href({ params: { id } }),
    }),
    Quote: ({ id, number }) => ({
      label: texts.account.mails.quote(number),
      href: CustomerRoute.Quote.href({ params: { id } }),
    }),
    Service: ({ id }) => ({ label: hintOf(words, matter), href: CustomerRoute.Service.href({ params: { id } }) }),
    Domain: ({ name }) => ({ label: hintOf(words, matter), href: CustomerRoute.Domain.href({ params: { name } }) }),
    Ticket: ({ number }) => ({
      label: texts.projects.ticket(number),
      href: CustomerRoute.Ticket.href({ params: { number } }),
    }),
    Project: ({ id, title }) => ({ label: title, href: CustomerRoute.Project.href({ params: { id } }) }),
  });

export const MatterBadge = <M>(h: Html.H<M>, words: Wording, matter: OwnMatter) =>
  OwnMatter.match(matter, {
    Invoice: ({ status }) => InvoiceBadge(h, words, status),
    Order: ({ status }) => OwnOrderBadge(h, words, status),
    Quote: ({ stage }) => QuoteBadge(h, words, stage),
    Service: ({ status }) => ServiceBadge(h, words, status),
    Domain: ({ status }) => DomainBadge(h, words, status),
    Ticket: ({ status }) => OwnTicketBadge(h, words, status),
    Project: ({ status }) => ProjectBadge(h, words, status),
  });
