/** What wsctl could not do and staff have to look at: they are told by mail, and have it done again or do without. */
import { eq, sql } from "drizzle-orm";
import { Effect } from "effect";

import { matterOf, type Job, taskOf } from "#domain/Job";
import type { FailureEntry } from "#domain/Logs";
import type { GatewayName } from "#domain/Modules";
import { MoneyMoved } from "#domain/MoneyMoved";
import type { Trouble } from "#domain/Trouble";

import { Database, Writer } from "./database/Database.ts";
import { failures } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import { first } from "./Operation.ts";

const nameOfPayment = (gateway: string, reference: string) => `${gateway}/Paid/${reference}`;

/** What tells money that has moved from any other. A dispute moves some each time that it is decided. */
const nameOfMoved = (gateway: GatewayName, event: MoneyMoved) =>
  MoneyMoved.match(event, {
    Paid: ({ reference }) => nameOfPayment(gateway, reference),
    Refunded: ({ reference }) => `${gateway}/Refunded/${reference}`,
    Disputed: ({ reference, state }) => `${gateway}/Disputed/${state}/${reference}`,
  });

/** Whether a payment has arrived that is not booked. */
export const isUnbooked = Effect.fn("Failures.isUnbooked")(function* (gateway: string, reference: string) {
  const { read } = yield* Database;
  return (yield* read.$count(failures, eq(failures.moved, nameOfPayment(gateway, reference)))) > 0;
});

/**
 * Writes down a job that came to nothing, and what it was about in a word that staff know it by. Answers with its ID, or
 * with nothing if it is about money that is written down already.
 */
export const record = Effect.fn("Failures.record")(function* (job: Job, subject: string, trouble: Trouble) {
  const writer = yield* Writer;
  const stored = yield* JobStore.seal(job);
  const moved = job._tag === "Book" ? nameOfMoved(job.gateway, job.event) : null;
  const written = yield* first(
    writer
      .insert(failures)
      .values({ ...stored, task: taskOf(job), matter: matterOf(job), subject, moved, trouble })
      .onConflictDoNothing({ target: failures.moved })
      .returning({ id: failures.id }),
  );
  if (written === undefined) return undefined;
  const { id } = written;
  // A mail about mail that cannot be sent would not be sent either.
  if (job._tag !== "Mail") yield* mailStaff({ _tag: "StaffFailure", failureId: id });
  return id;
});

/** What could not be done for some records, the latest first. */
export const about = Effect.fn("Failures.about")(function* (ids: ReadonlyArray<string>) {
  const { read } = yield* Database;
  const found: ReadonlyArray<FailureEntry> = yield* read.query.failures.findMany({
    columns: { id: true, task: true, subject: true, matter: true, trouble: true, createdAt: true },
    where: { RAW: ({ matter }) => sql`${matter} ->> 'id' = any(${sql.param([...ids])}::text[])` },
    orderBy: { id: "desc" },
  });
  return found;
});
