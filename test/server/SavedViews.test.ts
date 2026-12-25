/** The lists that staff narrow down and keep: what is in them for whom, who may change them, and who is told of it. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Ref } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, SavedViewId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { SavedViewInput, ViewConditions, ViewedList } from "#domain/SavedViews";
import type { ListCondition, ListConditions } from "#domain/TicketConditions";
import { Writer } from "#server/database/Database";
import { domains } from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import { inquiry, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as SavedViews from "#server/SavedViews";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";
import * as TicketStatuses from "#server/TicketStatuses";

import { addAdmin, addDepartment, addStatus, answer, answerOf, asAdmin, open, staffView } from "../support/desk.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

const isNot = false;

const allOf = (...of: ReadonlyArray<ListCondition>): ListConditions => ({ needs: "all", of });

const tickets = (...of: ReadonlyArray<ListCondition>): ViewConditions => ({
  _tag: "Tickets",
  filter: { conditions: allOf(...of) },
});

const customers = (filter: Extract<ViewConditions, { readonly _tag: "Customers" }>["filter"]): ViewConditions => ({
  _tag: "Customers",
  filter,
});

const projects = (filter: Extract<ViewConditions, { readonly _tag: "Projects" }>["filter"]): ViewConditions => ({
  _tag: "Projects",
  filter,
});

const viewOf = (values: Partial<SavedViewInput>): SavedViewInput => ({
  name: "View",
  conditions: customers({}),
  reader: { _tag: "Self" },
  isWatched: false,
  ...values,
});

const keep = (admin: AdminId, values: Partial<SavedViewInput>) =>
  operation(SavedViews.add(viewOf(values))).pipe(asAdmin(admin));

const edit = (admin: AdminId, id: SavedViewId, values: Partial<SavedViewInput>) =>
  operation(SavedViews.edit(id, viewOf(values))).pipe(asAdmin(admin));

const remove = (admin: AdminId, id: SavedViewId) => operation(SavedViews.remove(id)).pipe(asAdmin(admin));

const viewsOf = (admin: AdminId, list: ViewedList) => inquiry(SavedViews.all(list)).pipe(asAdmin(admin));

const countsFor = (admin: AdminId, list: ViewedList) =>
  Effect.map(
    viewsOf(admin, list),
    Array.map(({ count, name }) => [name, count]),
  );

const countOf = (admin: AdminId, conditions: ViewConditions) =>
  inquiry(SavedViews.count(conditions)).pipe(asAdmin(admin));

/** Somebody who may do only this. */
const addClerk = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
  const roleId = yield* operation(Staff.addRole({ name: `${name}s`, permissions, leavesOut: [] }));
  return { roleId, id: yield* addAdmin(name, [], { roleId }) };
});

/** What mails have said is new, with how many there were. */
const news = Effect.gen(function* () {
  yield* World.work;
  const { mails } = yield* World.Outside;
  return Array.flatMap(yield* Ref.get(mails), (message) =>
    message._tag === "StaffView" ? [[message.count, ...message.names]] : [],
  );
});

layer(World.layer, { buildPerTest: true })("Saved views", (test) => {
  test.effect("count what the one who asks sees in each list", () =>
    Effect.gen(function* () {
      const ann = yield* addAdmin("Ann");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id: one } = yield* World.addCustomer("Zenobia Quill");
      const { id: other } = yield* World.addCustomer("Mary Shelley");
      yield* World.running(one, plan);
      yield* World.order(other, { products: [World.cartProduct(plan)] });
      yield* open(one, yield* addDepartment("Help"));

      assert.strictEqual(yield* countOf(ann, customers({})), 2);
      assert.strictEqual(yield* countOf(ann, customers({ search: "quill" })), 1);
      assert.strictEqual(yield* countOf(ann, customers({ status: "open" })), 2);
      assert.strictEqual(yield* countOf(ann, customers({ status: "closed" })), 0);
      assert.strictEqual(yield* countOf(ann, customers({ owing: "any" })), 1);
      // The service of the one goes on for a month, and that of the other does not run yet.
      assert.strictEqual(yield* countOf(ann, customers({ dueWithin: 7 })), 0);
      assert.strictEqual(yield* countOf(ann, customers({ dueWithin: 31 })), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Orders", filter: { payment: "unpaid" } }), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Services", filter: { status: "active" } }), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Invoices", filter: {} }), 2);
      assert.strictEqual(yield* countOf(ann, { _tag: "Invoices", filter: { status: "unpaid" } }), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Tickets", filter: { status: "waiting" } }), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Queue", filter: { kind: "Ticket" } }), 1);
      assert.strictEqual(yield* countOf(ann, { _tag: "Queue", filter: { search: "shelley", kind: "Ticket" } }), 0);
    }),
  );

  test.effect("have projects and their tasks for whoever may see them, as long as the operator keeps projects", () =>
    Effect.gen(function* () {
      yield* World.setRules({ projects: true });
      const ann = yield* addAdmin("Ann");
      const { id: clerk } = yield* addClerk("Ben", ["customers"]);
      const { id: lena } = yield* World.addCustomer("Lena");
      yield* operation(
        Projects.create(
          {
            ...blank,
            title: "Shop",
            customerId: lena,
            tasks: [{ title: "Write the texts", assigneeId: null, dueOn: null, checklist: [] }],
          },
          { id: ann, permissions: ["all"] },
        ),
      ).pipe(asAdmin(ann));
      assert.strictEqual(yield* countOf(ann, projects({ state: "unfinished" })), 1);
      assert.strictEqual(yield* countOf(ann, projects({ state: "finished" })), 0);
      assert.strictEqual(yield* countOf(ann, { _tag: "Tasks", filter: { search: "texts" } }), 1);

      const kept = { reader: { _tag: "Everyone" }, conditions: projects({}) } as const;
      yield* keep(ann, { ...kept, name: "Work" });
      assert.deepStrictEqual(yield* countsFor(ann, "Projects"), [["Work", 1]]);
      assert.deepStrictEqual(yield* countsFor(clerk, "Projects"), []);
      yield* World.setRules({ projects: false });
      assert.deepStrictEqual(yield* countsFor(ann, "Projects"), []);
    }),
  );

  test.effect("find customers whose domains are not renewed by themselves", () =>
    Effect.gen(function* () {
      const ann = yield* addAdmin("Ann");
      const { domain } = yield* World.holding();
      assert.strictEqual(yield* countOf(ann, customers({ renewal: "off" })), 0);
      yield* operation(
        Writer.use((writer) => writer.update(domains).set({ autoRenew: false }).where(eq(domains.id, domain.id))),
      );
      assert.strictEqual(yield* countOf(ann, customers({ renewal: "off" })), 1);
    }),
  );

  test.effect("ask several things of tickets at once", () =>
    Effect.gen(function* () {
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const [ann, ben] = [yield* addAdmin("Ann"), yield* addAdmin("Ben", [sales])];
      const { id } = yield* World.addCustomer();
      yield* open(id, desk);
      const second = yield* open(id, sales);
      const third = yield* open(id, sales);
      yield* answer(ann, third.id);
      yield* operation(Support.watch(second.id, true)).pipe(asAdmin(ann));

      const view = yield* keep(ann, {
        name: "Waiting",
        conditions: tickets(
          { _tag: "Department", isNot, departments: [desk, sales] },
          { _tag: "Meaning", isNot, meanings: ["waiting"] },
        ),
      });
      yield* keep(ann, { name: "Own", conditions: tickets({ _tag: "Own", isNot }) });
      yield* keep(ann, { name: "Of others", conditions: tickets({ _tag: "Own", isNot: true }) });
      yield* keep(ann, { name: "Watched", conditions: tickets({ _tag: "Watched", isNot }) });
      yield* keep(ann, { name: "Done", conditions: tickets({ _tag: "Meaning", isNot, meanings: ["done"] }) });
      assert.deepStrictEqual(yield* countsFor(ann, "Tickets"), [
        ["Done", 0],
        ["Of others", 2],
        ["Own", 1],
        ["Waiting", 2],
        ["Watched", 1],
      ]);
      // Each list has its own.
      assert.deepStrictEqual(yield* countsFor(ann, "Customers"), []);

      // What somebody keeps for themselves is nobody else's.
      assert.deepStrictEqual(yield* countsFor(ben, "Tickets"), []);
      assert.strictEqual(yield* answerOf(remove(ben, view)), "NotFound");
      assert.strictEqual(yield* answerOf(edit(ben, view, {})), "NotFound");
      yield* remove(ann, view);
      assert.strictEqual(yield* answerOf(remove(ann, view)), "NotFound");
    }),
  );

  test.effect("are for a role or for everyone if whoever may change settings makes them", () =>
    Effect.gen(function* () {
      const ann = yield* addAdmin("Ann");
      const { id: ben, roleId } = yield* addClerk("Ben", ["customers"]);
      yield* World.addCustomer();
      const everyone = yield* keep(ann, { name: "All", reader: { _tag: "Everyone" } });
      yield* keep(ann, { name: "Role", reader: { _tag: "Role", roleId } });
      const ofTickets = yield* keep(ann, { reader: { _tag: "Everyone" }, conditions: tickets() });
      assert.deepStrictEqual(yield* countsFor(ben, "Customers"), [
        ["All", 1],
        ["Role", 1],
      ]);
      World.isWith((yield* viewsOf(ben, "Customers"))[0], { mayChange: false });
      World.isWith((yield* viewsOf(ann, "Customers"))[0], { mayChange: true });
      // Nobody has views of a list that they may not see.
      assert.deepStrictEqual(yield* countsFor(ben, "Tickets"), []);
      assert.strictEqual(yield* answerOf(edit(ben, ofTickets, {})), "NotFound");

      const forAll = { reader: { _tag: "Everyone" } } as const;
      assert.strictEqual(yield* answerOf(keep(ben, forAll)), "view_for_others");
      assert.strictEqual(yield* answerOf(edit(ben, everyone, { name: "Mine" })), "view_for_others");
      assert.strictEqual(yield* answerOf(remove(ben, everyone)), "view_for_others");
      const own = yield* keep(ben, { name: "Own" });
      assert.strictEqual(yield* answerOf(edit(ben, own, forAll)), "view_for_others");
      yield* edit(ben, own, { name: "Renamed" });
      assert.deepStrictEqual(
        Array.map(yield* countsFor(ben, "Customers"), ([name]) => name),
        ["All", "Renamed", "Role"],
      );
    }),
  );

  test.effect("go on with what takes the place of something that is gone", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const ann = yield* addAdmin("Ann");
      const [gone, kept] = [yield* addStatus("Waiting for parts", "waiting"), yield* addStatus("Later", "waiting")];
      const { id } = yield* World.addCustomer();
      const ticket = yield* open(id, desk);
      yield* keep(ann, { name: "A", conditions: tickets({ _tag: "Status", isNot, ticketStatuses: [gone] }) });
      yield* keep(ann, { name: "B", conditions: { _tag: "Tickets", filter: { status: gone } } });
      yield* operation(Filing.edit(ticket.id, { status: gone })).pipe(asAdmin(ann));
      World.isWith(yield* inquiry(TicketStatuses.uses(gone)), { open: 1, tickets: 1, views: 2 });
      yield* operation(TicketStatuses.remove(gone, { successor: kept }));
      assert.strictEqual((yield* staffView(ann, ticket.id)).status.id, kept);
      assert.deepStrictEqual(yield* countsFor(ann, "Tickets"), [
        ["A", 1],
        ["B", 1],
      ]);
      yield* operation(Filing.edit(ticket.id, { status: "open" })).pipe(asAdmin(ann));
      yield* operation(TicketStatuses.remove(kept, { successor: "closed" }));
      assert.deepStrictEqual(yield* countsFor(ann, "Tickets"), [
        ["A", 0],
        ["B", 0],
      ]);
    }),
  );

  test.effect("tell whoever watches them once an hour what is new in them", () =>
    Effect.gen(function* () {
      const ann = yield* addAdmin("Ann");
      const { id: ben } = yield* addClerk("Ben", ["customers"]);
      yield* World.addCustomer("Zenobia Quill");
      const conditions = customers({ status: "active" });
      const view = yield* keep(ann, { conditions, isWatched: true });
      yield* keep(ben, { conditions });
      World.isWith((yield* viewsOf(ann, "Customers"))[0], { isWatched: true });
      World.isWith((yield* viewsOf(ben, "Customers"))[0], { isWatched: false });

      // What is there already is no news.
      yield* SavedViews.tell;
      assert.deepStrictEqual(yield* news, []);
      yield* World.addCustomer("Mary Shelley");
      yield* World.addCustomer("Ada Byron");
      yield* TestClock.adjust("59 minutes");
      yield* SavedViews.tell;
      assert.deepStrictEqual(yield* news, []);
      yield* TestClock.adjust("1 minute");
      yield* SavedViews.tell;
      assert.deepStrictEqual(yield* news, [[2, "Ada Byron", "Mary Shelley"]]);
      yield* TestClock.adjust("1 hour");
      yield* SavedViews.tell;
      assert.strictEqual((yield* news).length, 1);

      // Nor is what is in it because it asks something else from now on.
      yield* edit(ann, view, { conditions: customers({}), isWatched: true });
      yield* SavedViews.tell;
      yield* TestClock.adjust("1 hour");
      yield* SavedViews.tell;
      assert.strictEqual((yield* news).length, 1);
      yield* edit(ann, view, { conditions: customers({}), isWatched: false });
      yield* World.addCustomer("Percy Shelley");
      yield* TestClock.adjust("1 hour");
      yield* SavedViews.tell;
      assert.strictEqual((yield* news).length, 1);
    }),
  );

  test.effect("tell nobody of what they may not see any more", () =>
    Effect.gen(function* () {
      yield* addAdmin("Ann");
      const { id: ben, roleId } = yield* addClerk("Ben", ["customers"]);
      const allow = (permission: Permission) =>
        operation(Staff.editRole(roleId, { name: "Bens", permissions: [permission], leavesOut: [] }));
      yield* keep(ben, { isWatched: true });
      yield* SavedViews.tell;
      yield* allow("orders");
      yield* World.addCustomer();
      yield* TestClock.adjust("1 hour");
      yield* SavedViews.tell;
      assert.deepStrictEqual(yield* news, []);
      yield* allow("customers");
      World.isWith((yield* viewsOf(ben, "Customers"))[0], { isWatched: false });
    }),
  );
});
