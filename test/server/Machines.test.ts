import { assert, layer } from "@effect/vitest";
import { Array, Effect, Ref } from "effect";

import { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Settings as Rules } from "#domain/Settings";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import { Office, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Settings from "#server/Settings";

import * as World from "../support/world.ts";

/** Acts as the person who owns the account. */
const asCustomer =
  (customerId: CustomerId) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.flatMap(World.ownerOf(customerId), ({ id }) =>
      Effect.provideService(effect, Actor, { _tag: "User", id, contactId: null, ip: "" }),
    );

const allow = (customerActions: Rules["customerActions"]) =>
  operation(Office.use(({ settings }) => Settings.save({ ...settings, customerActions })));

const lastActivity = Database.use(({ read }) => read.query.activities.findFirst({ orderBy: { id: "desc" } }));

const calls = Effect.flatMap(World.Outside, (outside) => Ref.get(outside.calls));

layer(World.layer, { buildPerTest: true })("A virtual machine", (test) => {
  test.effect("is restarted and reinstalled by staff, which the log keeps", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningMachine;
      assert.deepStrictEqual((yield* Provisioning.abilities(subject)).actions, [
        "start",
        "shutdown",
        "reboot",
        "reinstall",
      ]);
      yield* Provisioning.act(subject, "reboot");
      yield* Provisioning.act(subject, "reinstall");
      assert.deepStrictEqual(Array.takeRight(yield* calls, 2), ["reboot example.com", "reinstall example.com"]);
      const last = yield* lastActivity;
      assert.deepInclude(last?.activity, { _tag: "ServiceActed", action: "reinstall" });
      assert.strictEqual(last?.actor, "system");
    }),
  );

  test.effect("is restarted by its customer only if the operator allows it", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningMachine;
      const { customerId } = subject;
      assert.deepStrictEqual((yield* asCustomer(customerId)(Provisioning.abilities(subject))).actions, []);
      const refused = yield* Effect.flip(asCustomer(customerId)(Provisioning.act(subject, "reboot")));
      assert.deepStrictEqual(refused, new Refused({ rule: "action_not_offered" }));

      yield* allow(["reboot"]);
      assert.deepStrictEqual((yield* asCustomer(customerId)(Provisioning.abilities(subject))).actions, ["reboot"]);
      yield* asCustomer(customerId)(Provisioning.act(subject, "reboot"));
      const last = yield* lastActivity;
      assert.strictEqual(last?.actor, "customer");
      assert.deepInclude(last?.activity, { _tag: "ServiceActed", action: "reboot" });
      const reinstalling = yield* Effect.flip(asCustomer(customerId)(Provisioning.act(subject, "reinstall")));
      assert.deepStrictEqual(reinstalling, new Refused({ rule: "action_not_offered" }));
    }),
  );

  test.effect("is left alone while it is suspended", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningMachine;
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "" });
      const refused = yield* Effect.flip(Provisioning.act(subject, "start"));
      assert.deepStrictEqual(refused, new Refused({ rule: "service_not_active" }));
      assert.deepStrictEqual((yield* Provisioning.abilities(subject)).actions, []);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A hosting account", (test) => {
  test.effect("has nothing that is done to machines", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id } = yield* World.running(customerId, product);
      assert.deepStrictEqual((yield* Provisioning.abilities({ customerId, id })).actions, []);
      const refused = yield* Effect.flip(Provisioning.act({ customerId, id }, "reboot"));
      assert.deepStrictEqual(refused, new Refused({ rule: "module_unavailable" }));
    }),
  );
});
