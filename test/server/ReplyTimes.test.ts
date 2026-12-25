/** Until when tickets are to be answered, and who hears of it. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Predicate, Struct } from "effect";
import { TestClock } from "effect/testing";

import { CalendarDate } from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import type { AdminId, TicketId } from "#domain/Ids";
import { noTargets, type ReplyTimesInput } from "#domain/ReplyTimes";
import type { TicketStatusId } from "#domain/TicketStatus";
import { always } from "#domain/WorkTime";
import * as Automation from "#server/Automation";
import * as Filing from "#server/Filing";
import { inquiry, operation, withAccount } from "#server/Operation";
import * as ReplyTimes from "#server/ReplyTimes";
import * as Support from "#server/Support";
import * as Workbench from "#server/Workbench";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const unsaid: ReplyTimesInput = {
  week: always,
  restDays: [],
  targets: noTargets,
  showsTargets: false,
  showsHours: false,
  departments: [],
  reminders: [],
};

const say = (values: Partial<ReplyTimesInput>) => operation(ReplyTimes.save({ ...unsaid, ...values }));
const seen = inquiry(ReplyTimes.view);

const rest = (day: string) => ({ day: CalendarDate.make(day), name: { en: "Closed" }, shift: null });

/** Every hour of these is one of work. */
const targets = { high: 60, medium: 240, low: null, next: 120 };

/** A desk with somebody who answers, and a customer. */
const desk = Effect.gen(function* () {
  const ada = yield* Desk.addAdmin("Ada", [], { notices: { tickets: "now" } });
  const { id: customerId } = yield* World.addCustomer();
  const departmentId = yield* Desk.addDepartment("Desk");
  return { ada, customerId, departmentId };
});

const dueFor = (admin: AdminId, id: TicketId) =>
  Effect.map(Desk.staffView(admin, id), ({ dueAt }) => (Predicate.isNull(dueAt) ? null : DateTime.formatIso(dueAt)));

layer(World.layer, { buildPerTest: true })("An answer", (test) => {
  test.effect("is due as the operator says, from the first message that nobody has answered", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      const former = yield* Desk.open(customerId, departmentId);
      yield* TestClock.adjust("1 minute");
      yield* say({ targets });
      assert.isNull(yield* dueFor(ada, former.id));
      const { id, number } = yield* Desk.open(customerId, departmentId);
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T16:01:00.000Z");
      yield* TestClock.adjust("1 hour");
      yield* Desk.reply(customerId, number);
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T16:01:00.000Z");

      // A note is no answer, and once staff have answered nothing is due.
      yield* Desk.answer(ada, id, { internal: true });
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T16:01:00.000Z");
      yield* Desk.answer(ada, id);
      assert.isNull(yield* dueFor(ada, id));
      // Each answer after the first one has a time of its own.
      yield* Desk.reply(customerId, number);
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T15:01:00.000Z");
    }),
  );

  test.effect("is due sooner if a ticket is more urgent, and as before in another department", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      const other = yield* Desk.addDepartment("Sales");
      yield* say({ targets, departments: [{ id: other, targets: { ...noTargets, high: 30 } }] });
      const { id } = yield* Desk.open(customerId, departmentId);
      const edit = (values: Parameters<typeof Filing.edit>[1]) =>
        operation(Filing.edit(id, values)).pipe(Desk.asAdmin(ada));
      yield* edit({ departmentId: other });
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T16:00:00.000Z");
      yield* edit({ priority: "high" });
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T12:30:00.000Z");
      yield* edit({ priority: "low" });
      assert.isNull(yield* dueFor(ada, id));
    }),
  );

  test.effect("stays due when tickets are merged or split", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      yield* say({ targets });
      const one = yield* Desk.open(customerId, departmentId);
      yield* TestClock.adjust("1 hour");
      const two = yield* Desk.open(customerId, departmentId);
      yield* operation(Filing.merge({ tickets: [one.id, two.id] })).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* dueFor(ada, one.id), "2025-01-15T16:00:00.000Z");
      const { replies } = yield* Desk.staffView(ada, one.id);
      const last = Array.takeRight(
        Array.map(
          Array.sortWith(replies, Struct.get("id"), (a, b) => (a < b ? -1 : 1)),
          Struct.get("id"),
        ),
        1,
      );
      const made = yield* operation(
        Filing.split(one.id, { replies: last, subject: "Another thing", departmentId, priority: "high", tells: false }),
      ).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* dueFor(ada, one.id), "2025-01-15T16:00:00.000Z");
      assert.strictEqual(yield* dueFor(ada, made.id), "2025-01-15T14:00:00.000Z");
    }),
  );

  test.effect("is waited for after a call that somebody has noted", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      yield* say({ targets });
      const said = { ...Desk.question, departmentId, internal: true, source: "phone" } as const;
      const { id } = yield* operation(withAccount(customerId)(Support.openFor(said, []))).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* dueFor(ada, id), "2025-01-15T16:00:00.000Z");
      yield* Desk.answer(ada, id);
      assert.isNull(yield* dueFor(ada, id));
    }),
  );

  test.effect("puts tickets in order, before those for which none is due", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      const undated = yield* Desk.open(customerId, departmentId);
      yield* TestClock.adjust("1 minute");
      yield* say({ targets });
      const usual = yield* Desk.open(customerId, departmentId);
      const urgent = yield* Desk.open(customerId, departmentId);
      yield* operation(Filing.edit(urgent.id, { priority: "high" })).pipe(Desk.asAdmin(ada));
      const { entries } = yield* inquiry(Support.staffList({ status: "waiting" })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(entries, Struct.get("id")), [urgent.id, usual.id, undated.id]);
      const after = yield* inquiry(Support.staffList({ status: "waiting", before: usual.id })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(Array.map(after.entries, Struct.get("id")), [undated.id]);
      const queue = yield* inquiry(Workbench.list({})).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(
        Array.map(queue.entries, ({ due }) => due?._tag ?? null),
        ["Moment", "Moment", null],
      );
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Reminders of an answer", (test) => {
  const remindersOf = Desk.telling(Automation.run);

  test.effect("go once to whom the operator has named, before and after it was due", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      const boss = yield* Desk.addAdmin("Bea");
      const early = { minutes: -60, reader: { _tag: "Assignee" } } as const;
      const late = { minutes: 60, reader: { _tag: "Admin", adminId: boss } } as const;
      yield* say({ targets, reminders: [early, late] });
      const { id } = yield* Desk.open(customerId, departmentId);
      yield* TestClock.adjust("179 minutes");
      assert.deepStrictEqual(yield* remindersOf, []);
      yield* TestClock.adjust("1 minute");
      // Nobody takes care of it, so that all in the department hear of it.
      assert.deepStrictEqual(yield* remindersOf, ["StaffReplyDue to Staff"]);
      assert.deepStrictEqual(yield* remindersOf, []);

      // Saying the same again reminds nobody again. A new urgency does.
      yield* say({ targets, reminders: [late, early] });
      assert.deepStrictEqual(yield* remindersOf, []);
      yield* operation(Filing.edit(id, { priority: "high", assigneeId: ada })).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* remindersOf, ["StaffReplyDue to Colleague", "StaffReplyDue to Person"]);
      yield* Desk.answer(ada, id);
      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(yield* remindersOf, []);
    }),
  );

  test.effect("wait while a ticket is put off, and until somebody is there again", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      const shift = { from: ClockTime.make("09:00"), until: ClockTime.make("17:00") };
      yield* say({
        week: { ...always, wednesday: shift, thursday: shift },
        targets,
        reminders: [{ minutes: 60, reader: { _tag: "Department" } }],
      });
      const { id } = yield* Desk.open(customerId, departmentId);
      // It was due at 16:00, and an hour of work later is when the day ends.
      yield* World.setDay("2025-01-16");
      const held = yield* Desk.addStatus("On hold", "held");
      const setTo = (status: TicketStatusId) => operation(Filing.edit(id, { status })).pipe(Desk.asAdmin(ada));
      yield* setTo(held);
      assert.deepStrictEqual(yield* remindersOf, []);
      yield* setTo("open");
      assert.deepStrictEqual(yield* remindersOf, ["StaffReplyDue to Staff"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("What the operator promises", (test) => {
  test.effect("is counted, and shown to customers only if the operator wants it", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* desk;
      yield* say({ targets });
      const { id, number } = yield* Desk.open(customerId, departmentId);
      const late = yield* Desk.open(customerId, departmentId);
      yield* Desk.answer(ada, id);
      yield* TestClock.adjust("5 hours");
      World.isWith(yield* seen, { kept: { inTime: 1, all: 2 } });
      // One that is closed without an answer was not waited for.
      yield* operation(Filing.edit(late.id, { status: "closed" })).pipe(Desk.asAdmin(ada));
      World.isWith(yield* seen, { kept: { inTime: 1, all: 1 } });

      yield* Desk.reply(customerId, number);
      const promised = Effect.map(
        inquiry(Support.departmentChoices("guest")),
        Array.map(({ answersBy }) => answersBy),
      );
      assert.isNull((yield* Desk.view(customerId, number)).dueAt);
      assert.deepStrictEqual(yield* promised, [null]);
      yield* say({ targets, showsTargets: true });
      assert.isNotNull((yield* Desk.view(customerId, number)).dueAt);
      const now = yield* DateTime.now;
      assert.deepStrictEqual(yield* promised, [
        {
          high: DateTime.add(now, { minutes: targets.high }),
          medium: DateTime.add(now, { minutes: targets.medium }),
          low: null,
        },
      ]);
      // It is counted from the first message that waits for an answer.
      assert.isNull((yield* Desk.view(customerId, number)).overdue);
      yield* TestClock.adjust(Duration.minutes(targets.next + 90));
      assert.strictEqual((yield* Desk.view(customerId, number)).overdue, 90);
    }),
  );

  test.effect("tells customers when somebody is there, and of the rest days to come", () =>
    Effect.gen(function* () {
      assert.isNull(yield* inquiry(ReplyTimes.hours));
      yield* say({ showsHours: true, restDays: [rest("2025-01-01"), rest("2025-01-20"), rest("2025-12-25")] });
      const hours = yield* inquiry(ReplyTimes.hours);
      assert.deepStrictEqual(hours, { week: always, restDays: [rest("2025-01-20")], timeZone: "UTC" });
    }),
  );
});
