import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";
import { TestClock } from "effect/testing";

import { type ProductId, ServerId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import type { TrialInput } from "#domain/Trials";
import * as Comparison from "#server/Comparison";
import { Database, Writer } from "#server/database/Database";
import { productTrials, servers } from "#server/database/schema/index";
import { type ModuleError, refused } from "#server/modules/ModuleError";
import { inquiry, known, operation } from "#server/Operation";
import * as Products from "#server/Products";
import * as Servers from "#server/Servers";
import * as Trials from "#server/Trials";

import * as World from "../support/world.ts";

const domain = HostName.make("trial.example");

const run = (id: ProductId, values: Partial<TrialInput> = {}) =>
  Effect.flatMap(Trials.run(id, { domain, serverId: null, ...values }), (trial) => inquiry(Trials.view(id, trial)));

/** The accounts at the server, with the package of each. */
const accounts = World.Outside.use(({ accounts: all }) =>
  Effect.map(Ref.get(all), (found) =>
    Array.map(Array.fromIterable(HashMap.values(found)), Struct.pick(["domain", "package"])),
  ),
);

const calls = World.Outside.use(({ calls: all }) => Ref.get(all));

const troubledBy = (error: ModuleError | undefined) => World.Outside.use(({ trouble }) => Ref.set(trouble, error));

const steps = Array.map(({ step, trouble }: { readonly step: string; readonly trouble: string | null }) => [
  step,
  trouble,
]);

const plan = World.addProduct({ prices: { monthly: 1000 }, package: "starter" });

const theServer = Database.use(({ read }) =>
  known(read.query.servers.findFirst({ columns: { id: true, name: true } })),
);

layer(World.layer, { buildPerTest: true })("The trial of a product", (test) => {
  test.effect("sets up an account with what waits to be published, and deletes it an hour later", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      const { delivery } = yield* inquiry(Products.view(id));
      assert(delivery._tag === "Account");
      yield* operation(
        Products.draft(id, {
          delivery: {
            ...delivery,
            plan: { ...delivery.plan, settings: { ...delivery.plan.settings, package: "business" } },
          },
        }),
      );
      const trial = yield* run(id);
      World.isWith(trial, { domain, result: "passed", goneAt: null });
      assert.deepStrictEqual(steps(trial.steps), [["create", null]]);
      assert.deepStrictEqual(yield* accounts, [{ domain, package: "business" }]);

      yield* TestClock.adjust("59 minutes");
      yield* Trials.orderEnds;
      yield* World.work;
      assert.lengthOf(yield* accounts, 1);

      yield* TestClock.adjust("1 minute");
      yield* Trials.orderEnds;
      yield* World.work;
      assert.isEmpty(yield* accounts);
      const ended = yield* inquiry(Trials.view(id, trial.id));
      World.isWith(ended, { result: "passed", endsAt: null });
      assert.isNotNull(ended.goneAt);
      assert.deepStrictEqual(steps(ended.steps), [
        ["create", null],
        ["terminate", null],
      ]);
      // Nobody has ordered it, so there is nothing to pay for.
      const { read } = yield* Database;
      assert.isEmpty(yield* read.query.services.findMany());
      assert.isEmpty(yield* read.query.invoices.findMany());
    }),
  );

  test.effect("says at which step the panel refused, and in its own words", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      yield* troubledBy(yield* Effect.flip(refused("There is no package “starter”.")));
      const trial = yield* run(id);
      World.isWith(trial, { result: "failed", endsAt: null });
      assert.isNotNull(trial.goneAt);
      assert.deepStrictEqual(steps(trial.steps), [["create", "There is no package “starter”."]]);
    }),
  );

  test.effect("makes room for the next one, which may use the same domain", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      const first = yield* run(id);
      yield* TestClock.adjust("1 minute");
      const second = yield* run(id);
      assert.deepStrictEqual(yield* calls, [`create ${domain}`, `terminate ${domain}`, `create ${domain}`]);
      assert.isNotNull((yield* inquiry(Trials.view(id, first.id))).goneAt);
      assert.deepStrictEqual(Array.map(yield* inquiry(Trials.list(id)), Struct.get("id")), [second.id, first.id]);

      yield* Trials.endOf(id, second.id);
      assert.isEmpty(yield* accounts);
      // Whoever is late with the button does no harm.
      yield* Trials.endOf(id, second.id);
      assert.lengthOf(yield* calls, 4);
    }),
  );

  test.effect("does not forget an account whose server is not there when it is to be deleted", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      yield* run(id);
      yield* troubledBy(World.unreachable);
      const second = yield* run(id);
      World.isWith(second, { result: "failed" });
      assert.lengthOf(yield* accounts, 1);

      yield* troubledBy(undefined);
      yield* World.work;
      assert.isEmpty(yield* accounts);
      assert.isTrue(Array.every(yield* inquiry(Trials.list(id)), ({ goneAt }) => goneAt !== null));
    }),
  );

  test.effect("leaves nothing if wsctl was stopped in the middle of it", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      const { id: trial } = yield* run(id);
      // The account is there, and nobody had time to write that down.
      yield* operation(Writer.use((writer) => writer.update(productTrials).set({ steps: [], result: null })));
      yield* TestClock.adjust("1 hour");
      yield* Trials.orderEnds;
      yield* World.work;
      assert.isEmpty(yield* accounts);
      World.isWith(yield* inquiry(Trials.view(id, trial)), { result: "failed", steps: [] });
    }),
  );

  test.effect("belongs to nobody, and keeps its product and its server as long as its account is there", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      const server = yield* theServer;
      const trial = yield* run(id, { serverId: server.id });
      assert.deepStrictEqual(trial.server, server);
      World.isWith(yield* Comparison.view(server.id), { _tag: "Compared", stray: [] });
      World.isWith(yield* Effect.flip(operation(Products.remove(id))), { rule: "in_use" });
      World.isWith(yield* Effect.flip(operation(Servers.remove(server.id))), { rule: "in_use" });

      yield* Trials.endOf(id, trial.id);
      yield* operation(Products.remove(id));
      yield* operation(Servers.remove(server.id));
    }),
  );

  test.effect("needs a panel, and a server of it with room", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      const elsewhere = ServerId.make("0193b2c4-5d6e-7f80-91a2-b3c4d5e6f708");
      World.isWith(yield* Effect.flip(run(id, { serverId: elsewhere })), { _tag: "NotFound" });
      yield* operation(Writer.use((writer) => writer.update(servers).set({ disabled: true })));
      World.isWith(yield* Effect.flip(run(id)), { rule: "server_full" });

      yield* operation(Products.draft(id, { delivery: { _tag: "Staff" } }));
      World.isWith(yield* Effect.flip(run(id)), { rule: "module_unavailable" });
      assert.isEmpty(yield* calls);
    }),
  );

  test.effect("asks a machine what it uses as well", () =>
    Effect.gen(function* () {
      const service = yield* World.runningMachine;
      const { productId } = yield* World.serviceNow(service.id);
      const id = yield* Effect.fromNullishOr(productId);
      const trial = yield* run(id, { domain: HostName.make("vm.trial.example") });
      World.isWith(trial, { result: "passed" });
      assert.deepStrictEqual(steps(trial.steps), [
        ["create", null],
        ["usage", null],
      ]);
    }),
  );
});
