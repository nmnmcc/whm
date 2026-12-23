import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import * as Acceptance from "#server/Acceptance";
import { Database } from "#server/database/Database";
import { known, operation } from "#server/Operation";
import * as Orders from "#server/Orders";
import * as Provisioning from "#server/Provisioning";
import * as Withdrawals from "#server/Withdrawals";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

/** A product that no panel sets up. */
const byHand = World.addProduct({ prices: { monthly: 1000 }, values: { module: null, moduleSettings: {} } });

const ticketsNow = Effect.gen(function* () {
  const { read } = yield* Database;
  const tickets = yield* read.query.tickets.findMany({ with: { replies: true }, orderBy: { createdAt: "asc" } });
  return Array.map(tickets, ({ departmentId, replies, serviceId, status, subject }) => ({
    departmentId,
    serviceId,
    status,
    subject,
    replies: Array.map(replies, ({ adminId, author, internal }) => ({ adminId, author, internal })),
  }));
});

layer(World.layer, { buildPerTest: true })("Work by hand", (test) => {
  test.effect("is asked of staff in a ticket when wsctl acts on a service without a panel", () =>
    Effect.gen(function* () {
      const department = yield* Desk.addDepartment("Technik");
      yield* World.setRules({ handWork: department });
      const { id: customerId } = yield* World.addCustomer();
      const service = yield* World.running(customerId, yield* byHand);
      const ticket = {
        departmentId: department,
        serviceId: service.id,
        status: "open" as const,
        replies: [{ adminId: null, author: "staff" as const, internal: true }],
      };
      assert.deepStrictEqual(yield* ticketsNow, [{ ...ticket, subject: "To be set up: example.com" }]);
      assert.strictEqual(yield* World.mailsOf("TicketReplied"), 0);
      assert.strictEqual(yield* World.mailsOf("StaffTicket"), 1);

      // What staff do themselves needs no ticket.
      const admin = yield* Desk.addAdmin("Ada");
      const subject = { customerId, id: service.id };
      yield* Provisioning.suspend(subject, { _tag: "Staff", note: "" }).pipe(Desk.asAdmin(admin));
      yield* Provisioning.unsuspend(subject, "any");
      assert.deepStrictEqual(
        Array.map(yield* ticketsNow, ({ subject: about }) => about),
        ["To be set up: example.com", "To be reactivated: example.com"],
      );
    }),
  );

  test.effect("is not to delete what was never set up", () =>
    Effect.gen(function* () {
      yield* World.setRules({ handWork: yield* Desk.addDepartment("Technik"), acceptPaidOrders: false });
      const { id: customerId } = yield* World.addCustomer();
      const { order } = yield* World.order(customerId, { products: [World.cartProduct(yield* byHand)] });
      const { read } = yield* Database;
      const server = yield* known(read.query.servers.findFirst());
      const { id } = yield* known(read.query.services.findFirst({ where: { orderId: order.id } }));
      const services = [{ id, serverId: server.id, username: "", isSetUp: false, isWelcomed: false }];
      yield* World.onAccount(customerId, Acceptance.accept(order.id, { services, domains: [] }));
      yield* operation(
        Orders.withOwnerOf(order.id)(Withdrawals.withdraw(order.id, { as: "cancelled", endsRunning: false })),
      );
      yield* World.work;
      assert.deepStrictEqual(yield* ticketsNow, []);
    }),
  );

  test.effect("is asked of nobody unless the operator chose a department", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* byHand);
      assert.deepStrictEqual(yield* ticketsNow, []);
    }),
  );

  test.effect("is not asked for services that a panel sets up", () =>
    Effect.gen(function* () {
      yield* World.setRules({ handWork: yield* Desk.addDepartment("Technik") });
      const { id: customerId } = yield* World.addCustomer();
      yield* World.running(customerId, yield* World.addProduct({ prices: { monthly: 1000 } }));
      assert.deepStrictEqual(yield* ticketsNow, []);
    }),
  );
});
