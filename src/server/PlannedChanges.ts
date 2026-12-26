/**
 * Another plan or term that a service gets with its next renewal, as long as that has not come. Until the renewal is
 * billed it begins with the first day that is not, and follows that if it is moved.
 */
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { Array, Effect, Predicate, Struct } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import type { Choices } from "#domain/Choice";
import type { ServiceId } from "#domain/Ids";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const { orders, upgrades } = tables;

/** What a query of changes asks for to find those. */
export const isPlanned = {
  starts: "renewal",
  appliedOn: { isNull: true },
  withdrawnOn: { isNull: true },
} as const;

/** The same in a query of another kind, for a service or the services of a query around it. */
export const plannedOn = (id: ServiceId | typeof tables.services.id) =>
  and(
    eq(upgrades.serviceId, id),
    eq(upgrades.starts, "renewal"),
    isNull(upgrades.appliedOn),
    isNull(upgrades.withdrawnOn),
  );

/** Whether the first period with it is billed, so that nobody can take it back any more. */
export const isBilled = (
  { startsOn }: Pick<typeof upgrades.$inferSelect, "startsOn">,
  { nextInvoice }: Pick<typeof tables.services.$inferSelect, "nextInvoice">,
): boolean => Predicate.isNotNull(startsOn) && Predicate.isNotNull(nextInvoice) && startsOn < nextInvoice;

/** Whether a service is to get one. */
export const isComing = Effect.fnUntraced(function* (id: ServiceId) {
  const { read } = yield* Database;
  const found = yield* read.query.upgrades.findFirst({ columns: { id: true }, where: { serviceId: id, ...isPlanned } });
  return Predicate.isNotUndefined(found);
});

/** Has it begin on another day than the first one that was not billed. One that is billed already stays. */
export const bring = Effect.fnUntraced(function* (id: ServiceId, from: CalendarDate, to: CalendarDate) {
  const writer = yield* Writer;
  yield* writer
    .update(upgrades)
    .set({ startsOn: to })
    .where(and(plannedOn(id), gte(upgrades.startsOn, from)));
});

/** Whether two lists of choices have a value in common. */
const share = (some: Choices, others: Choices) =>
  Array.some(some, ({ value }) => Array.some(others, (other) => other.value === value));

/**
 * Has all changes that are still to come go on from other choices, such as another operating system that was installed
 * in the meantime: a change that would have kept what went keeps what came for it.
 */
export const follow = Effect.fnUntraced(function* (id: ServiceId, before: Choices, now: Choices) {
  const writer = yield* Writer;
  const gone = Array.difference(before, now);
  const come = Array.difference(now, before);
  const open = and(eq(upgrades.serviceId, id), isNull(upgrades.appliedOn), isNull(upgrades.withdrawnOn));
  const all = yield* writer.select({ id: upgrades.id, choices: upgrades.choices }).from(upgrades).where(open);
  yield* Effect.forEach(
    Array.filter(all, ({ choices }) => share(choices, gone)),
    ({ choices, id: upgrade }) =>
      writer
        .update(upgrades)
        .set({ choices: [...Array.difference(choices, gone), ...come] })
        .where(eq(upgrades.id, upgrade)),
    { discard: true },
  );
});

/** Has it come so many days later, also if it is billed. */
export const delay = Effect.fnUntraced(function* (id: ServiceId, days: number) {
  const writer = yield* Writer;
  yield* writer
    .update(upgrades)
    .set({ startsOn: sql`${upgrades.startsOn} + ${days}::integer` })
    .where(plannedOn(id));
});

/** Takes it back. Answers whether there was one. */
export const giveUp = Effect.fnUntraced(function* (id: ServiceId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const given = Array.map(
    yield* writer.update(upgrades).set({ withdrawnOn: today }).where(plannedOn(id)).returning({ id: upgrades.id }),
    Struct.get("id"),
  );
  if (!Array.isReadonlyArrayNonEmpty(given)) return false;
  yield* writer.update(orders).set({ status: "cancelled" }).where(inArray(orders.upgradeId, given));
  return true;
});
