/** What is agreed for later: the price that a service or a domain has from the day of a planned change on. */
import type { CalendarDate } from "#domain/CalendarDate";
import type { Agreed } from "#domain/Discount";
import type { Money } from "#domain/Money";
import type { PlannedPrice } from "#domain/Prices";

import { Database } from "./database/Database.ts";
import type { Renewable } from "./Invoices.ts";

const planned = {
  columns: { next: true, firstOn: true },
  with: { change: { columns: { day: true } } },
} as const;

/** What a query of services or domains asks for besides, to know what each costs later. */
export const withPlanned = { planned } as const;

export interface Planned {
  readonly next: Agreed;
  /** The first day of the first period that costs it, as it was when it was planned. */
  readonly firstOn: CalendarDate;
  readonly change: { readonly day: CalendarDate };
}

/** What a period costs that begins on a day. */
export const agreedFor = (agreed: Agreed, later: Planned | null, start: CalendarDate): Agreed =>
  later !== null && start >= later.change.day ? later.next : agreed;

/** What somebody is told of it who has the service or domain. */
export const plannedView = (later: Planned | null, due: (agreed: Agreed) => Money): PlannedPrice | null =>
  later === null ? null : { price: due(later.next), from: later.firstOn };

/** What is planned for a service or a domain. */
export const plannedFor = (what: Renewable) =>
  Database.use(({ read }) => read.query.repricedItems.findFirst({ where: { ...what, state: "planned" }, ...planned }));
