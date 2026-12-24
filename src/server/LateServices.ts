/**
 * Which services are late, as the database is asked: for the daily work, which
 * suspends and ends them, and for whoever looks for them in a list. On which
 * day that happens to each of them is in `Ahead`.
 */
import * as CalendarDate from "#domain/CalendarDate";
import { BilledServiceStatus, RunningServiceStatus } from "#domain/Vocabulary";

/**
 * What is true of a service that nobody has paid for since so many days, or for
 * what it has besides its time (see `Services.lateSince`).
 */
export const unpaidFor = (days: number, today: CalendarDate.CalendarDate) => {
  const since = { lt: today, lte: CalendarDate.addDays(today, -days) };
  const isOwed = { standing: "billed", invoice: { status: "unpaid" } } as const;
  const isOwedSince = { standing: "billed", invoice: { status: "unpaid", dueOn: since } } as const;
  return {
    OR: [
      { nextDue: since, lines: { kind: "service", ...isOwed } } as const,
      { nextDue: { isNull: true }, lines: { kind: "service", ...isOwedSince } } as const,
      { upgrades: { appliedOn: { isNotNull: true }, lines: isOwedSince } } as const,
      { meters: { lines: isOwedSince } },
    ],
  };
};

/**
 * What is true of a service that runs and is suspended for what it is late with since so many days, or for an add-on
 * without which it does not run. Whom staff have exempted is not among them, nor, on the day itself, what they spare
 * until a later one.
 */
export const suspendedAfter = (
  days: number,
  today: CalendarDate.CalendarDate,
  { isToday }: { readonly isToday: boolean },
) => {
  const isLate = {
    status: { in: [...BilledServiceStatus.literals] },
    overdueExempt: false,
    AND: [
      unpaidFor(days, today),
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
