/** What wsctl could not do and staff have to look at: they are told by mail, and have it done again or do without. */
import { Effect } from "effect";

import { matterOf, type Job, taskOf, type Trouble } from "#domain/Job";

import { Writer } from "./database/Database.ts";
import { failures } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import * as JobStore from "./JobStore.ts";
import { first, known } from "./Operation.ts";

/** Writes down a job that came to nothing, and what it was about in a word that staff know it by. Answers with its ID. */
export const record = Effect.fn("Failures.record")(function* (job: Job, subject: string, trouble: Trouble) {
  const writer = yield* Writer;
  const sealed = yield* JobStore.seal(job);
  const { id } = yield* known(
    first(
      writer
        .insert(failures)
        .values({ job: sealed, task: taskOf(job), matter: matterOf(job), subject, trouble })
        .returning({ id: failures.id }),
    ),
  );
  // A mail about mail that cannot be sent would not be sent either.
  if (job._tag !== "Mail") yield* mailStaff({ _tag: "StaffFailure", failureId: id });
  return id;
});
