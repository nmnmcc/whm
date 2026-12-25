/** What waits for the staff in one list, and who looks after it. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Struct } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import type { AdminId, CustomerId, InvoiceId, OrderId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { QueueKind } from "#domain/Vocabulary";
import type { QueueEntry } from "#domain/Workbench";
import * as Acceptance from "#server/Acceptance";
import * as Colleagues from "#server/Colleagues";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Endings from "#server/Endings";
import * as Failures from "#server/Failures";
import * as Logs from "#server/Logs";
import { inquiry, operation, withAccount } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Todos from "#server/Todos";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const addClerk = (name: string, permissions: ReadonlyArray<Permission>, leavesOut: ReadonlyArray<QueueKind> = []) =>
  Effect.flatMap(operation(Staff.addRole({ name: `${name}s`, permissions, leavesOut })), (roleId) =>
    Desk.addAdmin(name, [], { roleId }),
  );

const listFor = (id: AdminId, filter: Parameters<typeof Workbench.list>[0] = {}) =>
  inquiry(Workbench.list(filter)).pipe(
    Desk.asAdmin(id),
    Effect.map(({ entries }) => entries),
  );
const tagOf = ({ what }: QueueEntry) => what._tag;
const kindsFor = (id: AdminId, filter: Parameters<typeof Workbench.list>[0] = {}) =>
  Effect.map(listFor(id, filter), Array.map(tagOf));

/** Accepts an order of a customer. */
const accept = (customerId: CustomerId, id: OrderId, admin: AdminId) =>
  operation(withAccount(customerId)(Acceptance.accept(id))).pipe(Desk.asAdmin(admin));

const paid = (payableId: InvoiceId) =>
  ({ _tag: "Paid", payableId, reference: "pi_1", amount: World.dollars(1000), fee: null, kept: null }) as const;

/** Something of nearly every kind waits, on the 1st of February. */
const busy = Effect.gen(function* () {
  const ada = yield* Desk.addAdmin("Ada");
  const { id: vips } = yield* World.addGroup("VIP", {});
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const byHand = yield* World.addProduct({ prices: { monthly: 0 }, setup: "never" });

  const { id: one } = yield* World.addCustomer("Zenobia Quill");
  const { invoice } = yield* World.order(one, { products: [World.cartProduct(plan)] });
  yield* World.tell(paid(invoice.id));
  yield* World.work;
  yield* World.tell({
    _tag: "Disputed",
    payment: "pi_1",
    reference: "du_1",
    amount: World.dollars(1000),
    reason: "fraudulent",
    state: "answer",
    dueBy: DateTime.makeUnsafe("2025-02-03T12:00:00Z"),
    fee: null,
    takesBack: true,
  });
  const department = yield* Desk.addDepartment("Help");
  yield* Desk.open(one, department);

  const { id: other } = yield* World.addCustomer("Mary Shelley", { groupId: vips });
  const pending = yield* World.order(other, { products: [World.cartProduct(plan)] });
  yield* World.order(other, { products: [World.cartProduct(plan)] });
  // As it costs nothing, it is accepted at once.
  yield* World.order(other, { products: [World.cartProduct(byHand)] });
  const service = yield* Database.use(({ read }) =>
    read.query.services.findFirst({ where: { customerId: one }, columns: { id: true } }),
  );
  const serviceId = service?.id ?? assert.fail("There is no service.");
  yield* World.onAccount(
    one,
    Endings.request(serviceId, { kind: "end_of_period", reason: "Too slow", stopDomain: false }),
  );
  yield* operation(
    Failures.record({ _tag: "Provision", serviceId, work: "suspendOverdue" }, "ada.example", {
      _tag: "Elsewhere",
      detail: "",
    }),
  );
  yield* operation(
    Todos.add({
      title: "Buy tea",
      text: "",
      dueOn: CalendarDate.make("2025-02-02"),
      assigneeId: null,
      about: null,
      steps: [],
    }),
  ).pipe(Desk.asAdmin(ada));
  yield* World.work;
  yield* World.setDay("2025-02-01");
  return { ada, vips, pending, other };
});

layer(World.layer, { buildPerTest: true })("What waits for the staff", (test) => {
  test.effect("is one list, in which what is due first comes first", () =>
    Effect.gen(function* () {
      const { ada, vips } = yield* busy;
      const entries = yield* listFor(ada);
      const kinds = Array.map(entries, tagOf);
      assert.deepStrictEqual(Array.take(kinds, 4), ["Invoices", "Todo", "Dispute", "Cancellation"]);
      assert.sameMembers(Array.drop(kinds, 4), ["Ticket", "Order", "Order", "Service", "Failure"]);
      // Two invoices of one customer are one entry.
      World.isWith(entries[0]?.what, { count: 2, customers: 1, total: World.dollars(2000) });
      World.isWith(entries[2], { due: { _tag: "Moment", at: DateTime.makeUnsafe("2025-02-03T12:00:00Z") } });
      World.isWith(entries[3]?.what, { cause: "wish", reason: "Too slow" });

      assert.deepStrictEqual(yield* kindsFor(ada, { kind: "Invoice" }), ["Invoice", "Invoice"]);
      assert.deepStrictEqual(yield* kindsFor(ada, { due: "late" }), ["Invoices"]);
      assert.deepStrictEqual(yield* kindsFor(ada, { due: "week" }), ["Invoices", "Todo", "Dispute"]);
      assert.sameMembers(yield* kindsFor(ada, { groupId: vips }), ["Invoices", "Order", "Order", "Service"]);
      assert.sameMembers(yield* kindsFor(ada, { search: "quill" }), ["Dispute", "Cancellation", "Ticket", "Failure"]);
      const counts = yield* inquiry(Workbench.counts({ groupId: vips })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(
        Array.filter(counts, ({ count }) => count > 0),
        [
          { kind: "Order", count: 2, entries: 2 },
          { kind: "Service", count: 1, entries: 1 },
          { kind: "Invoice", count: 2, entries: 1 },
        ],
      );
    }),
  );

  test.effect("is there for those who may see it, and can be given to them alone", () =>
    Effect.gen(function* () {
      const { ada } = yield* busy;
      const clerk = yield* addClerk("Clara", ["billing"]);
      assert.deepStrictEqual(yield* kindsFor(clerk), ["Invoices", "Todo"]);
      assert.deepStrictEqual(yield* kindsFor(clerk, { kind: "Order" }), []);
      const counted = yield* inquiry(Workbench.counts({})).pipe(Desk.asAdmin(clerk));
      assert.deepStrictEqual(Array.map(counted, Struct.get("kind")), ["Invoice", "Payout", "Quote", "Todo"]);
      assert.deepStrictEqual(Array.map(yield* inquiry(Colleagues.able("Order")), Struct.get("name")), ["Ada"]);

      const orders = Array.map(yield* listFor(ada, { kind: "Order" }), ({ id }) => ({ kind: "Order", id }) as const);
      const first = Array.take(orders, 1);
      // What the clerk may not see is not there for them.
      yield* Workbench.assign({ entries: first, assigneeId: clerk }).pipe(Desk.asAdmin(clerk));
      const refused = yield* Workbench.assign({ entries: first, assigneeId: clerk }).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(refused, Struct.get("rule")), ["not_for_assignee"]);
      assert.lengthOf(yield* listFor(ada, { kind: "Order", assignee: "nobody" }), 2);
    }),
  );

  test.effect("does not wait for a role that leaves it to others, who can still be given it", () =>
    Effect.gen(function* () {
      const { ada } = yield* busy;
      const clerk = yield* addClerk("Clara", ["orders", "orders.change", "billing"], ["Order"]);
      assert.deepStrictEqual(yield* kindsFor(clerk), ["Invoices", "Todo"]);
      assert.deepStrictEqual(yield* kindsFor(clerk, { kind: "Order" }), []);
      const counted = yield* inquiry(Workbench.counts({})).pipe(Desk.asAdmin(clerk));
      assert.deepStrictEqual(Array.map(counted, Struct.get("kind")), ["Invoice", "Payout", "Quote", "Todo"]);

      const orders = Array.map(yield* listFor(ada, { kind: "Order" }), ({ id }) => ({ kind: "Order", id }) as const);
      const given = Workbench.assign({ entries: orders, assigneeId: ada }).pipe(Desk.asAdmin(clerk));
      assert.deepStrictEqual(yield* given, []);
      assert.lengthOf(yield* listFor(ada, { kind: "Order", assignee: ada }), 2);
    }),
  );

  test.effect("belongs to whom it is given until it is done", () =>
    Effect.gen(function* () {
      const { ada, other, pending } = yield* busy;
      const bo = yield* Desk.addAdmin("Bo");
      const some = Array.flatMap(yield* listFor(ada), ({ id, what: { _tag: kind } }) =>
        kind === "Order" || kind === "Ticket" || kind === "Todo" ? [{ kind, id }] : [],
      );
      const invoice = { kind: "Invoice", id: pending.invoice.id } as const;
      assert.deepStrictEqual(
        yield* Workbench.assign({ entries: [...some, invoice], assigneeId: bo }).pipe(Desk.asAdmin(ada)),
        [],
      );
      assert.sameMembers(yield* kindsFor(ada, { assignee: bo }), ["Invoices", "Todo", "Ticket", "Order", "Order"]);
      assert.sameMembers(yield* kindsFor(ada, { assignee: "mine" }), [
        "Invoices",
        "Dispute",
        "Cancellation",
        "Service",
        "Failure",
      ]);
      // The invoices of each are an entry of their own.
      assert.lengthOf(
        Array.filter(yield* kindsFor(bo, { assignee: "mine" }), (kind) => kind === "Invoices"),
        2,
      );
      const ofInvoices = Effect.map(
        inquiry(Workbench.counts({})),
        Array.filter(({ kind }) => kind === "Invoice"),
      );
      assert.deepStrictEqual(yield* ofInvoices.pipe(Desk.asAdmin(bo)), [{ kind: "Invoice", count: 2, entries: 2 }]);

      const orderId = pending.order.id;
      const logged = yield* inquiry(Logs.activities({ about: orderId, event: "WorkAssigned" }));
      // The log of an order has what is done with its invoice too.
      assert.sameDeepMembers(
        Array.flatMap(logged.entries, ({ activity }) =>
          activity._tag === "WorkAssigned" ? [Struct.pick(activity, ["subject", "from", "to"])] : [],
        ),
        [
          { subject: pending.order.number, from: null, to: "Bo" },
          { subject: "INV-2", from: null, to: "Bo" },
        ],
      );

      yield* accept(other, orderId, bo);
      const kept = Database.use(({ read }) => read.$count(tables.assignments, eq(tables.assignments.id, orderId)));
      assert.strictEqual(yield* kept, 1);
      yield* World.dailyWork;
      assert.strictEqual(yield* kept, 0);
    }),
  );

  test.effect("is due on the day that staff set, but not after a moment that others have set", () =>
    Effect.gen(function* () {
      const { ada } = yield* busy;
      const entries = Array.flatMap(yield* listFor(ada), ({ id, what: { _tag: kind } }) =>
        kind === "Dispute" || kind === "Ticket" || kind === "Todo" ? [{ kind, id }] : [],
      );
      const dues = Effect.map(listFor(ada), (all) =>
        Array.flatMap(all, ({ due, what: { _tag: kind } }): ReadonlyArray<readonly [string, string | null]> =>
          kind === "Dispute" || kind === "Ticket" || kind === "Todo"
            ? [[kind, due?._tag === "Day" ? due.day : (due?._tag ?? null)]]
            : [],
        ),
      );
      const plan = (dueOn: string | null) =>
        Workbench.schedule({ entries, dueOn: dueOn === null ? null : CalendarDate.make(dueOn) }).pipe(
          Desk.asAdmin(ada),
        );
      yield* plan("2025-02-10");
      assert.sameDeepMembers(yield* dues, [
        ["Dispute", "Moment"],
        ["Ticket", "2025-02-10"],
        ["Todo", "2025-02-10"],
      ]);
      yield* plan("2025-02-02");
      assert.sameDeepMembers(yield* dues, [
        ["Dispute", "2025-02-02"],
        ["Ticket", "2025-02-02"],
        ["Todo", "2025-02-02"],
      ]);
      yield* plan(null);
      assert.sameDeepMembers(yield* dues, [
        ["Dispute", "Moment"],
        ["Ticket", null],
        ["Todo", null],
      ]);
    }),
  );

  test.effect("leaves behind what was done today, of what everybody may see", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const clerk = yield* addClerk("Clara", ["orders"]);
      const { id: customerId } = yield* World.addCustomer();
      const { order } = yield* World.order(customerId, {
        products: [World.cartProduct(yield* World.addProduct({ prices: { monthly: 1000 } }))],
      });
      yield* accept(customerId, order.id, ada);
      yield* operation(
        Todos.add({ title: "Tea", text: "", dueOn: null, assigneeId: null, about: null, steps: [] }),
      ).pipe(Desk.asAdmin(ada));
      // The log is on the clock of the database.
      const createdAt = yield* DateTime.now;
      yield* operation(Writer.use((writer) => writer.update(tables.activities).set({ createdAt })));
      const doneFor = (id: AdminId) =>
        inquiry(Workbench.done({ adminId: ada })).pipe(
          Desk.asAdmin(id),
          Effect.map(({ entries }) => Array.map(entries, ({ activity }) => activity._tag)),
        );
      assert.deepStrictEqual(yield* doneFor(ada), ["TodoAdded", "OrderAccepted"]);
      assert.deepStrictEqual(yield* doneFor(clerk), ["OrderAccepted"]);
    }),
  );
});
