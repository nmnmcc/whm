import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Ref } from "effect";

import { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import type { Settings as Rules } from "#domain/Settings";
import { HostName } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Office, operation } from "#server/Operation";
import * as Provisioning from "#server/Provisioning";
import { Vault } from "#server/security/Vault";
import * as Settings from "#server/Settings";

import * as World from "../support/world.ts";

const guest = {
  node: "pve1",
  guest: "lxc",
  template: "local:vztmpl/debian-12.tar.zst",
  clone: null,
  cores: 2,
  memoryMegabytes: 2048,
  diskGigabytes: 20,
  storage: "local-zfs",
  bridge: "vmbr0",
  cloudInit: false,
  start: true,
};

/** A running virtual machine of a customer, on a server of its own. */
const machine = Effect.gen(function* () {
  yield* operation(
    Effect.gen(function* () {
      const vault = yield* Vault;
      yield* (yield* Writer).insert(tables.servers).values({
        name: "Machines",
        module: "proxmox",
        hostname: HostName.make("pve.example.net"),
        username: "root@pam!billing",
        secret: yield* vault.seal("server", Redacted.make("token")),
        nameservers: [],
      });
    }),
  );
  const { id: customerId } = yield* World.addCustomer();
  const product = yield* World.addProduct({
    prices: { monthly: 1000 },
    values: { module: "proxmox", moduleSettings: guest },
  });
  const { id } = yield* World.running(customerId, product);
  return { customerId, id };
});

const asCustomer = (customerId: CustomerId) =>
  Effect.provideService(Actor, { _tag: "Customer", id: customerId, contactId: null, ip: "" });

const allow = (customerActions: Rules["customerActions"]) =>
  operation(Office.use(({ settings }) => Settings.save({ ...settings, customerActions })));

const lastActivity = Database.use(({ read }) => read.query.activities.findFirst({ orderBy: { id: "desc" } }));

const calls = Effect.flatMap(World.Outside, (outside) => Ref.get(outside.calls));

layer(World.layer, { buildPerTest: true })("A virtual machine", (test) => {
  test.effect("is restarted and reinstalled by staff, which the log keeps", () =>
    Effect.gen(function* () {
      const subject = yield* machine;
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
      const subject = yield* machine;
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
      const subject = yield* machine;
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
