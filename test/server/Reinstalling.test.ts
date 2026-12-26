import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref, Struct } from "effect";

import * as Amount from "#domain/Amount";
import type { CustomerId, OptionValueId, ProductId } from "#domain/Ids";
import { HostName } from "#domain/Text";
import { Ipv4 } from "#domain/Zone";
import { Database } from "#server/database/Database";
import * as Machines from "#server/Machines";
import { ModuleError } from "#server/modules/ModuleError";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as Options from "#server/Options";
import * as OwnServices from "#server/OwnServices";
import type { Subject } from "#server/Provisioning";
import * as Reinstalling from "#server/Reinstalling";
import * as Services from "#server/Services";
import * as Upgrades from "#server/Upgrades";

import { answerOf } from "../support/desk.ts";
import { edKey, rsaKey } from "../support/keys.ts";
import * as World from "../support/world.ts";

/** A system that a machine can be made with, and what it costs each month. */
const priced = (name: string, price = 0, hidden = false) => ({
  id: null,
  name: { en: name },
  moduleValue: `local:vztmpl/${name}`,
  hidden,
  prices:
    price === 0
      ? []
      : [{ currency: World.usd, cycle: "monthly" as const, price: Amount.Amount.make(price), setupFee: Amount.zero }],
});

/** Plans of machines at the panel where one runs already, and the systems that they can have. */
const plans = Effect.gen(function* () {
  yield* World.runningMachine;
  const values = { kind: "server", module: World.container.name, moduleSettings: World.container.settings } as const;
  const small = yield* World.addProduct({ prices: { monthly: 1000 }, values });
  const big = yield* World.addProduct({ prices: { monthly: 4000 }, values });
  yield* World.makeExchangeable(small, big);
  const group = yield* operation(
    Options.add({
      name: { en: "Server options" },
      description: {},
      products: [small, big],
      options: [
        {
          id: null,
          kind: "select",
          name: { en: "Operating system" },
          moduleKey: "template",
          hidden: false,
          values: [priced("debian"), priced("ubuntu"), priced("windows", 1500), priced("centos", 0, true)],
        },
      ],
    }),
  );
  const { read } = yield* Database;
  const systems = yield* read.query.optionValues.findMany({
    where: { option: { groupId: group } },
    orderBy: { position: "asc" },
  });
  const [debian, ubuntu, windows, centos] = Array.map(systems, Struct.get("id"));
  assert(debian !== undefined && ubuntu !== undefined && windows !== undefined && centos !== undefined);
  return { small, big, debian, ubuntu, windows, centos };
});

const ordered = (customerId: CustomerId, productId: ProductId, system: OptionValueId, sshKey = edKey) =>
  Effect.map(
    World.running(customerId, productId, {
      products: [{ ...World.cartProduct(productId), choices: [{ value: system, quantity: 1 }], sshKey }],
    }),
    ({ id }): Subject => ({ customerId, id }),
  );

const offered = ({ customerId, id }: Subject) =>
  inquiry(ofAccount(customerId)(Effect.flatMap(Services.serviceOf(id), Reinstalling.offer)));

const accountOf = Effect.fnUntraced(function* ({ id }: Subject) {
  const { username } = yield* World.serviceNow(id);
  const { accounts } = yield* World.Outside;
  return HashMap.getUnsafe(yield* Ref.get(accounts), username);
});

layer(World.layer, { buildPerTest: true })("A machine that is made anew", (test) => {
  test.effect("can have the systems that cost the same as its own, and the keys that its customer has", () =>
    Effect.gen(function* () {
      const { debian, small, ubuntu, windows } = yield* plans;
      const { id } = yield* World.addCustomer();
      const { id: stranger } = yield* World.addCustomer("Grace Hopper");
      const machine = yield* ordered(id, small, debian);
      yield* ordered(id, small, debian, rsaKey);
      const offer = yield* offered(machine);
      assert.strictEqual(offer.system?.value, debian);
      assert.deepStrictEqual(Array.map(offer.system?.values ?? [], Struct.get("id")), [debian, ubuntu]);
      assert.deepStrictEqual(Array.map(offer.keys ?? [], Struct.get("key")), [edKey, rsaKey]);
      const dear = yield* offered(yield* ordered(id, small, windows));
      assert.deepStrictEqual(Array.map(dear.system?.values ?? [], Struct.get("id")), [windows]);
      const theirs = yield* offered(yield* ordered(stranger, small, debian));
      assert.lengthOf(theirs.keys ?? [], 1);
      assert.strictEqual(yield* answerOf(offered({ ...machine, customerId: stranger })), "NotFound");
      const other = yield* offered(yield* World.runningCloudMachine);
      assert.deepStrictEqual(other, { system: null, keys: null });
    }),
  );

  test.effect("has what was chosen from then on, and nothing else that was not offered", () =>
    Effect.gen(function* () {
      const { centos, debian, small, ubuntu, windows } = yield* plans;
      const { id } = yield* World.addCustomer();
      const machine = yield* ordered(id, small, debian);
      const wanted = { system: ubuntu, sshKey: rsaKey };
      for (const system of [windows, centos]) {
        const answer = yield* answerOf(Reinstalling.reinstall(machine, { ...wanted, system }));
        assert.strictEqual(answer, "option_value_not_offered");
      }
      yield* Reinstalling.reinstall(machine, wanted);
      const account = yield* accountOf(machine);
      assert.strictEqual(account.options["template"], "local:vztmpl/ubuntu");
      assert.strictEqual(account.sshKey, rsaKey);
      const page = yield* inquiry(ofAccount(id)(OwnServices.view(World.contactOf(id, ["services"]), machine.id)));
      assert.deepStrictEqual(page.system?.value, { en: "ubuntu" });
      assert.deepStrictEqual(page.options, []);
      assert.strictEqual(page.sshKey?.key, rsaKey);
      yield* Reinstalling.reinstall(machine, { system: null, sshKey: null });
      World.isWith(yield* World.serviceNow(machine.id), {
        sshKey: null,
        choices: [{ value: ubuntu, quantity: 1 }],
      });
    }),
  );

  test.effect("stays what it is in the records if its panel does not do it", () =>
    Effect.gen(function* () {
      const { debian, small, ubuntu } = yield* plans;
      const { id } = yield* World.addCustomer();
      const machine = yield* ordered(id, small, debian);
      const { trouble } = yield* World.Outside;
      yield* Ref.set(trouble, new ModuleError({ reason: "Unreachable", detail: "Nobody answers." }));
      yield* Effect.flip(Reinstalling.reinstall(machine, { system: ubuntu, sshKey: rsaKey }));
      World.isWith(yield* World.serviceNow(machine.id), { sshKey: edKey, choices: [{ value: debian, quantity: 1 }] });
    }),
  );

  test.effect("keeps its new system with a change that was ordered before", () =>
    Effect.gen(function* () {
      const { big, debian, small, ubuntu } = yield* plans;
      const { id } = yield* World.addCustomer();
      const machine = yield* ordered(id, small, debian);
      const { choices, cycle, quantity } = yield* World.serviceNow(machine.id);
      const invoice = yield* World.onAccount(
        id,
        Upgrades.order(machine.id, { productId: big, choices, cycle, quantity }),
      );
      yield* Reinstalling.reinstall(machine, { system: ubuntu, sshKey: edKey });
      yield* World.pay(yield* Effect.fromNullishOr(invoice), "upgrade");
      yield* World.work;
      World.isWith(yield* World.serviceNow(machine.id), { productId: big, choices: [{ value: ubuntu, quantity: 1 }] });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The address of a machine", (test) => {
  test.effect("leads back to the name that its customer gives it, where its panel can do that", () =>
    Effect.gen(function* () {
      const cloud = yield* World.runningCloudMachine;
      const wanted = { address: Ipv4.make("203.0.113.24"), name: HostName.make("mail.example.com") };
      yield* Machines.nameAddress(cloud, wanted);
      const { calls } = yield* World.Outside;
      assert.deepStrictEqual(
        Array.last(yield* Ref.get(calls)),
        Array.last(["name example.com 203.0.113.24 mail.example.com"]),
      );
      const { read } = yield* Database;
      const { activity } = yield* known(read.query.activities.findFirst({ orderBy: { id: "desc" } }));
      World.isWith(activity, { _tag: "AddressNamed", ...wanted });
      const { id: stranger } = yield* World.addCustomer("Grace Hopper");
      assert.strictEqual(yield* answerOf(Machines.nameAddress({ ...cloud, customerId: stranger }, wanted)), "NotFound");
      assert.strictEqual(
        yield* answerOf(Machines.nameAddress(yield* World.runningMachine, wanted)),
        "module_unavailable",
      );
    }),
  );
});
