import { NodeCrypto } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { Array, Cause, ConfigProvider, Context, Effect, Exit, Layer, Ref, Schema } from "effect";
import { PersistedQueue } from "effect/persistence";

import { MailId, UserId } from "#domain/Ids";
import type { Job } from "#domain/Job";
import { Jobs } from "#server/Jobs";
import { Vault } from "#server/security/Vault";

const config = ConfigProvider.layer(
  ConfigProvider.fromEnv({
    env: { WSCTL_SECRET_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=" },
  }),
);

const job: Job = {
  _tag: "Mail",
  id: MailId.make("01948a3e-0000-7000-8000-000000000003"),
  recipient: {
    _tag: "Person",
    person: { _tag: "User", id: UserId.make("01948a3e-0000-7000-8000-000000000000") },
  },
  message: { _tag: "ResetPassword", link: "https://my.example/reset/one-time-secret" },
};

/** The production queue with a store that shows what it persists and which cause it settles. */
const harness = Effect.gen(function* () {
  const elements = yield* Ref.make<ReadonlyArray<unknown>>([]);
  const exits = yield* Ref.make<ReadonlyArray<Exit.Exit<unknown, unknown>>>([]);
  const store = PersistedQueue.PersistedQueueStore.of({
    offer: ({ element }) => Ref.update(elements, Array.append(element)),
    take: () =>
      Effect.gen(function* () {
        const element = (yield* Ref.getAndSet(elements, []))[0];
        assert(element !== undefined);
        yield* Effect.addFinalizer((exit) => Ref.update(exits, Array.append(exit)));
        return { id: "job", attempts: 1, element };
      }),
    cleanup: () => Effect.void,
  });
  const queue = PersistedQueue.layer.pipe(Layer.provide(Layer.succeed(PersistedQueue.PersistedQueueStore, store)));
  const services = yield* Layer.build(
    Jobs.layer.pipe(
      Layer.provideMerge(queue),
      Layer.provideMerge(Vault.layer),
      Layer.provide(NodeCrypto.layer),
      Layer.provide(config),
    ),
  );
  return { jobs: Context.get(services, Jobs), services, elements, exits };
});

layer(Layer.empty, { excludeTestServices: true })("The production job queue", (test) => {
  test.effect("persists only a sealed payload and opens it for the worker", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { jobs, services, elements } = yield* harness;
        yield* jobs.offer(job).pipe(Effect.provideContext(services));
        const [stored] = yield* Ref.get(elements);
        const text = yield* Schema.decodeUnknownEffect(Schema.String)(stored);
        assert.notInclude(text, "one-time-secret");
        const received = yield* Ref.make<ReadonlyArray<Job>>([]);
        yield* jobs
          .take("mail")((found) => Ref.update(received, Array.append(found)))
          .pipe(Effect.provideContext(services));
        assert.deepStrictEqual(yield* Ref.get(received), [job]);
      }),
    ),
  );

  test.effect("does not persist the details of a failed handler", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { jobs, services, exits } = yield* harness;
        yield* jobs.offer(job).pipe(Effect.provideContext(services));
        const exit = yield* Effect.exit(
          jobs
            .take("mail")(() => Effect.die("one-time-secret"))
            .pipe(Effect.provideContext(services)),
        );
        assert(Exit.isFailure(exit));
        const [failure] = yield* Ref.get(exits);
        assert(failure !== undefined);
        if (Exit.isFailure(failure)) assert.notInclude(Cause.pretty(failure.cause), "one-time-secret");
      }),
    ),
  );
});
