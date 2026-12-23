/**
 * What services use of their servers, kept day by day. The daily work has
 * each server asked once a day; what a panel does not tell is not kept.
 * Charging for what is used beyond a limit reads it from here.
 */
import { and, asc, between, eq } from "drizzle-orm";
import { Array, Effect, Option, Order, pipe, Predicate } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ServerId, ServiceId } from "#domain/Ids";
import type { Usage, UsageDay } from "#domain/Services";
import type { Span } from "#domain/Spans";
import { RunningServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { inquiry, Office, operation } from "./Operation.ts";
import * as Provisioning from "./Provisioning.ts";
import * as Services from "./Services.ts";

const megabytes = (size: number | null) => (size === null ? null : Math.round(size));

/** Keeps what a service used on a day. Asked again on the same day, the panel's newer answer counts. */
export const record = Effect.fn("Usage.record")(function* (
  serviceId: ServiceId,
  day: CalendarDate.CalendarDate,
  usage: Usage,
) {
  const writer = yield* Writer;
  const values = {
    diskMegabytes: megabytes(usage.diskMegabytes),
    diskLimit: megabytes(usage.diskLimit),
    trafficMegabytes: megabytes(usage.trafficMegabytes),
    trafficLimit: megabytes(usage.trafficLimit),
  };
  yield* writer
    .insert(tables.usageDays)
    .values({ serviceId, day, ...values })
    .onConflictDoUpdate({ target: [tables.usageDays.serviceId, tables.usageDays.day], set: values });
});

/** The days of a span on which a service was asked, the earliest first. */
export const during = Effect.fn("Usage.during")(function* (serviceId: ServiceId, { from, until }: Span) {
  const { read } = yield* Database;
  const { usageDays } = tables;
  const rows = yield* read
    .select()
    .from(usageDays)
    .where(and(eq(usageDays.serviceId, serviceId), between(usageDays.day, from, until)))
    .orderBy(asc(usageDays.day));
  return Array.map(rows, ({ serviceId: _service, ...day }): UsageDay => day);
});

/** The largest of the sizes that the panel told. */
const most = (sizes: ReadonlyArray<number | null>): number | null =>
  Array.match(Array.filter(sizes, Predicate.isNotNull), {
    onEmpty: () => null,
    onNonEmpty: (told) => Array.max(told, Order.Number),
  });

/** What a service used on each of the last 30 days on which its panel was asked. */
export const lately = Effect.fn("Usage.lately")(function* (serviceId: ServiceId) {
  const { today } = yield* Office;
  yield* Services.subjectOf(serviceId);
  return yield* during(serviceId, { from: CalendarDate.addDays(today, -29), until: today });
});

/**
 * The most that a service used of each in a span, with the limits of its last
 * day there. Nothing if it was never asked then.
 */
export const highest = (serviceId: ServiceId, span: Span) =>
  Effect.map(during(serviceId, span), (days): Option.Option<Usage> =>
    Array.isReadonlyArrayNonEmpty(days)
      ? Option.some({
          diskMegabytes: most(Array.map(days, ({ diskMegabytes }) => diskMegabytes)),
          diskLimit: Array.lastNonEmpty(days).diskLimit,
          trafficMegabytes: most(Array.map(days, ({ trafficMegabytes }) => trafficMegabytes)),
          trafficLimit: Array.lastNonEmpty(days).trafficLimit,
        })
      : Option.none(),
  );

/**
 * Asks the panel of a server what each of its running services uses, and keeps
 * it for the day. One that does not answer is left out; the others are kept.
 */
export const readServer = Effect.fn("Usage.readServer")(function* (serverId: ServerId, day: CalendarDate.CalendarDate) {
  const { read } = yield* Database;
  const services = yield* inquiry(
    read.query.services.findMany({
      where: { serverId, status: { in: [...RunningServiceStatus.literals] } },
      columns: { id: true, customerId: true },
    }),
  );
  yield* Effect.forEach(
    services,
    (subject) =>
      pipe(
        Provisioning.usageUnlogged(subject),
        Effect.flatMap((usage) => operation(record(subject.id, day, usage))),
        Effect.catchTag(["ModuleError", "Refused"], (error) =>
          Effect.logWarning("What a service uses could not be read", { service: subject.id, error }),
        ),
      ),
    { discard: true },
  );
});
