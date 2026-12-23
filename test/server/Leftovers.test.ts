import { assert, layer } from "@effect/vitest";
import { Array, Effect, HashMap, Ref } from "effect";

import type { OrderId } from "#domain/Ids";
import * as Acceptance from "#server/Acceptance";
import { Database } from "#server/database/Database";
import { ModuleError } from "#server/modules/ModuleError";
import type * as Panel from "#server/modules/Panel";
import { known, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import { Registry } from "#server/plugins/Registry";
import * as Provisioning from "#server/Provisioning";
import * as Withdrawals from "#server/Withdrawals";

import * as World from "../support/world.ts";

/** Does all that waits, with a panel at which every account is created in another way. */
const workWith = (create: (panel: Panel.Panel) => Panel.Panel["create"]) =>
  Effect.gen(function* () {
    const modules = yield* Registry;
    const cpanel = yield* Effect.fromNullishOr(modules.panel.get("cpanel"));
    const driver: Panel.PanelDriver = {
      ...cpanel.driver,
      open: (server, settings) =>
        Effect.map(cpanel.driver.open(server, settings), (panel) => ({ ...panel, create: create(panel) })),
    };
    const panel = new Map(modules.panel).set("cpanel", { ...cpanel, driver });
    yield* World.work.pipe(Effect.provideService(Registry, { ...modules, panel }));
  });

const failing = (reason: "Refused" | "Unreachable") =>
  Effect.fail(new ModuleError({ reason, detail: "It broke off." }));

const names = Effect.flatMap(World.Outside, ({ accounts }) =>
  Effect.map(Ref.get(accounts), (all) => Array.fromIterable(HashMap.keys(all))),
);

const withdraw = (id: OrderId) =>
  Effect.andThen(
    operation(Orders.withOwnerOf(id)(Withdrawals.withdraw(id, { as: "cancelled", endsRunning: false }))),
    World.work,
  );

/** An order of a customer that waits for staff. */
const ordered = Effect.gen(function* () {
  const { id: customerId } = yield* World.addCustomer();
  const plan = yield* World.addProduct({ prices: { monthly: 1000 }, setup: "accept" });
  yield* World.setRules({ acceptPaidOrders: false });
  const { order } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
  return order;
});

layer(World.layer, { buildPerTest: true })("What an attempt to set up a service has left", (test) => {
  test.effect("goes with its order, whether the panel did not answer or refused the rest", () =>
    Effect.forEach(
      ["Refused", "Unreachable"] as const,
      (reason) =>
        Effect.gen(function* () {
          const order = yield* ordered;
          yield* World.onAccount(order.customerId, Acceptance.accept(order.id));
          yield* workWith((panel) => (account) => Effect.andThen(panel.create(account), failing(reason)));
          assert.lengthOf(yield* names, 1);
          yield* withdraw(order.id);
          assert.deepStrictEqual(yield* names, []);
        }),
      { discard: true },
    ),
  );

  test.effect("is not the account of somebody else whose name staff have chosen", () =>
    Effect.gen(function* () {
      const { accounts } = yield* World.Outside;
      const username = "grace";
      const only: World.PanelAccount = {
        domain: "grace.example",
        package: "gold",
        quantity: 1,
        options: {},
        password: "",
        isSuspended: false,
        links: [],
      };
      yield* Ref.set(accounts, HashMap.make([username, only]));
      const order = yield* ordered;
      const { read } = yield* Database;
      const service = yield* known(read.query.services.findFirst({ where: { orderId: order.id } }));
      yield* World.onAccount(
        order.customerId,
        Acceptance.accept(order.id, {
          services: [{ id: service.id, serverId: service.serverId, username, isSetUp: true, isWelcomed: true }],
          domains: [],
        }),
      );
      yield* workWith(() => () => failing("Refused"));
      yield* withdraw(order.id);
      assert.deepStrictEqual(yield* names, [username]);
      yield* operation(Orders.withOwnerOf(order.id)(Withdrawals.reopen(order.id)));
      yield* Provisioning.terminate({ customerId: order.customerId, id: service.id }, "asked");
      World.isWith(yield* World.serviceNow(service.id), { status: "cancelled" });
      assert.deepStrictEqual(yield* names, [username]);
    }),
  );
});
