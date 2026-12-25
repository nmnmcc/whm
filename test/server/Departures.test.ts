/** What becomes of the work of a colleague who leaves. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import { noAction } from "#domain/Automation";
import type { AdminId, TicketId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { Departure } from "#domain/Staff";
import { Email } from "#domain/Text";
import { everyTicket } from "#domain/TicketConditions";
import * as Automation from "#server/Automation";
import { Database } from "#server/database/Database";
import * as Departures from "#server/Departures";
import * as Logs from "#server/Logs";
import { inquiry, known, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Staff from "#server/Staff";
import * as Todos from "#server/Todos";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import { blank } from "../support/projects.ts";
import * as World from "../support/world.ts";

const nobody: Departure["heirs"] = { tickets: null, todos: null, projects: null, waiting: null };

const addClerk = (name: string, permissions: ReadonlyArray<Permission>) =>
  Effect.flatMap(operation(Staff.addRole({ name: `Role of ${name}`, permissions, leavesOut: [] })), (roleId) =>
    Desk.addAdmin(name, [], { roleId }),
  );

const plain = { text: "", assigneeId: null, about: null, steps: [], dueOn: null };

/** Grace takes care of one of everything. Ada is there to go on with it, and lets her go. */
const busy = Effect.gen(function* () {
  yield* World.setRules({ projects: true });
  const ada = yield* Desk.addAdmin("Ada");
  const grace = yield* Desk.addAdmin("Grace");
  const { id: customerId } = yield* World.addCustomer();
  const desk = yield* Desk.addDepartment("Desk");
  const byGrace = Desk.asAdmin(grace);

  const ticket = yield* Desk.open(customerId, desk);
  const done = yield* Desk.open(customerId, desk);
  for (const { id } of [ticket, done]) {
    yield* Workbench.assign({ entries: [{ kind: "Ticket", id }], assigneeId: grace }).pipe(byGrace);
  }
  yield* Desk.answer(grace, done.id, { status: "closed" });

  const rule = {
    name: "To Grace",
    enabled: true,
    conditions: everyTicket,
    does: { ...noAction, assignment: { _tag: "Person", adminId: grace } },
    tells: { adminIds: [], department: false },
  } as const;
  yield* operation(Automation.addRule(rule));

  const todo = yield* operation(Todos.add({ ...plain, title: "Call the bank", assigneeId: grace })).pipe(byGrace);
  const projectId = yield* operation(
    Projects.create({ ...blank, assigneeId: grace }, { id: grace, permissions: ["all"] }),
  ).pipe(byGrace);
  yield* operation(
    Projects.addTask(
      projectId,
      { title: "Move the files", assigneeId: grace, dueOn: null, checklist: [] },
      { id: grace, permissions: ["all"] },
    ),
  ).pipe(byGrace);
  const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { order } = yield* World.order(customerId, { products: [World.cartProduct(plan)] });
  yield* Workbench.assign({ entries: [{ kind: "Order", id: order.id }], assigneeId: grace }).pipe(byGrace);
  yield* World.work;
  return { ada, grace, customerId, desk, ticket, done, todo, projectId };
});

const leaving = (id: AdminId, by: AdminId, heirs: Partial<Departure["heirs"]>, at: DateTime.Utc | null = null) =>
  operation(Departures.leave(id, { at, heirs: { ...nobody, ...heirs }, removesKeys: true })).pipe(Desk.asAdmin(by));

const workOf = (id: AdminId) => Effect.map(inquiry(Departures.view(id)), Struct.get("work"));

const assigneeOf = (id: TicketId) =>
  Database.use(({ read }) =>
    known(read.query.tickets.findFirst({ where: { id }, columns: { assigneeId: true } })),
  ).pipe(Effect.map(Struct.get("assigneeId")));

layer(Post.layer, { buildPerTest: true })("A colleague who leaves", (test) => {
  test.effect("hands on what they had, and is shut out before that", () =>
    Effect.gen(function* () {
      const { ada, desk, customerId, done, grace, projectId, ticket } = yield* busy;
      assert.deepStrictEqual(yield* workOf(grace), { tickets: 1, todos: 1, projects: 1, waiting: 1 });
      const heirs = { tickets: ada, todos: ada, projects: ada, waiting: ada };
      yield* leaving(grace, ada, heirs);
      World.isWith(yield* inquiry(Departures.view(grace)), { disabled: true });
      yield* World.work;
      const none = { tickets: 0, todos: 0, projects: 0, waiting: 0 };
      assert.deepStrictEqual(yield* workOf(grace), none);
      assert.deepStrictEqual(yield* workOf(ada), { tickets: 1, todos: 1, projects: 1, waiting: 1 });

      // What was done stays under the name of who did it.
      assert.strictEqual(yield* assigneeOf(done.id), grace);
      const { events } = yield* Desk.staffView(ada, ticket.id);
      assert.deepInclude(
        Array.flatMap(events, ({ activity }) => (activity._tag === "TicketEdited" ? activity.changes : [])),
        { field: "assignee", from: "Grace", to: "Ada" },
      );
      const { entries } = yield* inquiry(Logs.activities({ adminId: ada }));
      assert.include(
        Array.map(entries, ({ activity }) => activity._tag),
        "ColleagueLeft",
      );
      World.isWith(
        yield* Database.use(({ read }) =>
          known(read.query.projectTasks.findFirst({ where: { projectId }, columns: { assigneeId: true } })),
        ),
        { assigneeId: ada },
      );

      // The rule goes on with whoever goes on.
      yield* TestClock.adjust("1 minute");
      const later = yield* Desk.open(customerId, desk);
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      assert.strictEqual(yield* assigneeOf(later.id), ada);
    }),
  );

  test.effect("leaves to nobody what nobody may see or was named for", () =>
    Effect.gen(function* () {
      const { ada, customerId, desk, grace, ticket } = yield* busy;
      const clerk = yield* addClerk("Clara", ["billing"]);
      const give = (heirs: Partial<Departure["heirs"]>) => Desk.answerOf(leaving(grace, ada, heirs));
      assert.strictEqual(yield* give({ tickets: clerk }), "not_for_assignee");
      assert.strictEqual(yield* give({ todos: grace }), "not_for_assignee");
      assert.strictEqual(yield* give({ projects: clerk }), "NotFound");

      // She gets the order only if she may see orders.
      yield* leaving(grace, ada, { waiting: clerk, todos: clerk });
      yield* World.work;
      assert.deepStrictEqual(yield* workOf(clerk), { tickets: 0, todos: 1, projects: 0, waiting: 0 });
      assert.strictEqual(yield* assigneeOf(ticket.id), null);

      // The rule still names her who is gone, and gives nothing to anybody.
      yield* TestClock.adjust("1 minute");
      const later = yield* Desk.open(customerId, desk);
      yield* TestClock.adjust("1 minute");
      yield* Automation.run;
      assert.strictEqual(yield* assigneeOf(later.id), null);
      assert.strictEqual(yield* Desk.answerOf(leaving(grace, ada, {})), "account_closed");
    }),
  );

  test.effect("does so at the time that was said, unless they stay after all", () =>
    Effect.gen(function* () {
      const { ada, grace } = yield* busy;
      const at = DateTime.add(yield* DateTime.now, { hours: 3 });
      yield* leaving(grace, ada, { tickets: ada }, at);
      World.isWith(yield* inquiry(Departures.view(grace)), {
        disabled: false,
        leavesAt: at,
        departure: { heirs: { ...nobody, tickets: ada }, removesKeys: true },
      });
      yield* operation(Departures.stay(grace)).pipe(Desk.asAdmin(ada));
      yield* TestClock.adjust("4 hours");
      yield* Departures.leaveOnTime;
      World.isWith(yield* inquiry(Departures.view(grace)), { disabled: false, leavesAt: null });

      const again = DateTime.add(yield* DateTime.now, { hours: 1 });
      yield* leaving(grace, ada, { tickets: ada }, again);
      yield* TestClock.adjust("59 minutes");
      yield* Departures.leaveOnTime;
      World.isWith(yield* inquiry(Departures.view(grace)), { disabled: false });
      yield* TestClock.adjust("1 minute");
      yield* Departures.leaveOnTime;
      yield* World.work;
      World.isWith(yield* inquiry(Departures.view(grace)), { disabled: true, leavesAt: null });
      World.isWith(yield* workOf(grace), { tickets: 0 });
      // It is done in the name of whoever has said so.
      const { entries } = yield* inquiry(Logs.activities({ adminId: ada }));
      assert.deepInclude(Array.map(entries, Struct.get("activity")), { _tag: "ColleagueLeft", name: "Grace" });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Colleagues who are invited", (test) => {
  test.effect("are called by their address, and their link is good for as long as was said", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const roleId = yield* operation(Staff.addRole({ name: "Desk", permissions: ["support"], leavesOut: [] }));
      const emails = Array.map(["grace@example.com", "edsger@example.com"], (address) => Email.make(address));
      const ids = yield* operation(Staff.invite({ emails, roleId, departments: [], language: "de", days: 3 })).pipe(
        Desk.asAdmin(ada),
      );
      const until = DateTime.add(yield* DateTime.now, { days: 3 });
      const invited = Array.filter(yield* inquiry(Staff.adminViews()), ({ id }) => Array.contains(ids, id));
      assert.deepStrictEqual(
        Array.map(invited, Struct.pick(["name", "hasJoined", "language", "invitedUntil", "role"])),
        Array.map(["edsger@example.com", "grace@example.com"], (name) => ({
          name,
          hasJoined: false,
          language: "de" as const,
          invitedUntil: until,
          role: "Desk",
        })),
      );
    }),
  );
});
