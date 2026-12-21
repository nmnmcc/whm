import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import * as Amount from "#domain/Amount";
import type { Invoicing } from "#domain/Billables";
import type { AdminId, TicketId } from "#domain/Ids";
import * as Billables from "#server/Billables";
import { inquiry, operation } from "#server/Operation";
import * as TicketBills from "#server/TicketBills";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const bill = (admin: AdminId, ticket: TicketId, invoicing: Invoicing, description = "Moving the site") =>
  operation(TicketBills.bill(ticket, { description, amount: Amount.Price.make(4000), taxable: true, invoicing })).pipe(
    Desk.asAdmin(admin),
  );

layer(World.layer, { buildPerTest: true })("Billing from a ticket", (test) => {
  test.effect("makes billable items that are invoiced as staff say", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Desk");
      const { id } = yield* World.addCustomer();
      const ticket = yield* Desk.open(id, desk);
      const latest = yield* bill(ada, ticket.id, "held", "Later");
      yield* bill(ada, ticket.id, "now", "At once");
      yield* bill(ada, ticket.id, "next", "Next time");
      const { entries } = yield* inquiry(Billables.list({ customerId: id }));
      assert.deepStrictEqual(
        Array.map(entries, ({ description, plan }) => [description, plan?._tag ?? null]),
        [
          ["Next time", "NextInvoice"],
          ["At once", null],
          ["Later", "Held"],
        ],
      );
      const unpaid = yield* World.unpaid(id);
      assert.deepStrictEqual(
        Array.map(unpaid, ({ items }) => Array.map(items, ({ amount, description }) => `${description} ${amount}`)),
        [["At once 4000"]],
      );
      const { events } = yield* Desk.staffView(ada, ticket.id);
      const billed = Array.filter(events, ({ activity }) => activity._tag === "TicketBilled");
      assert.lengthOf(billed, 3);
      assert.isTrue(Array.some(events, (event) => event.id === latest));
    }),
  );

  test.effect("needs a customer, and a ticket that whoever bills sees", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const desk = yield* Desk.addDepartment("Desk");
      const sales = yield* Desk.addDepartment("Sales");
      const grace = yield* Desk.addAdmin("Grace", [sales]);
      const guest = yield* Desk.openAsGuest(desk);
      assert.strictEqual(yield* Desk.answerOf(bill(ada, guest.id, "next")), "ticket_without_customer");
      const { id } = yield* World.addCustomer();
      const ticket = yield* Desk.open(id, desk);
      assert.strictEqual(yield* Desk.answerOf(bill(grace, ticket.id, "next")), "NotFound");
      assert.deepStrictEqual((yield* inquiry(Billables.list({ customerId: id }))).entries, []);
    }),
  );
});
