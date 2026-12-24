/** What staff see before them: the numbers of their desk, and the tickets that they work on. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId } from "#domain/Ids";
import { noTargets } from "#domain/ReplyTimes";
import type { ListCondition, ListConditions } from "#domain/TicketConditions";
import { always } from "#domain/WorkTime";
import * as Desk from "#server/Desk";
import * as Filing from "#server/Filing";
import { inquiry, operation } from "#server/Operation";
import * as ReplyTimes from "#server/ReplyTimes";
import * as Support from "#server/Support";

import { addAdmin, addDepartment, answer, asAdmin, open, reply } from "../support/desk.ts";
import * as World from "../support/world.ts";

const isNot = false;

const allOf = (...of: ReadonlyArray<ListCondition>): ListConditions => ({ needs: "all", of });

const idsIn = (admin: AdminId, filter: Parameters<typeof Support.staffList>[0]) =>
  Effect.map(inquiry(Support.staffList(filter)).pipe(asAdmin(admin)), ({ entries }) =>
    Array.map(entries, Struct.get("id")),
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

  test.effect("shows the tickets of which several things are asked at once, in the order of the work", () =>
    Effect.gen(function* () {
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      const ann = yield* addAdmin("Ann");
      const { id } = yield* World.addCustomer();
      const earliest = yield* open(id, desk);
      yield* TestClock.adjust("1 minute");
      const second = yield* open(id, sales);
      yield* TestClock.adjust("1 minute");
      const third = yield* open(id, sales);
      yield* answer(ann, third.id);
      const conditions = allOf(
        { _tag: "Department", isNot, departments: [desk, sales] },
        { _tag: "Meaning", isNot, meanings: ["waiting"] },
      );
      // Whoever has waited longest comes first, as in every queue.
      assert.deepStrictEqual(yield* idsIn(ann, { conditions }), [earliest.id, second.id]);
      assert.deepStrictEqual(yield* idsIn(ann, { conditions, before: earliest.id }), [second.id]);
      assert.deepStrictEqual(yield* idsIn(ann, { conditions, departmentId: sales }), [second.id]);
      assert.deepStrictEqual(yield* idsIn(ann, { conditions: allOf({ _tag: "Own", isNot }) }), [third.id]);
      yield* reply(id, third.number);
      assert.deepStrictEqual(yield* idsIn(ann, { conditions }), [third.id, earliest.id, second.id]);
    }),
  );
});
