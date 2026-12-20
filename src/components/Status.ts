/** The states of things, each in the colour that says whether someone has to care. */
import type { Html } from "effect/ui/html";

import type { HoldKind } from "#domain/Hold";
import type {
  CustomerStatus,
  DomainStatus,
  InvoiceStatus,
  IssueStatus,
  OrderStatus,
  QuoteStage,
  ServiceStatus,
  TicketStatus,
} from "#domain/Vocabulary";

import { Badge, type Mood } from "./Show.ts";
import type { Wording } from "./Words.ts";

type Vocabulary = Wording["messages"]["vocabulary"];

const badge =
  <State extends string>(
    names: (vocabulary: Vocabulary) => Readonly<Record<State, string>>,
    moods: Readonly<Record<State, Mood>>,
  ) =>
  <M>(h: Html.H<M>, { messages: { vocabulary } }: Wording, state: State) =>
    Badge(h, moods[state], names(vocabulary)[state]);

export const CustomerBadge = badge<CustomerStatus>((names) => names.customerStatus, {
  active: "good",
  inactive: "quiet",
  closed: "quiet",
});

export const InvoiceBadge = badge<InvoiceStatus>((names) => names.invoiceStatus, {
  draft: "quiet",
  unpaid: "warn",
  paid: "good",
  cancelled: "quiet",
  refunded: "quiet",
});

export const HoldBadge = badge<HoldKind>((names) => names.hold, { Payment: "quiet", Collections: "bad" });

export const QuoteBadge = badge<QuoteStage>((names) => names.quoteStage, {
  draft: "quiet",
  delivered: "warn",
  on_hold: "quiet",
  accepted: "good",
  lost: "quiet",
  withdrawn: "quiet",
});

export const OrderBadge = badge<OrderStatus>((names) => names.orderStatus, {
  pending: "warn",
  active: "good",
  cancelled: "quiet",
  fraud: "bad",
});

export const ServiceBadge = badge<ServiceStatus>((names) => names.serviceStatus, {
  pending: "warn",
  active: "good",
  suspended: "bad",
  terminated: "quiet",
  cancelled: "quiet",
  fraud: "bad",
});

export const DomainBadge = badge<DomainStatus>((names) => names.domainStatus, {
  pending: "warn",
  pending_transfer: "warn",
  active: "good",
  grace: "bad",
  expired: "bad",
  cancelled: "quiet",
  transferred_away: "quiet",
  fraud: "bad",
});

export const TicketBadge = badge<TicketStatus>((names) => names.ticketStatus, {
  open: "warn",
  answered: "good",
  customer_reply: "warn",
  on_hold: "quiet",
  in_progress: "quiet",
  closed: "quiet",
});

/** The same for whoever asked. To them, a ticket in which they wrote last is simply open. */
export const OwnTicketBadge = <M>(h: Html.H<M>, words: Wording, state: TicketStatus) =>
  TicketBadge(h, words, state === "customer_reply" ? "open" : state);

export const IssueBadge = badge<IssueStatus>((names) => names.issueStatus, {
  reported: "bad",
  investigating: "bad",
  in_progress: "warn",
  scheduled: "quiet",
  resolved: "good",
});
