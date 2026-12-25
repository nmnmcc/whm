import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, HashMap, Option, Ref, Struct } from "effect";

import type { CustomerId, OrderId } from "#domain/Ids";
import type { Acceptance as Choices } from "#domain/Orders";
import * as Acceptance from "#server/Acceptance";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { inquiry, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Services from "#server/Services";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

type Chosen = Partial<Choices["services"][number]>;

const viewOf = (id: OrderId) => inquiry(Orders.staffView(id));

/** An order of one service that nobody has paid, accepted with what staff choose for it. */
const accepted = (customerId: CustomerId, plan: Parameters<typeof World.addProduct>[0], chosen: Chosen) =>
  Effect.gen(function* () {
    const product = yield* World.addProduct(plan);
    const { invoice, order } = yield* World.order(customerId, { products: [World.cartProduct(product)] });
    const { waiting } = yield* viewOf(order.id);
    const services = Array.map(waiting.services, ({ id }) => ({ ...World.asUsual, ...chosen, id }));
    yield* World.onAccount(customerId, Acceptance.accept(order.id, { services, domains: [] }));
    yield* World.work;
    const service = Option.getOrThrow(Array.head(services));
    return { id: service.id, invoice: Option.getOrThrow(Option.fromNullishOr(invoice)), orderId: order.id };
  });

const accountsNow = Effect.flatMap(World.Outside, ({ accounts }) =>
  Effect.map(Ref.get(accounts), (all) => Array.fromIterable(HashMap.values(all))),
);

/** How many services the workbench has somebody set up. */
const leftToStaff = Effect.map(
  inquiry(Workbench.list({})),
  ({ entries }) => Array.filter(entries, ({ what }) => what._tag === "Service").length,
);

layer(World.layer, { buildPerTest: true })("What staff choose when they accept an order", (test) => {
  test.effect("holds also for what waits for its payment", () =>
    Effect.gen(function* () {
      const staff = Desk.asAdmin(yield* Desk.addAdmin("Grace"));
      const { id: customerId } = yield* World.addCustomer("Ada", { language: "de" });
      const plan = { prices: { monthly: 1000 }, setup: "accept", package: "starter" } as const;
      const { id, invoice, orderId } = yield* accepted(customerId, plan, {
        waitsFor: "payment",
        isWelcomed: false,
        packageName: "business",
        language: "ja",
        username: "ada",
      });
      const [waiting] = (yield* viewOf(orderId)).waiting.services;
      World.isWith(waiting ?? {}, { waitsFor: "payment", isWelcomed: false });
      assert.deepStrictEqual(waiting?.account, {
        usualPackage: "starter",
        packageName: "business",
        languages: ["en", "de", "ja"],
        language: "ja",
      });
      assert.deepStrictEqual(yield* accountsNow, []);
      assert.strictEqual(yield* staff(leftToStaff), 0);

      yield* World.pay(invoice, "T-1");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { status: "active", username: "ada" });
      const [account] = yield* accountsNow;
      World.isWith(account ?? {}, { package: "business", language: "ja" });
      assert.strictEqual(yield* World.mailsOf("ServiceWelcome"), 0);
    }),
  );

  test.effect("keeps for staff what the product would have set up once it is paid", () =>
    Effect.gen(function* () {
      const staff = Desk.asAdmin(yield* Desk.addAdmin("Grace"));
      const { id: customerId } = yield* World.addCustomer();
      const plan = { prices: { monthly: 1000 }, setup: "payment" } as const;
      const { id, invoice } = yield* accepted(customerId, plan, { waitsFor: "staff" });
      assert.strictEqual(yield* staff(leftToStaff), 1);
      yield* World.pay(invoice, "T-1");
      yield* World.work;
      World.isWith(yield* World.serviceNow(id), { status: "pending" });
      assert.deepStrictEqual(yield* accountsNow, []);
    }),
  );

  test.effect("sets up at once what the product has wait for its payment, in the language of the customer", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer("Ada", { language: "de" });
      const plan = { prices: { monthly: 1000 }, setup: "payment", package: "starter" } as const;
      yield* accepted(customerId, plan, {});
      const [account] = yield* accountsNow;
      World.isWith(account ?? {}, { package: "starter", language: "de" });
      assert.strictEqual(yield* World.mailsOf("ServiceWelcome"), 1);
    }),
  );

  test.effect("says nothing any more of the package once the service has another plan", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = { prices: { monthly: 1000 } };
      const { id } = yield* accepted(customerId, plan, { packageName: "business" });
      const other = yield* World.addProduct(plan);
      yield* World.onAccount(customerId, Services.update(id, { notes: "Likes it" }));
      World.isWith(yield* World.serviceNow(id), { packageName: "business" });
      yield* World.onAccount(customerId, Services.update(id, { productId: other }));
      World.isWith(yield* World.serviceNow(id), { packageName: null });
    }),
  );

  test.effect("can be a server that has room, and none that is full", () =>
    Effect.gen(function* () {
      const isOpen = Effect.map(inquiry(Services.places), ({ servers }) => Array.map(servers, Struct.get("isOpen")));
      const { id: customerId } = yield* World.addCustomer();
      const { id } = yield* accepted(customerId, { prices: { monthly: 1000 } }, {});
      const { serverId } = yield* World.serviceNow(id);
      assert.deepStrictEqual(yield* isOpen, [true]);
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.servers)
            .set({ maxAccounts: 1 })
            .where(eq(tables.servers.id, Option.getOrThrow(Option.fromNullOr(serverId)))),
        ),
      );
      assert.deepStrictEqual(yield* isOpen, [false]);
    }),
  );
});
