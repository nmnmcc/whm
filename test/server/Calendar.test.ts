import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";

import { CalendarEntry, type CalendarEventInput } from "#domain/Calendar";
import { CalendarDate } from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import { NotFound } from "#domain/Errors";
import * as Calendar from "#server/Calendar";
import { inquiry, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Todos from "#server/Todos";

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
  ...values,
});

/** What a to-do has besides its title and its day. */
const plain = { text: "", assigneeId: null, about: null, steps: [] };

const nameOf = CalendarEntry.match({
  Event: ({ title }) => title,
  Todo: ({ title }) => title,
  Service: ({ service }) => service.product.en,
  Domain: ({ name }) => name,
});

/** The days that have something, with how much of each kind, and what is named. */
const shown = (from: string, to: string, each?: number) =>
  Effect.map(
    inquiry(Calendar.days({ from: day(from), to: day(to), ...(each !== undefined && { each }) })),
    Array.map(({ count, day: on, entries, kind }) => [on, kind, count, ...Array.map(entries, nameOf)]),
  );

layer(World.layer, { buildPerTest: true })("The calendar", (test) => {
  test.effect("has events, once and again and again", () =>
    Effect.gen(function* () {
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      yield* ada(
        Effect.gen(function* () {
          const id = yield* operation(
            Calendar.add(event("Standup", "2026-01-05", { startsAt: ClockTime.make("09:00"), repeats: "weekly" })),
          );
          yield* operation(Calendar.add(event("Holidays", "2026-01-12", { endsOn: day("2026-01-13") })));
          assert.deepStrictEqual(yield* shown("2026-01-06", "2026-01-19"), [
            ["2026-01-12", "Event", 2, "Standup", "Holidays"],
            ["2026-01-13", "Event", 1, "Holidays"],
            ["2026-01-19", "Event", 1, "Standup"],
          ]);
          yield* operation(
            Calendar.edit(id, event("Standup", "2026-01-05", { repeats: "weekly", until: day("2026-01-12") })),
          );
          assert.deepStrictEqual(yield* shown("2026-01-14", "2026-01-26"), []);
          yield* operation(Calendar.remove(id));
          assert.instanceOf(yield* Effect.flip(inquiry(Calendar.event(id))), NotFound);
        }),
      );
    }),
  );

  test.effect("has what is due, counts all of it and shows only what one may see", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* World.setDay("2026-01-01");
      const { id } = yield* World.addCustomer("Grace Hopper");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, {
        products: Array.makeBy(3, () => World.cartProduct(plan)),
      });
      yield* World.pay(invoice, "ch_1");
      yield* sql`update services set status = 'active'`;
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      yield* ada(operation(Todos.add({ title: "Call the bank", ...plain, dueOn: day("2026-02-01") })));
      const done = yield* ada(operation(Todos.add({ title: "Done", ...plain, dueOn: day("2026-02-01") })));
      yield* ada(operation(Todos.settle({ isDone: true, todos: [done] })));
      const found = yield* ada(shown("2026-01-15", "2026-02-15", 2));
      assert.deepStrictEqual(
        Array.map(found, (row) => row.slice(0, 3)),
        [
          ["2026-02-01", "Todo", 1],
          ["2026-02-01", "Service", 3],
        ],
      );
      assert.deepStrictEqual(
        Array.map(found, (row) => row.length - 3),
        [1, 2],
      );

      const roleId = yield* operation(Staff.addRole({ name: "Helpers", permissions: ["support"], leavesOut: [] }));
      const ben = Desk.asAdmin(yield* Desk.addAdmin("Ben", [], { roleId }));
      assert.deepStrictEqual(yield* ben(shown("2026-01-15", "2026-02-15")), [
        ["2026-02-01", "Todo", 1, "Call the bank"],
      ]);

      // What ended is due no more.
      yield* sql`update services set status = 'terminated'`;
      assert.deepStrictEqual(yield* ada(shown("2026-01-15", "2026-02-15")), [
        ["2026-02-01", "Todo", 1, "Call the bank"],
      ]);
    }),
  );
});
