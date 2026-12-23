/** What staff see before them: the numbers of their desk, and the lists that they keep. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, TicketViewId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import { noTargets } from "#domain/ReplyTimes";
import type { ListCondition, ListConditions } from "#domain/TicketConditions";
import type { TicketViewInput } from "#domain/TicketViews";
import { always } from "#domain/WorkTime";
import { Writer } from "#server/database/Database";
import { admins, roles } from "#server/database/schema/index";
import * as Desk from "#server/Desk";
import * as Filing from "#server/Filing";
import { first, inquiry, known, operation } from "#server/Operation";
import * as ReplyTimes from "#server/ReplyTimes";
import * as Support from "#server/Support";
import * as TicketStatuses from "#server/TicketStatuses";
import * as TicketViews from "#server/TicketViews";

import { addAdmin, addDepartment, addStatus, answer, answerOf, asAdmin, open, reply } from "../support/desk.ts";
import * as World from "../support/world.ts";

const isNot = false;

const allOf = (...of: ReadonlyArray<ListCondition>): ListConditions => ({ needs: "all", of });

const listOf = (values: Partial<TicketViewInput>): TicketViewInput => ({
  name: "List",
  conditions: allOf(),
  reader: { _tag: "Self" },
  ...values,
});

const keep = (admin: AdminId, values: Partial<TicketViewInput>) =>
  operation(TicketViews.add(listOf(values))).pipe(asAdmin(admin));

const countsFor = (admin: AdminId) =>
  Effect.map(
    inquiry(Desk.views).pipe(asAdmin(admin)),
    Array.map(({ count, name }) => [name, count]),
  );

const remove = (admin: AdminId, view: TicketViewId) => operation(TicketViews.remove(view)).pipe(asAdmin(admin));

const idsIn = (admin: AdminId, filter: Parameters<typeof Support.staffList>[0]) =>
  Effect.map(inquiry(Support.staffList(filter)).pipe(asAdmin(admin)), ({ entries }) =>
    Array.map(entries, Struct.get("id")),
  );

/** Gives an administrator a role of their own that may do only this. */
const restrict = (admin: AdminId, ...permissions: ReadonlyArray<Permission>) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const role = yield* known(first(writer.insert(roles).values({ name: "Desk", permissions }).returning()));
      yield* writer.update(admins).set({ roleId: role.id }).where(eq(admins.id, admin));
      return role.id;
    }),
  );

layer(World.layer, { buildPerTest: true })("The desk", (test) => {
  test.effect("says what waits, for how long, for whom, and what is late", () =>
    Effect.gen(function* () {
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const [ann, ben] = [yield* addAdmin("Ann", [desk]), yield* addAdmin("Ben")];
      const { id } = yield* World.addCustomer();
      yield* operation(
        ReplyTimes.save({
          week: always,
          restDays: [],
          targets: { ...noTargets, medium: 60 },
          showsTargets: false,
          showsHours: false,
          departments: [],
          reminders: [],
        }),
      );
      assert.deepStrictEqual(yield* inquiry(Desk.own).pipe(asAdmin(ann)), {
        waiting: 0,
        longest: null,
        own: 0,
        unassigned: 0,
        late: 0,
      });
      const begun = yield* DateTime.now;
      const early = yield* open(id, desk);
      yield* TestClock.adjust("50 minutes");
      const taken = yield* open(id, desk);
      yield* open(id, sales);
      yield* operation(Filing.edit(taken.id, { assigneeId: ann })).pipe(asAdmin(ann));
      yield* TestClock.adjust("20 minutes");
      World.isWith(yield* inquiry(Desk.own).pipe(asAdmin(ann)), {
        waiting: 2,
        longest: begun,
        own: 1,
        unassigned: 1,
        late: 1,
      });
      World.isWith(yield* inquiry(Desk.own).pipe(asAdmin(ben)), { waiting: 3, own: 0, unassigned: 2 });

      yield* answer(ben, early.id);
      yield* answer(ben, early.id);
      assert.deepStrictEqual(
        Array.map(
          yield* inquiry(Desk.ofColleagues).pipe(asAdmin(ben)),
          ({ answersToday, firstAnswerMinutes, name, open: held, waiting }) => [
            name,
            held,
            waiting,
            answersToday,
            firstAnswerMinutes,
          ],
        ),
        [
          ["Ann", 1, 1, 0, null],
          ["Ben", 1, 0, 2, 70],
        ],
      );
      yield* TestClock.adjust("1 day");
      const later = yield* inquiry(Desk.ofColleagues).pipe(asAdmin(ben));
      World.isWith(later[1], { answersToday: 0, firstAnswerMinutes: 70 });
      yield* TestClock.adjust("7 days");
      World.isWith((yield* inquiry(Desk.ofColleagues).pipe(asAdmin(ben)))[1], { firstAnswerMinutes: null });
    }),
  );

  test.effect("keeps lists that ask several things at once, and counts what is in them", () =>
    Effect.gen(function* () {
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const [ann, ben] = [yield* addAdmin("Ann"), yield* addAdmin("Ben", [sales])];
      const { id } = yield* World.addCustomer();
      const earliest = yield* open(id, desk);
      yield* TestClock.adjust("1 minute");
      const second = yield* open(id, sales);
      yield* TestClock.adjust("1 minute");
      const third = yield* open(id, sales);
      yield* answer(ann, third.id);
      yield* operation(Support.watch(second.id, true)).pipe(asAdmin(ann));

      const both = allOf(
        { _tag: "Department", isNot, departments: [desk, sales] },
        { _tag: "Meaning", isNot, meanings: ["waiting"] },
      );
      const view = yield* keep(ann, { name: "Waiting", conditions: both });
      yield* keep(ann, { name: "Own", conditions: allOf({ _tag: "Own", isNot }) });
      yield* keep(ann, { name: "Of others", conditions: allOf({ _tag: "Own", isNot: true }) });
      yield* keep(ann, { name: "Watched", conditions: allOf({ _tag: "Watched", isNot }) });
      yield* keep(ann, { name: "Done", conditions: allOf({ _tag: "Meaning", isNot, meanings: ["done"] }) });
      assert.deepStrictEqual(yield* countsFor(ann), [
        ["Done", 0],
        ["Of others", 2],
        ["Own", 1],
        ["Waiting", 2],
        ["Watched", 1],
      ]);
      // Whoever has waited longest comes first, as in every queue.
      assert.deepStrictEqual(yield* idsIn(ann, { view }), [earliest.id, second.id]);
      assert.deepStrictEqual(yield* idsIn(ann, { view, before: earliest.id }), [second.id]);
      assert.deepStrictEqual(yield* idsIn(ann, { view, departmentId: sales }), [second.id]);
      // One can look before one keeps it.
      assert.deepStrictEqual(yield* idsIn(ann, { conditions: allOf({ _tag: "Own", isNot }) }), [third.id]);
      yield* reply(id, third.number);
      assert.deepStrictEqual(yield* idsIn(ann, { view }), [third.id, earliest.id, second.id]);

      // What somebody keeps for themselves is nobody else's.
      assert.deepStrictEqual(yield* countsFor(ben), []);
      assert.strictEqual(yield* answerOf(idsIn(ben, { view })), "NotFound");
      assert.strictEqual(yield* answerOf(remove(ben, view)), "NotFound");
      yield* remove(ann, view);
      assert.strictEqual(yield* answerOf(idsIn(ann, { view })), "NotFound");
    }),
  );

  test.effect("has lists for a role or for everyone, which only whoever may change settings makes", () =>
    Effect.gen(function* () {
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const [ann, ben] = [yield* addAdmin("Ann"), yield* addAdmin("Ben", [desk])];
      const roleId = yield* restrict(ben, "support", "support.change");
      const { id } = yield* World.addCustomer();
      yield* open(id, desk);
      yield* open(id, sales);
      const everyone = yield* keep(ann, { name: "All", reader: { _tag: "Everyone" } });
      yield* keep(ann, { name: "Role", reader: { _tag: "Role", roleId } });
      assert.deepStrictEqual(yield* countsFor(ben), [
        ["All", 1],
        ["Role", 1],
      ]);
      assert.strictEqual(yield* answerOf(keep(ben, { reader: { _tag: "Everyone" } })), "list_for_others");
      const change = operation(TicketViews.edit(everyone, listOf({ name: "Mine" }))).pipe(asAdmin(ben));
      assert.strictEqual(yield* answerOf(change), "list_for_others");
      const own = yield* keep(ben, { name: "Own" });
      assert.strictEqual(
        yield* answerOf(operation(TicketViews.edit(own, listOf({ reader: { _tag: "Everyone" } }))).pipe(asAdmin(ben))),
        "list_for_others",
      );
      yield* operation(TicketViews.edit(own, listOf({ name: "Renamed" }))).pipe(asAdmin(ben));
      assert.deepStrictEqual(
        Array.map(yield* countsFor(ben), ([name]) => name),
        ["All", "Renamed", "Role"],
      );
    }),
  );

  test.effect("goes on with a list that names something that is gone", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const ann = yield* addAdmin("Ann");
      const [gone, kept] = [yield* addStatus("Waiting for parts", "waiting"), yield* addStatus("Later", "waiting")];
      const { id } = yield* World.addCustomer();
      const ticket = yield* open(id, desk);
      yield* keep(ann, { conditions: allOf({ _tag: "Status", isNot, ticketStatuses: [gone] }) });
      yield* operation(Filing.edit(ticket.id, { status: gone })).pipe(asAdmin(ann));
      yield* operation(TicketStatuses.remove(gone, { successor: kept }));
      assert.deepStrictEqual(yield* countsFor(ann), [["List", 1]]);
      yield* operation(Filing.edit(ticket.id, { status: "open" })).pipe(asAdmin(ann));
      yield* operation(TicketStatuses.remove(kept, {}));
      assert.deepStrictEqual(yield* countsFor(ann), [["List", 0]]);
    }),
  );
});
