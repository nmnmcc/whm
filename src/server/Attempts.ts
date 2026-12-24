/**
 * How the jobs went that did not succeed so far, from the first try to the last. The queue counts the tries and is not
 * told why they failed, so that is kept beside it: until the job is done, or is given up and takes it along.
 */
import { eq, sql } from "drizzle-orm";
import { Array, Effect, String } from "effect";

import type { FailureId } from "#domain/Ids";
import type { Names } from "#domain/Job";
import type { JobAttempt } from "#domain/Logs";

import { Writer } from "./database/Database.ts";
import { attempts } from "./database/schema/index.ts";
import type { Turn } from "./Jobs.ts";

const prefix = "again:";

/** The ID in the queue of a job that staff have done again. What was tried before counts as well. */
export const again = (id: FailureId): string => `${prefix}${id}`;

/** Whether anything can be known of a job already. Of most there is nothing, as they succeed the first time. */
export const isTried = ({ attempt, id }: Turn): boolean => attempt > 1 || String.startsWith(prefix)(id);

/** Adds some tries to those of a job. */
export const add = Effect.fn("Attempts.add")(function* (jobId: string, names: Names, made: ReadonlyArray<JobAttempt>) {
  const writer = yield* Writer;
  yield* writer
    .insert(attempts)
    .values({ jobId, names, made })
    .onConflictDoUpdate({ target: attempts.jobId, set: { made: sql`${attempts.made} || excluded.made` } });
});

/** Takes out what is known of the tries of a job, as it will not be tried again. */
export const take = Effect.fn("Attempts.take")(function* ({ id }: Turn) {
  const writer = yield* Writer;
  const taken = yield* writer.delete(attempts).where(eq(attempts.jobId, id)).returning({ made: attempts.made });
  return Array.flatMap(taken, ({ made }) => made);
});
