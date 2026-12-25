/** What waits for whoever looks at the pages, by the page that has it. */
import { Array, Number } from "effect";
import { UiHttpApi } from "effect/ui";

import type { Overview } from "#domain/Reports";
import type { TicketCount } from "#domain/Support";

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

/** How much there is of each kind in the queue of whoever looks. */
export class CountQueue extends UiHttpApi.QueryService<CountQueue>()("staff/CountQueue", {
  ...queries,
  group: "planning",
  endpoint: "queueCounts",
}) {}

type Waiting = Readonly<Record<"Orders" | "Services" | "DomainFindings" | "Tickets" | "Health", number>>;

/** What waits on pages that they may not see did not come. An overdue invoice waits for its customer, so it is not among them. */
export const waitingOf = (counts: Overview, tickets: ReadonlyArray<typeof TicketCount.Type>): Waiting => ({
  Orders: counts.pendingOrders ?? 0,
  Services: counts.pendingServices ?? 0,
  DomainFindings: counts.domainFindings ?? 0,
  Tickets: Number.sumAll(Array.map(tickets, ({ count, meaning }) => (meaning === "waiting" ? count : 0))),
  Health: counts.failures ?? 0,
});
