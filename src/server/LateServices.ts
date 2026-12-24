/**
 * Which services are late, as the database is asked: for the daily work, which
 * suspends and ends them, and for whoever looks for them in a list. On which
 * day that happens to each of them is in `Ahead`.
 */
import { type RelationsFilter, sql } from "drizzle-orm";
import { Array, Order } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { InvoiceId } from "#domain/Ids";
import { BilledServiceStatus, RunningServiceStatus } from "#domain/Vocabulary";

import type { relations } from "./database/relations.ts";
import type { invoices, services } from "./database/schema/index.ts";

/** What the database is asked of invoices. */
export type Condition = RelationsFilter<typeof relations.invoices, typeof relations>;

/** What the database is asked of services. */
export type ServiceCondition = RelationsFilter<typeof relations.services, typeof relations>;

/** What is unpaid, whether or not anything is done about it. */
const open: Condition = { status: "unpaid" };

/**
 * What services are stopped for: nobody pays it, and no money for it is waited for, or not any more. Those that are
 * released are on hold no more, although that is not written down yet.
 */
export const unawaited = (released: ReadonlyArray<InvoiceId>): Condition => ({
  ...open,
  OR: [
    { hold: { isNull: true } },
    { RAW: ({ hold }: Pick<typeof invoices, "hold">) => sql`${hold}->>'_tag' = 'Collections'` },
    { id: { in: [...released] } },
  ],
});

/**
 * What is true of a service that nobody has paid for since so many days, or for
 * what it has besides its time (see `Services.lateSince`).
 */
export const unpaidFor = (
  days: number,
  today: CalendarDate.CalendarDate,
  invoice: Condition = open,
): ServiceCondition => {
  const since = { lt: today, lte: CalendarDate.addDays(today, -days) };
  const isOwed = { standing: "billed", invoice } as const;
  const isOwedSince = { standing: "billed", invoice: { ...invoice, dueOn: since } } as const;
  return {
    OR: [
      { nextDue: since, lines: { kind: "service", ...isOwed } } as const,
      { nextDue: { isNull: true }, lines: { kind: "service", ...isOwedSince } } as const,
      { upgrades: { appliedOn: { isNotNull: true }, lines: isOwedSince } } as const,
      { meters: { lines: isOwedSince } },
    ],
  };
};

interface About<Service> {
  readonly service: Service | null;
}
interface Line<Service> extends About<Service> {
  readonly upgrade: About<Service> | null;
  readonly meter: About<Service> | null;
}

/** What a line of an invoice is for, if that is a service: its time, a change of it, or what was used of it. */
export const serviceIn = <Service>({ meter, service, upgrade }: Line<Service>): Service | null =>
  service ?? upgrade?.service ?? meter?.service ?? null;

type Spared = Pick<typeof services.$inferSelect, "remindsWhileSpared" | "spareUntil">;

/**
 * The last day on which nobody is reminded of an invoice, by what each of its lines is for. There is none unless staff
 * spare all of it, and do so without a word.
 */
export const quietUntil = (lines: ReadonlyArray<Spared | null>): CalendarDate.CalendarDate | null => {
  const days = Array.flatMap(lines, (service) =>
    service === null || service.spareUntil === null || service.remindsWhileSpared ? [] : [service.spareUntil],
  );
  return days.length === lines.length && Array.isReadonlyArrayNonEmpty(days) ? Array.min(days, Order.String) : null;
};

/**
 * What is true of a service that runs and is suspended for what it is late with since so many days, or for an add-on
 * without which it does not run. Whom staff have exempted is not among them, nor, on the day itself, what they spare
 * until a later one, nor that for which money is waited for.
 */
export const suspendedAfter = (
  days: number,
  today: CalendarDate.CalendarDate,
  released: ReadonlyArray<InvoiceId> | null,
): ServiceCondition => {
  const isToday = released !== null;
  const isLate = {
    status: { in: [...BilledServiceStatus.literals] },
    overdueExempt: false,
    AND: [
      unpaidFor(days, today, isToday ? unawaited(released) : open),
      ...(isToday ? [{ OR: [{ spareUntil: { isNull: true } } as const, { spareUntil: { lt: today } }] }] : []),
    ],
  };
  return {
    status: { in: [...RunningServiceStatus.literals] },
    OR: [isLate, { addons: { ...isLate, product: { suspendsParent: true } } }],
    customer: {
      overdueExempt: false,
      OR: [{ groupId: { isNull: true } } as const, { group: { overdueExempt: false } }],
    },
  };
};
