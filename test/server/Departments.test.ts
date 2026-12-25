/** Departments: where their mail arrives, who belongs to them, in which order they stand, and how they do. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { DepartmentId } from "#domain/Ids";
import { noTargets } from "#domain/ReplyTimes";
import type { DepartmentInput } from "#domain/Support";
import { Email } from "#domain/Text";
import * as Automation from "#server/Automation";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";

import {
  addAdmin,
  addColleague,
  addDepartment,
  addStatus,
  answer,
  answerOf,
  asAdmin,
  open,
  openAsGuest,
  staffView,
} from "../support/desk.ts";
import * as World from "../support/world.ts";

const help = Email.make("help@host.example");
const support = Email.make("support@host.example");
const sales = Email.make("sales@host.example");

const seen = (id: DepartmentId) => inquiry(Support.departmentDetail(id));

const edit = Effect.fnUntraced(function* (id: DepartmentId, values: Partial<DepartmentInput>) {
  yield* operation(Support.editDepartment(id, { ...(yield* seen(id)), ...values }));
});

layer(World.layer, { buildPerTest: true })("A department", (test) => {
  test.effect("has several addresses, none of which another one can have", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk", { email: support, aliases: [help, support] });
      World.isWith(yield* seen(desk), { email: support, aliases: [help] });
      assert.strictEqual(yield* answerOf(addDepartment("Sales", { aliases: [help] })), "departments_email_taken");
      const other = yield* addDepartment("Sales", { email: sales });
      assert.strictEqual(yield* answerOf(edit(other, { email: support })), "departments_email_taken");

      // It answers from another one of its addresses, and gives one away.
      yield* edit(desk, { email: help, aliases: [] });
      World.isWith(yield* seen(desk), { email: help, aliases: [] });
      yield* edit(other, { aliases: [support] });
      World.isWith(yield* seen(other), { email: sales, aliases: [support] });
    }),
  );

  test.effect("leaves its addresses to the one that takes its place, which answers from the one it has", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk", { email: support });
      const quiet = yield* addDepartment("Quiet");
      const other = yield* addDepartment("Sales", { email: sales, aliases: [help] });
      World.isWith(yield* inquiry(Support.departmentUses(other)), { addresses: [help, sales] });
      yield* operation(Support.removeDepartment(other, { successor: desk }));
      World.isWith(yield* seen(desk), { email: support, aliases: [help, sales] });
      yield* operation(Support.removeDepartment(desk, { successor: quiet }));
      World.isWith(yield* seen(quiet), { email: support, aliases: [help, sales] });
    }),
  );

  test.effect("stands where staff have put it, and a new one last", () =>
    Effect.gen(function* () {
      const one = yield* addDepartment("One");
      const two = yield* addDepartment("Two");
      const order = Effect.map(inquiry(Support.departmentList), Array.map(Struct.get("id")));
      yield* operation(Support.arrangeDepartments([two, one]));
      assert.deepStrictEqual(yield* order, [two, one]);
      const three = yield* addDepartment("Three");
      assert.deepStrictEqual(yield* order, [two, one, three]);
    }),
  );

  test.effect("has the colleagues who are put into it, and those who belong to none see all tickets", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const other = yield* addDepartment("Sales");
      const ada = yield* addAdmin("Ada");
      const grace = yield* addColleague("Grace", ["support"], [desk]);
      const theirs = (id: DepartmentId, belongs: boolean) =>
        operation(Staff.belong(grace, id, belongs)).pipe(asAdmin(ada));
      yield* theirs(other, true);
      yield* theirs(other, true);
      yield* theirs(desk, false);
      yield* openAsGuest(desk);
      yield* openAsGuest(other);
      const visible = Effect.map(inquiry(Support.staffList({})).pipe(asAdmin(grace)), ({ entries }) => entries.length);
      assert.strictEqual(yield* visible, 1);
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Staff.departmentMembers), ({ departments, name, open: held }) => [
          name,
          departments,
          held,
        ]),
        [
          ["Ada", [], 0],
          ["Grace", [other], 0],
        ],
      );
      yield* theirs(other, false);
      assert.strictEqual(yield* visible, 2);
      // Nobody changes those who may do more than they may themselves.
      const lesser = yield* addColleague("Alan", ["admins.change"]);
      assert.strictEqual(
        yield* answerOf(operation(Staff.belong(ada, desk, true)).pipe(asAdmin(lesser))),
        "permission_not_yours",
      );
    }),
  );

  test.effect("says how many tickets are open there, and how it did of late", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk", { targets: { ...noTargets, medium: 60 } });
      const ada = yield* addAdmin("Ada");
      World.isWith(yield* seen(desk), {
        lately: { opened: 0, kept: { all: 0, inTime: 0 }, firstReply: null, score: null },
      });
      const soon = yield* open(id, desk);
      const late = yield* open(id, desk);
      yield* TestClock.adjust("30 minutes");
      yield* answer(ada, soon.id);
      yield* TestClock.adjust("1 hour");
      yield* answer(ada, late.id);
      assert.deepStrictEqual(yield* inquiry(Support.departmentCounts), [{ id: desk, open: 2 }]);
      World.isWith(yield* seen(desk), {
        lately: { opened: 2, kept: { all: 2, inTime: 1 }, firstReply: 60, score: null },
      });
      yield* TestClock.adjust("31 days");
      World.isWith(yield* seen(desk), {
        lately: { opened: 0, kept: { all: 0, inTime: 0 }, firstReply: null, score: null },
      });
    }),
  );

  test.effect("closes tickets in which nobody answers after a time of its own", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const ada = yield* addAdmin("Ada");
      const usual = yield* addDepartment("Desk");
      const sooner = yield* addDepartment("Sales", { closesAfter: 24 });
      const tickets = [yield* open(id, usual), yield* open(id, sooner)];
      const asked = yield* addStatus("Asked", "resting");
      yield* Effect.forEach(tickets, (ticket) => answer(ada, ticket.id, { status: asked }));
      const states = Effect.forEach(tickets, (ticket) =>
        Effect.map(staffView(ada, ticket.id), ({ status }) => status.id === "closed"),
      );
      const later = Effect.gen(function* () {
        yield* TestClock.adjust("25 hours");
        yield* Automation.run;
        return yield* states;
      });
      // Without a rule for all departments, only those that have one of their own close tickets.
      yield* World.setRules({ closeTicketsAfter: null });
      assert.deepStrictEqual(yield* later, [false, true]);
      yield* World.setRules({ closeTicketsAfter: 48 });
      assert.deepStrictEqual(yield* later, [true, true]);
    }),
  );
});
