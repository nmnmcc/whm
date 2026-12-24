/**
 * Another plan or term that a service gets with its next renewal, as long as that has not come. Until the renewal is
 * billed it begins with the first day that is not, and follows that if it is moved.
 */
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { CalendarDate } from "#domain/CalendarDate";
import type { ServiceId } from "#domain/Ids";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const { orders, upgrades } = tables;

/** What a query of changes asks for to find those. */
export const isPlanned = {
  starts: "renewal",
  appliedOn: { isNull: true },
  withdrawnOn: { isNull: true },
} as const;

export const plannedFor = (id: ServiceId) =>
  and(
    eq(upgrades.serviceId, id),
    eq(upgrades.starts, "renewal"),
    isNull(upgrades.appliedOn),
    isNull(upgrades.withdrawnOn),
  );

/** Has it begin on another day than the first one that was not billed. One that is billed already stays. */
export const bring = Effect.fnUntraced(function* (id: ServiceId, from: CalendarDate, to: CalendarDate) {
  const writer = yield* Writer;
  yield* writer
    .update(upgrades)
    .set({ startsOn: to })
    .where(and(plannedFor(id), gte(upgrades.startsOn, from)));
});

/** Has it come so many days later, also if it is billed. */
export const delay = Effect.fnUntraced(function* (id: ServiceId, days: number) {
  const writer = yield* Writer;
  yield* writer
    .update(upgrades)
    .set({ startsOn: sql`${upgrades.startsOn} + ${days}::integer` })
    .where(plannedFor(id));
});

/** Takes it back. Answers whether there was one. */
export const giveUp = Effect.fnUntraced(function* (id: ServiceId) {
  const writer = yield* Writer;
  const { today } = yield* Office;
  const given = Array.map(
    yield* writer.update(upgrades).set({ withdrawnOn: today }).where(plannedFor(id)).returning({ id: upgrades.id }),
    Struct.get("id"),
  );
  if (!Array.isReadonlyArrayNonEmpty(given)) return false;
  yield* writer.update(orders).set({ status: "cancelled" }).where(inArray(orders.upgradeId, given));
  return true;
});
