import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Layer, Ref } from "effect";
import { SqlClient } from "effect/sql";

import { MailId, UserId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import { Jobs } from "#server/Jobs";
import { queue } from "#server/Program";

import * as World from "../support/world.ts";

const job: Job = {
  _tag: "Mail",
  id: MailId.make("01948a3e-0000-7000-8000-000000000003"),
  recipient: {
    _tag: "Person",
    person: { _tag: "User", id: UserId.make("01948a3e-0000-7000-8000-000000000000") },
  },
  message: { _tag: "ResetPassword", link: "https://my.example/reset/one-time-secret" },
};

/** Everything that the queue has written down about its jobs. */
const stored = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ element: string; lastFailure: string | null }>`
    select element, last_failure as "lastFailure" from jobs
  `;
  return Array.join(
    Array.flatMap(rows, ({ element, lastFailure }) => [element, lastFailure ?? ""]),
    "\n",
  );
});

layer(World.layer, { buildPerTest: true })("The queue of jobs", (test) => {
  // What tests use in place of the queue writes nothing down, so these take the real one.
  test.layer(Layer.provide(Jobs.layer, queue))((real) => {
    real.effect("writes down only what is sealed, and opens it for whoever does the job", () =>
      Effect.gen(function* () {
        const jobs = yield* Jobs;
        yield* jobs.offer(job);
        assert.notInclude(yield* stored, "one-time-secret");
        const received = yield* Ref.make<ReadonlyArray<Job>>([]);
        yield* jobs.take("mail")((found) => Ref.update(received, Array.append(found)));
        assert.deepStrictEqual(yield* Ref.get(received), [job]);
      }),
    );

    real.effect("does not write down why a job failed", () =>
      Effect.gen(function* () {
        const jobs = yield* Jobs;
        yield* jobs.offer(job);
        const exit = yield* Effect.exit(jobs.take("mail")(() => Effect.die("one-time-secret")));
        assert.isTrue(Exit.isFailure(exit));
        assert.notInclude(yield* stored, "one-time-secret");
      }),
    );
  });
});
