/** The names of things. They lead to their pages whoever may open those. */
import type { Html } from "effect/ui/html";

import { Breaking, Tag } from "#components/Show";
import { InvoiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { ConnectionKind } from "#domain/Connections";
import type { DomainId } from "#domain/Ids";
import { Matter } from "#domain/Matter";
import type { AccountKind, ModuleKind } from "#domain/Modules";
import type { CustomerName, GroupName, InvoiceName, OrderName, ServiceName, UserName } from "#domain/Reference";
import type { HostName } from "#domain/Text";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import { counted } from "#localization/Counted";

import { StaffRoute } from "./routes.ts";

/** What `Visit` says of the reader. */
export interface Reader {
  readonly sees: (tag: StaffRoute["_tag"]) => boolean;
}

/** The page of a record, and what it is called among the pages. */
export const pageOf = Matter.match({
  Order: ({ id }) => ({ tag: "Order", href: StaffRoute.Order.href({ params: { id } }) }) as const,
  Quote: ({ id }) => ({ tag: "Quote", href: StaffRoute.Quote.href({ params: { id } }) }) as const,
  Ticket: ({ id }) => ({ tag: "Ticket", href: StaffRoute.Ticket.href({ params: { id } }) }) as const,
  Project: ({ id }) => ({ tag: "Project", href: StaffRoute.Project.href({ params: { id } }) }) as const,
  Payment: ({ id }) => ({ tag: "Transactions", href: StaffRoute.Transaction.href({ params: { id } }) }) as const,
  Billable: ({ id }) => ({ tag: "Billable", href: StaffRoute.Billable.href({ params: { id } }) }) as const,
  Server: ({ id }) => ({ tag: "Server", href: StaffRoute.Server.href({ params: { id } }) }) as const,
  Service: ({ id }) => ({ tag: "Service", href: StaffRoute.Service.href({ params: { id } }) }) as const,
  Domain: ({ id }) => ({ tag: "Domain", href: StaffRoute.Domain.href({ params: { id } }) }) as const,
  Invoice: ({ id }) => ({ tag: "Invoice", href: StaffRoute.Invoice.href({ params: { id } }) }) as const,
  Customer: ({ id }) => ({ tag: "Customer", href: StaffRoute.Customer.href({ params: { id } }) }) as const,
  MailAccount: ({ id }) => ({ tag: "MailAccount", href: StaffRoute.MailAccount.href({ params: { id } }) }) as const,
});

const link = <M>(h: Html.H<M>, isOpen: boolean, href: string, name: string) =>
  isOpen ? h.a.attr("href", href).children(name) : name;

/** The name of a group of customers, with its colour. */
export const GroupTag = <M>(h: Html.H<M>, { hue, name }: typeof GroupName.Type) => Tag(h, hue, name);

/**
 * A customer, with the group if it has a colour to be recognised by. Only an erased account has no name, and there is
 * nothing to see of it.
 */
export const CustomerLink = <M>(
  h: Html.H<M>,
  words: Wording,
  { sees }: Reader,
  { group, id, name }: typeof CustomerName.Type,
) =>
  name === ""
    ? h.span.class("faint").children(words.messages.common.erased)
    : h.span
        .class("row")
        .children(
          link(h, sees("Customer"), StaffRoute.Customer.href({ params: { id } }), name),
          group !== null && group.hue !== null && h.small(GroupTag(h, group)),
        );

/** Someone who signs in on the side of customers. */
export const UserLink = <M>(h: Html.H<M>, { sees }: Reader, { id, name }: typeof UserName.Type) =>
  link(h, sees("User"), StaffRoute.User.href({ params: { id } }), name);

export const OrderLink = <M>(h: Html.H<M>, { sees }: Reader, { id, number }: typeof OrderName.Type) =>
  link(h, sees("Order"), StaffRoute.Order.href({ params: { id } }), number);

/** An invoice by its number. */
export const InvoiceNumber = <M>(
  h: Html.H<M>,
  words: Wording,
  { sees }: Reader,
  { id, number }: Pick<typeof InvoiceName.Type, "id" | "number">,
) => link(h, sees("Invoice"), StaffRoute.Invoice.href({ params: { id } }), number ?? words.messages.document.invoice);

/** The same with its state, where nothing else tells it. */
export const InvoiceLink = <M>(h: Html.H<M>, words: Wording, reader: Reader, invoice: typeof InvoiceName.Type) =>
  h.span.class("row").children(InvoiceNumber(h, words, reader, invoice), InvoiceBadge(h, words, invoice.status));

/** A service by its product and how many there are of it, with its domain below. */
export const ServiceLink = <M>(
  h: Html.H<M>,
  words: Wording,
  { sees }: Reader,
  { domain, id, product, quantity = 1 }: typeof ServiceName.Type & { readonly quantity?: number },
) =>
  h.div(
    link(
      h,
      sees("Service"),
      StaffRoute.Service.href({ params: { id } }),
      counted(words, words.translate(product), quantity),
    ),
    domain !== null && h.div.class("faint small").children(Breaking(h, words.format.host(domain))),
  );

/** The same as a text. */
export const serviceTitle = (
  { format, translate }: Wording,
  { sales }: StaffTexts,
  { domain, product }: Pick<typeof ServiceName.Type, "domain" | "product">,
) => (domain === null ? translate(product) : sales.named(translate(product), format.host(domain)));

export const DomainLink = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { sees }: Reader,
  { id, name }: { readonly id: DomainId; readonly name: HostName },
) => link(h, sees("Domain"), StaffRoute.Domain.href({ params: { id } }), format.host(name));

/** A page on which wsctl learns how to reach another system. */
export interface ModulePlace {
  readonly tag: "Connection" | "Servers" | "TaxRules";
  readonly href: string;
}

/** The connections of one kind. */
export const connectionsOf = (kind: ConnectionKind): string => StaffRoute.Connections.href({ search: { kind } });

const accountPlace =
  (kind: AccountKind) =>
  (name: string): ModulePlace => ({ tag: "Connection", href: StaffRoute.Connection.href({ params: { kind, name } }) });

/** Where a module of each kind is set up. A panel has servers, and no settings of its own. */
export const modulePlace: { readonly [Kind in ModuleKind]: (name: string) => ModulePlace } = {
  gateway: accountPlace("gateway"),
  authority: accountPlace("authority"),
  registrar: accountPlace("registrar"),
  accessPoint: accountPlace("accessPoint"),
  panel: () => ({ tag: "Servers", href: StaffRoute.Servers.href() }),
};
