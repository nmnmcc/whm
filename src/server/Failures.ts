/** What wsctl could not do and staff have to look at: they are told by mail, and have it done again or do without. */
import { sql } from "drizzle-orm";
import { Effect } from "effect";

import { matterOf, type Job, taskOf, type Trouble } from "#domain/Job";
import type { FailureEntry } from "#domain/Logs";

import { Database, Writer } from "./database/Database.ts";
import { failures } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import { first, known } from "./Operation.ts";

/** Writes down a job that came to nothing, and what it was about in a word that staff know it by. Answers with its ID. */
export const record = Effect.fn("Failures.record")(function* (job: Job, subject: string, trouble: Trouble) {
  const writer = yield* Writer;
  const stored = yield* JobStore.seal(job);
  const { id } = yield* known(
    first(
      writer
        .insert(failures)
        .values({ ...stored, task: taskOf(job), matter: matterOf(job), subject, trouble })
        .returning({ id: failures.id }),
    ),
  );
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
