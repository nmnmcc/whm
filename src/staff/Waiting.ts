/** What waits for whoever looks at the pages, by the page that has it. */
import { Array, Number } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Overview } from "#domain/Reports";
import type { TicketCount } from "#domain/Support";
import { isWaitingTicket } from "#domain/Vocabulary";

import { queries } from "./Client.ts";

export class GetCounts extends UiHttpApi.QueryService<GetCounts>()("staff/GetCounts", {
  ...queries,
  group: "overview",
  endpoint: "counts",
}) {}
/** Departments have tickets of their own, so these are counted for whoever looks. */
export class CountTickets extends UiHttpApi.QueryService<CountTickets>()("staff/CountTickets", {
  ...queries,
  group: "staffTickets",
  endpoint: "counts",
}) {}

type Waiting = Readonly<
  Record<"Orders" | "Services" | "DomainFindings" | "CancelRequests" | "Tickets" | "Failures", number>
>;

/** An overdue invoice waits for its customer, so it is not among them. */
export const waitingOf = (counts: Overview, tickets: ReadonlyArray<typeof TicketCount.Type>): Waiting => ({
  Orders: counts.pendingOrders,
  Services: counts.pendingServices,
  DomainFindings: counts.domainFindings,
  CancelRequests: counts.cancelRequests,
  Tickets: Number.sumAll(Array.map(tickets, ({ count, status }) => (isWaitingTicket(status) ? count : 0))),
  Failures: counts.failures,
});
