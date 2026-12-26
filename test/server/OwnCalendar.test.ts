/** The calendar of the staff at an address for calendar programs: what it has, for whom, and until when. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Redacted, String } from "effect";
import { HttpServer } from "effect/http";

import type { CalendarEventInput } from "#domain/Calendar";
import { CalendarDate } from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import type { AdminId } from "#domain/Ids";
import * as Calendar from "#server/Calendar";
import * as Credentials from "#server/Credentials";
import { Database } from "#server/database/Database";
import * as Departures from "#server/Departures";
import { Backend } from "#server/http/Backend";
import { inquiry, operation } from "#server/Operation";
import * as OwnCalendar from "#server/OwnCalendar";
import * as Staff from "#server/Staff";
import * as Todos from "#server/Todos";

import { send } from "../support/calls.ts";
import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const day = (text: string) => CalendarDate.make(text);

const event = (title: string, startsOn: string, values: Partial<CalendarEventInput> = {}): CalendarEventInput => ({
  title,
  text: "",
  startsOn: day(startsOn),
  endsOn: day(startsOn),
  startsAt: null,
  endsAt: null,
  repeats: null,
  until: null,
  serverId: null,
  publish: null,
  ...values,
});

/** The path that an administrator gives to their calendar program. */
const addressOf = (admin: AdminId) =>
  Effect.map(
    operation(OwnCalendar.share).pipe(Desk.asAdmin(admin)),
    ({ href }) => new URL(Redacted.value(href)).pathname,
  );

const statusOf = (path: string) => Effect.map(send(path, { isProgram: true }), ({ status }) => status);

/** The lines of the calendar that say what it has, and when. */
const read = Effect.fnUntraced(function* (path: string) {
  const answer = yield* send(path, { isProgram: true });
  assert.strictEqual(answer.status, 200);
  assert.strictEqual(answer.headers.get("content-type"), "text/calendar; charset=utf-8");
  const lines = String.split(yield* Effect.promise(() => answer.text()), "\r\n");
  return Array.filter(lines, (line) => /^(SUMMARY|DTSTART|DTEND)/u.test(line));
});

layer(Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer)), {
  buildPerTest: true,
})("The calendar for other programs", (test) => {
  test.effect("has events and what is due, on the clocks of the operator, and what its administrator may see", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const roleId = yield* operation(Staff.addRole({ name: "Helpers", permissions: ["support"], leavesOut: [] }));
      const ben = yield* Desk.addAdmin("Ben", [], { roleId });
      yield* Effect.gen(function* () {
        yield* operation(Calendar.add(event("Holidays, all of us", "2025-02-03", { endsOn: day("2025-02-04") })));
        // The first day that the address has is 15 December.
        yield* operation(Calendar.add(event("Fair", "2024-12-13", { endsOn: day("2024-12-16") })));
        yield* operation(Calendar.add(event("Inventory", "2024-12-12", { endsOn: day("2024-12-14") })));
        yield* operation(
          Calendar.add(
            event("Standup", "2025-01-20", {
              startsAt: ClockTime.make("10:00"),
              endsAt: ClockTime.make("10:30"),
              repeats: "weekly",
              until: day("2025-01-27"),
            }),
          ),
        );
        yield* operation(
          Todos.add({
            title: "Call the bank",
            text: "",
            assigneeId: ben,
            about: null,
            steps: [],
            dueOn: day("2025-01-22"),
          }),
        );
      }).pipe(Desk.asAdmin(ada));
      assert.deepStrictEqual(yield* read(yield* addressOf(ben)), [
        "DTSTART;VALUE=DATE:20241213",
        "DTEND;VALUE=DATE:20241217",
        "SUMMARY:Fair",
        "DTSTART:20250120T100000Z",
        "DTEND:20250120T103000Z",
        "SUMMARY:Standup",
        "DTSTART:20250127T100000Z",
        "DTEND:20250127T103000Z",
        "SUMMARY:Standup",
        "DTSTART;VALUE=DATE:20250203",
        "DTEND;VALUE=DATE:20250205",
        "SUMMARY:Holidays\\, all of us",
        "DTSTART;VALUE=DATE:20250122",
        "DTEND;VALUE=DATE:20250123",
        "SUMMARY:Call the bank",
      ]);
    }),
  );

  test.effect("is read by whoever has its address, until that is ended or its administrator is shut out", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const ben = yield* Desk.addAdmin("Ben");
      const isShared = Effect.map(inquiry(OwnCalendar.isShared).pipe(Desk.asAdmin(ben)), (found) => found.isShared);
      assert.isFalse(yield* isShared);
      const before = yield* addressOf(ben);
      const same = yield* addressOf(ben);
      assert.isTrue(yield* isShared);
      assert.deepStrictEqual(yield* Effect.forEach([before, same], statusOf), [200, 200]);
      assert.strictEqual(yield* statusOf(`${String.slice(0, -4)(before)}AAAA`), 404);
      assert.strictEqual(yield* statusOf("/api/calendars/staff/bWFkZSB1cA"), 404);

      yield* operation(OwnCalendar.unshare).pipe(Desk.asAdmin(ben));
      yield* operation(OwnCalendar.unshare).pipe(Desk.asAdmin(ben));
      const after = yield* addressOf(ben);
      assert.deepStrictEqual(yield* Effect.forEach([before, same, after], statusOf), [404, 404, 200]);

      yield* World.setRules({ staffNetworks: ["198.51.100.0/24"] });
      assert.strictEqual(yield* statusOf(after), 404);
      yield* World.setRules({ staffNetworks: [] });
      assert.strictEqual(yield* statusOf(after), 200);

      yield* operation(Credentials.shutOut({ _tag: "Admin", id: ben })).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* statusOf(after), 404);
      const last = yield* addressOf(ben);
      assert.strictEqual(yield* statusOf(last), 200);

      const heirs = { tickets: null, todos: null, projects: null, waiting: null };
      yield* operation(Departures.leave(ben, { at: null, heirs, removesKeys: false })).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* statusOf(last), 404);
      yield* operation(Staff.comeBack(ben)).pipe(Desk.asAdmin(ada));
      assert.strictEqual(yield* statusOf(last), 404);

      const activities = yield* Database.use(({ read: from }) =>
        from.query.activities.findMany({ orderBy: { id: "asc" } }),
      );
      assert.deepStrictEqual(
        Array.filter(
          Array.map(activities, ({ activity }) => activity._tag),
          (tag) => /^Calendar(Uns|S)hared$/u.test(tag),
        ),
        ["CalendarShared", "CalendarUnshared", "CalendarShared", "CalendarShared"],
      );
    }),
  );
});
