import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Predicate, Redacted, Ref } from "effect";
import { SqlClient } from "effect/sql";

import { CustomerId, HookDeliveryId, MailId, UserId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import * as Queue from "#server/database/Queue";
import { Jobs, nextTries, tell, tellNow, Unsettled } from "#server/Jobs";

import * as World from "../support/world.ts";

const job: Job = {
  _tag: "Mail",
  id: MailId.make("01948a3e-0000-7000-8000-000000000003"),
  recipient: {
    _tag: "Person",
    person: { _tag: "User", id: UserId.make("01948a3e-0000-7000-8000-000000000000") },
  },
  message: {
    _tag: "ResetPassword",
    link: Redacted.make("https://my.example/reset/one-time-secret"),
    until: World.soon,
    from: null,
  },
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

const checkOf = (customerId: CustomerId, number: string): Job => ({ _tag: "TaxId", customerId, number });

layer(World.layer, { buildPerTest: true })("The queue of jobs", (test) => {
  // What tests use in place of the queue writes nothing down, so these take the real one.
  test.layer(Layer.provide(Jobs.layer, Queue.layer))((real) => {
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

    real.effect("is only told that a job is to be tried again, and never why", () =>
      Effect.gen(function* () {
        const jobs = yield* Jobs;
        yield* jobs.offer(job);
        assert.instanceOf(yield* Effect.flip(jobs.take("mail")(() => new Unsettled())), Unsettled);
        assert.include(yield* stored, "The log says why.");
      }),
    );

    real.effect("knows when a job is tried again, and does it at once if somebody asks for that", () =>
      Effect.gen(function* () {
        const jobs = yield* Jobs;
        const ids = Array.map(["1", "2"], (one) => HookDeliveryId.make(`01948a3e-0000-7000-8000-00000000000${one}`));
        yield* Effect.forEach(ids, tell);
        assert.deepStrictEqual(Array.map(ids, yield* nextTries(ids)), [null, null], "their turn is now");
        const done = yield* Ref.make<ReadonlyArray<Job>>([]);
        const fails = Effect.flip(jobs.take("news")(() => new Unsettled()));
        yield* fails;
        yield* fails;
        const next = yield* nextTries(ids);
        assert.lengthOf(Array.filter(Array.map(ids, next), Predicate.isNotNull), 2);

        yield* tellNow(Array.reverse(ids));
        const take = jobs.take("news")((found) => Ref.update(done, Array.append(found)));
        yield* take;
        yield* take;
        assert.deepStrictEqual(
          yield* Ref.get(done),
          Array.map(Array.reverse(ids), (deliveryId) => ({ _tag: "Tell" as const, deliveryId })),
        );
        assert.deepStrictEqual(Array.map(ids, yield* nextTries(ids)), [null, null]);
      }),
    );

    real.effect("can forget the jobs that name something, though they are sealed, or have them name another", () =>
      Effect.gen(function* () {
        const jobs = yield* Jobs;
        yield* (yield* SqlClient.SqlClient)`delete from jobs`;
        const one = CustomerId.make("01948a3e-0000-7000-8000-000000000001");
        const other = CustomerId.make("01948a3e-0000-7000-8000-000000000002");
        yield* jobs.offer(checkOf(one, "XI123456789"));
        yield* jobs.offer(checkOf(other, "XI987654321"));
        yield* jobs.offer(job);
        yield* jobs.redirect(one, other);
        assert.notInclude(yield* stored, one);
        const received = yield* Ref.make<ReadonlyArray<Job>>([]);
        yield* jobs.take("work")((found) => Ref.update(received, Array.append(found)));
        assert.deepStrictEqual(yield* Ref.get(received), [checkOf(other, "XI123456789")]);

        yield* jobs.drop([one]);
        assert.include(yield* stored, other);
        // What is done is forgotten too.
        yield* jobs.drop([other]);
        assert.notInclude(yield* stored, other);
        assert.include(yield* stored, "01948a3e-0000-7000-8000-000000000003");
      }),
    );
  });
});
