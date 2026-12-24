import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref } from "effect";

import { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Settings as Rules } from "#domain/Settings";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import { Office, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import * as Services from "#server/Services";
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

layer(World.layer, { buildPerTest: true })("The password of a machine", (test) => {
  test.effect("is chosen by whoever asks, where the panel takes one", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningMachine;
      assert.strictEqual((yield* Provisioning.abilities(subject)).password, "reader");
      yield* Provisioning.setPassword(subject, World.password("Another-Password-1"));
      const shown = yield* operation(Services.withOwnerOf(subject.id)(Services.password(subject.id)));
      assert.strictEqual(Redacted.value(shown), "Another-Password-1");
      // Without a choice wsctl makes one, as for a new account.
      const made = yield* Provisioning.setPassword(subject, World.password(null));
      assert.lengthOf(Redacted.value(made), 20);
      const kept = yield* operation(Services.withOwnerOf(subject.id)(Services.password(subject.id)));
      assert.strictEqual(Redacted.value(kept), Redacted.value(made));
    }),
  );

  test.effect("is chosen by a cloud that chooses passwords, and kept and shown once to its customer", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningCloudMachine;
      const { customerId } = subject;
      assert.strictEqual((yield* asCustomer(customerId)(Provisioning.abilities(subject))).password, "panel");
      const made = yield* asCustomer(customerId)(Provisioning.setPassword(subject, World.password(null)));
      assert.strictEqual(Redacted.value(made), World.chosenElsewhere);
      assert.deepStrictEqual(Array.takeRight(yield* calls, 1), ["new password example.com"]);
      const last = yield* lastActivity;
      assert.strictEqual(last?.actor, "customer");
      assert.deepInclude(last?.activity, { _tag: "ServiceActed", action: "password" });
      const shown = yield* operation(Services.withOwnerOf(subject.id)(Services.password(subject.id)));
      assert.strictEqual(Redacted.value(shown), World.chosenElsewhere);
      const refused = yield* Effect.flip(Provisioning.setPassword(subject, World.password("Another-Password-1")));
      assert.deepStrictEqual(refused, new Refused({ rule: "module_unavailable" }));
    }),
  );

  test.effect("cannot be made anew while the machine is suspended", () =>
    Effect.gen(function* () {
      const subject = yield* World.runningCloudMachine;
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "" });
      const refused = yield* Effect.flip(Provisioning.setPassword(subject, World.password(null)));
      assert.deepStrictEqual(refused, new Refused({ rule: "service_not_active" }));
      assert.isNull((yield* Provisioning.abilities(subject)).password);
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
