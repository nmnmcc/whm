/**
 * What staff have the daily work leave alone until a later day. The charge of an invoice and the suspension of a
 * service are not here: the one is a hold of the invoice, and the other a day of the service.
 */
import { Array, Effect, HashSet, Schema } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { PostponableTask } from "#domain/DailySchedule";
import type { DailyTask } from "#domain/DailyWork";

import { idOf, type Subject } from "./DailyHistory.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const isPostponable = Schema.is(PostponableTask);

/** What of them decides on the day of a task, beside a record. */
export const ofPostponements = { columns: { task: true, until: true } } as const;
type Postponed = Pick<typeof tables.postponements.$inferSelect, "task" | "until">;

/** Moves a day on which a task does something for a record to the one until which staff have it wait. */
export const movedBy =
  (postponements: ReadonlyArray<Postponed>, task: PostponableTask) =>
  (day: CalendarDate.CalendarDate): CalendarDate.CalendarDate =>
    Array.reduce(
      Array.filter(postponements, (one) => one.task === task),
      day,
      (latest, { until }) => CalendarDate.max(latest, until),
    );

/** Tells whether a task leaves a record alone today. */
export const leftAlone = Effect.fn("Postponements.leftAlone")(function* (task: DailyTask) {
  if (!isPostponable(task)) return () => false;
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.postponements.findMany({ where: { task, until: { gt: today } } });
  const ids = HashSet.fromIterable(
    Array.flatMap(found, ({ customerId, domainId, invoiceId, orderId, serviceId }) =>
      Array.fromNullishOr<string | null>(customerId ?? domainId ?? invoiceId ?? orderId ?? serviceId),
    ),
  );
  return (subject: Subject) => HashSet.has(ids, idOf(subject));
});

/** Has a task leave a record alone until a day, whatever was said about it before. */
export const put = Effect.fn("Postponements.put")(function* (
  task: PostponableTask,
  subject: Subject,
  until: CalendarDate.CalendarDate,
) {
  const writer = yield* Writer;
  const { postponements } = tables;
  yield* writer
    .insert(postponements)
    .values({ task, ...subject, until })
    .onConflictDoUpdate({
      target: [
        postponements.task,
        postponements.customerId,
        postponements.invoiceId,
        postponements.orderId,
        postponements.serviceId,
        postponements.domainId,
      ],
      set: { until },
    });
});
