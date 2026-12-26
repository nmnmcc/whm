import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Redacted, Schema, Struct } from "effect";
import { HttpServer } from "effect/http";
import { SqlClient } from "effect/sql";

import { Amount } from "#domain/Amount";
import {
  CalendarEntry,
  CalendarEventInput,
  type CalendarKind,
  type CalendarWindow,
  type DayEntries,
  movedTo,
  PlacedEvent,
} from "#domain/Calendar";
import { CalendarDate } from "#domain/CalendarDate";
import { ClockTime } from "#domain/ClockTime";
import { agree } from "#domain/Discount";
import { NotFound } from "#domain/Errors";
import type { Permission } from "#domain/Permission";
import { HostName } from "#domain/Text";
import * as Calendar from "#server/Calendar";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { inquiry, known, operation } from "#server/Operation";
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

/** What a to-do has besides its title and its day. */
const plain = { text: "", assigneeId: null, about: null, steps: [] };

const nameOf: (entry: CalendarEntry) => string = CalendarEntry.match({
  Event: ({ title }) => title,
  Work: ({ title }) => title.en ?? "",
  Due: ({ what }) => (what._tag === "Todo" ? what.title : what._tag),
  Task: ({ task }) => task,
  Service: ({ service }) => service.product.en ?? "",
  Domain: ({ isExpiry, name }) => (isExpiry ? `${name} expires` : name),
});

/** The days that have something, with how much of each kind, and what is named. */
const shown = (from: string, to: string, more: Pick<CalendarWindow, "each" | "kind"> = {}) =>
  Effect.map(
    inquiry(Calendar.days({ from: day(from), to: day(to), ...more })),
    Array.map((one: DayEntries) => [one.day, one.kind, one.count, ...Array.map(one.entries, nameOf)]),
  );

/** The entries of one kind. */
const entriesOf = (kind: CalendarKind, from: string, to: string) =>
  Effect.map(
    inquiry(Calendar.days({ from: day(from), to: day(to), kind })),
    Array.flatMap((one: DayEntries) => one.entries),
  );

/** A server at which work can be done, as a service runs on it. */
const addServer = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
  return yield* known(Effect.succeed(service.serverId ?? undefined));
});

const added = (input: CalendarEventInput) =>
  Effect.map(operation(Calendar.add(input)), (placed) => {
    assert(PlacedEvent.guards.Event(placed));
    return placed.id;
  });

layer(World.layer, { buildPerTest: true })("The calendar", (test) => {
  test.effect("has events, once and again and again", () =>
    Effect.gen(function* () {
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      yield* ada(
        Effect.gen(function* () {
          const id = yield* added(
            event("Standup", "2026-01-05", { startsAt: ClockTime.make("09:00"), repeats: "weekly" }),
          );
          yield* added(event("Holidays", "2026-01-12", { endsOn: day("2026-01-13") }));
          // What takes the whole day comes before what has a time.
          assert.deepStrictEqual(yield* shown("2026-01-06", "2026-01-19"), [
            ["2026-01-12", "event", 2, "Holidays", "Standup"],
            ["2026-01-13", "event", 1, "Holidays"],
            ["2026-01-19", "event", 1, "Standup"],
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

  test.effect("moves an event and takes that back, and all of one that comes again", () =>
    Effect.gen(function* () {
      const timeOf = (id: Effect.Success<ReturnType<typeof added>>) =>
        Effect.map(inquiry(Calendar.event(id)), Struct.pick(["startsOn", "startsAt", "endsOn", "endsAt"]));
      const id = yield* added(
        event("Call", "2026-01-12", { startsAt: ClockTime.make("22:00"), endsAt: ClockTime.make("23:00") }),
      );
      const before = yield* timeOf(id);
      yield* operation(Calendar.move(id, movedTo(before, day("2026-01-14"), ClockTime.make("23:30"))));
      assert.deepStrictEqual(yield* timeOf(id), {
        startsOn: day("2026-01-14"),
        startsAt: ClockTime.make("23:30"),
        endsOn: day("2026-01-15"),
        endsAt: ClockTime.make("00:30"),
      });
      yield* operation(Calendar.move(id, before));
      assert.deepStrictEqual(yield* timeOf(id), before);

      const weekly = yield* added(event("Standup", "2026-01-05", { repeats: "weekly", until: day("2026-01-12") }));
      const later = { startsOn: day("2026-02-02"), startsAt: null, endsOn: day("2026-02-02"), endsAt: null };
      yield* operation(Calendar.move(weekly, later));
      assert.deepStrictEqual(yield* shown("2026-01-16", "2026-02-20"), [["2026-02-02", "event", 1, "Standup"]]);
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("publishes work at a server, which is planned work from then on and nothing beside it", () =>
    Effect.gen(function* () {
      const serverId = yield* addServer;
      const text = "Two new disks.";
      const id = yield* added(
        event("New disks", "2026-01-14", {
          text,
          serverId,
          startsAt: ClockTime.make("22:00"),
          endsOn: day("2026-01-15"),
          endsAt: ClockTime.make("01:30"),
        }),
      );
      const placed = yield* operation(
        Calendar.edit(id, {
          ...event("New disks", "2026-01-14", { text, serverId, publish: { isMailed: false } }),
          startsAt: ClockTime.make("22:00"),
          endsOn: day("2026-01-15"),
          endsAt: ClockTime.make("01:30"),
        }),
      );
      assert(PlacedEvent.guards.Issue(placed));
      assert.instanceOf(yield* Effect.flip(inquiry(Calendar.event(id))), NotFound);
      const { read } = yield* Database;
      const issue = yield* read.query.networkIssues.findFirst({ where: { id: placed.id }, with: { updates: true } });
      World.isWith(issue, { kind: "maintenance", serverId, status: "scheduled", title: { en: "New disks" } });
      World.isWith(issue?.updates[0], { body: { en: text }, mailed: 0 });
      assert.deepStrictEqual(yield* entriesOf("event", "2026-01-15", "2026-01-15"), [
        CalendarEntry.cases.Work.make({
          id: placed.id,
          title: { en: "New disks" },
          startsOn: day("2026-01-14"),
          startsAt: ClockTime.make("22:00"),
          endsOn: day("2026-01-15"),
          endsAt: ClockTime.make("01:30"),
        }),
      ]);

      // Whole days stay whole, and do not reach into the day after them.
      yield* operation(
        Calendar.add(
          event("New rooms", "2026-01-20", { text, serverId, endsOn: day("2026-01-21"), publish: { isMailed: false } }),
        ),
      );
      assert.deepStrictEqual(yield* shown("2026-01-16", "2026-01-25"), [
        ["2026-01-20", "event", 1, "New rooms"],
        ["2026-01-21", "event", 1, "New rooms"],
      ]);
      World.isWith((yield* entriesOf("event", "2026-01-20", "2026-01-20"))[0], { startsAt: null, endsAt: null });
    }).pipe((effect) => Effect.flatMap(Desk.addAdmin("Ada"), (ada) => Desk.asAdmin(ada)(effect))),
  );

  test.effect("has what has to be done and what is renewed, counts all of it and shows only what one may see", () =>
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
      yield* ada(operation(Todos.add({ title: "Whenever", ...plain, dueOn: null })));
      const done = yield* ada(operation(Todos.add({ title: "Done", ...plain, dueOn: day("2026-02-01") })));
      yield* ada(operation(Todos.settle({ isDone: true, todos: [done] })));
      const between = ["2026-01-25", "2026-02-15"] as const;
      const found = yield* ada(shown(...between, { each: 2 }));
      assert.deepStrictEqual(
        Array.map(found, (row) => [...row.slice(0, 3), row.length - 3]),
        [
          ["2026-02-01", "due", 1, 1],
          ["2026-02-01", "renewal", 3, 2],
        ],
      );

      const roleId = yield* operation(Staff.addRole({ name: "Helpers", permissions: ["support"], leavesOut: [] }));
      const ben = Desk.asAdmin(yield* Desk.addAdmin("Ben", [], { roleId }));
      assert.deepStrictEqual(yield* ben(shown(...between)), [["2026-02-01", "due", 1, "Call the bank"]]);
      assert.deepStrictEqual(yield* ben(shown(...between, { kind: "renewal" })), []);

      // What ended is renewed no more.
      yield* sql`update services set status = 'terminated'`;
      assert.deepStrictEqual(yield* ada(shown(...between)), [["2026-02-01", "due", 1, "Call the bank"]]);
    }),
  );

  test.effect("tells when a domain is renewed and when it expires, once if that is the same day", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { id } = yield* World.addCustomer("Grace Hopper");
      yield* operation(
        Writer.use((writer) =>
          writer.insert(tables.domains).values({
            customerId: id,
            name: HostName.make("example.com"),
            kind: "register",
            status: "active",
            years: 1,
            firstAmount: Amount.make(1000),
            recurringAmount: agree(Amount.make(1000)),
            registeredOn: day("2025-03-10"),
            expiresOn: day("2026-03-10"),
            nextDue: day("2026-03-01"),
            nextInvoice: day("2026-02-15"),
            registrant: World.registrant,
            nameservers: [],
          }),
        ),
      );
      const renewals = shown("2026-02-20", "2026-03-20", { kind: "renewal" });
      yield* Effect.gen(function* () {
        assert.deepStrictEqual(yield* renewals, [
          ["2026-03-01", "renewal", 1, "example.com"],
          ["2026-03-10", "renewal", 1, "example.com expires"],
        ]);
        yield* sql`update domains set expires_on = next_due`;
        assert.deepStrictEqual(yield* renewals, [["2026-03-01", "renewal", 1, "example.com"]]);
      }).pipe(Desk.asAdmin(yield* Desk.addAdmin("Ada")));
    }),
  );

  test.effect("tells what the daily work has done, and what it will do for one record or for how many", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* World.setDay("2026-01-10");
      const { id } = yield* World.addCustomer("Grace Hopper");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.pay(invoice, "ch_1");
      yield* sql`update services set status = 'active', next_due = '2026-01-20', next_invoice = '2026-01-11'`;
      const ada = Desk.asAdmin(yield* Desk.addAdmin("Ada"));
      const issuing = Effect.map(
        ada(entriesOf("automatic", "2026-01-08", "2026-01-15")),
        Array.filter((one: CalendarEntry) => one._tag === "Task" && one.task === "invoice"),
      );
      const [ahead] = yield* issuing;
      const customer = { id, name: "Grace Hopper", group: null };
      World.isWith(ahead, { count: 1, subject: { _tag: "Customer", customer }, runId: null });

      yield* World.setDay("2026-01-11");
      yield* World.dailyWork;
      const [done, ...others] = yield* issuing;
      assert.isEmpty(others);
      // By then there is an invoice.
      assert(done?._tag === "Task" && done.runId !== null && done.subject?._tag === "Invoice");
      assert.strictEqual(done.count, 1);
    }),
  );
});

layer(Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer)), {
  buildPerTest: true,
})("The calendar of the API", (test) => {
  test.effect("is written by everyone, and published by who may tell customers of the network", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const serverId = yield* addServer;
      const statusFor = Effect.fnUntraced(function* (
        permissions: ReadonlyArray<Permission>,
        publish: CalendarEventInput["publish"],
      ) {
        const { key } = yield* operation(
          Staff.addKey(ada, { description: "Plans", permissions, networks: [], days: null }),
        );
        const { status } = yield* send("/api/staff/calendar-events", {
          method: "POST",
          isProgram: true,
          headers: { authorization: `Bearer ${Redacted.value(key)}` },
          body: yield* Schema.encodeEffect(CalendarEventInput)(
            event("New disks", "2025-02-14", { text: "Two of them.", serverId, publish }),
          ),
        });
        return status;
      });
      assert.strictEqual(yield* statusFor(["support.change"], null), 200);
      assert.strictEqual(yield* statusFor(["support.change"], { isMailed: false }), 403);
      assert.strictEqual(yield* statusFor(["content", "support.change"], { isMailed: false }), 403);
      assert.strictEqual(yield* statusFor(["content", "content.change"], { isMailed: false }), 200);
    }),
  );
});
