/** The names of things. They lead to their pages whoever may open those. */
import type { Html } from "effect/ui/html";

import { InvoiceBadge } from "#components/Status";
import type { Wording } from "#components/Words";
import type { DomainId } from "#domain/Ids";
import type { CustomerName, GroupName, InvoiceName, OrderName, ServiceName, UserName } from "#domain/Reference";
import type { HostName } from "#domain/Text";

import { StaffRoute } from "./routes.ts";

/** What `Visit` says of the reader. */
interface Reader {
  readonly sees: (tag: StaffRoute["_tag"]) => boolean;
}

const link = <M>(h: Html.H<M>, isOpen: boolean, href: string, name: string) =>
  isOpen ? h.a.attr("href", href).children(name) : name;

/** The name of a group of customers, with its colour. */
export const GroupTag = <M>(h: Html.H<M>, { hue, name }: typeof GroupName.Type) =>
  h.span.class(hue === null ? "tag" : `tag tag-${hue}`).children(name);

/** A customer, with the group if it has a colour to be recognised by. */
export const CustomerLink = <M>(h: Html.H<M>, { sees }: Reader, { group, id, name }: typeof CustomerName.Type) =>
  h.span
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

/** An invoice with its state. A draft has no number, and the state says so. */
export const InvoiceLink = <M>(
  h: Html.H<M>,
  words: Wording,
  { sees }: Reader,
  { id, number, status }: typeof InvoiceName.Type,
) =>
  h.span
    .class("row")
    .children(
      link(h, sees("Invoice"), StaffRoute.Invoice.href({ params: { id } }), number ?? words.messages.document.invoice),
      InvoiceBadge(h, words, status),
    );

/** A service by its product, with its domain below. */
export const ServiceLink = <M>(
  h: Html.H<M>,
  { format, translate }: Wording,
  { sees }: Reader,
  { domain, id, product }: typeof ServiceName.Type,
) =>
  h.div(
    link(h, sees("Service"), StaffRoute.Service.href({ params: { id } }), translate(product)),
    domain !== null && h.div.class("faint small").children(format.host(domain)),
  );

export const DomainLink = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { sees }: Reader,
  { id, name }: { readonly id: DomainId; readonly name: HostName },
) => link(h, sees("Domain"), StaffRoute.Domain.href({ params: { id } }), format.host(name));
