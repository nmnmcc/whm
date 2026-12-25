/** Reports and exports that go out by themselves. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Exit, Option, Ref, Schema, String } from "effect";
import { TestClock } from "effect/testing";

import { DispatchInput } from "#domain/Dispatches";
import { ExportInput } from "#domain/Exports";
import type { AdminId, DispatchId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Dispatches from "#server/Dispatches";
import * as Exports from "#server/Exports";
import { inquiry, operation } from "#server/Operation";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

/** Every day at one in the afternoon, an hour after the world begins. */
const usual = {
  reports: ["income"],
  exports: [],
  rhythm: { _tag: "Daily" },
  hour: 13,
  period: "this_month",
  withFiles: true,
  colleagues: [],
  addresses: ["office@example.com"],
} as const satisfies typeof DispatchInput.Encoded;

const add = (admin: AdminId, values: Partial<typeof DispatchInput.Encoded> = {}) =>
  Effect.flatMap(Schema.decodeEffect(DispatchInput)({ ...usual, ...values }), (input) =>
    operation(Dispatches.add(input)).pipe(Desk.asAdmin(admin)),
  );

const anExport = Effect.flatMap(
  Schema.decodeEffect(ExportInput)({
    name: "Customers",
    kind: "customers",
    columns: ["customer", "company"],
    filters: [],
  }),
  (input) => operation(Exports.add(input)),
);

/** Narrows down what an administrator may do. */
const allow = (id: AdminId, permissions: ReadonlyArray<Permission>) =>
  operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const role = writer.select({ id: tables.admins.roleId }).from(tables.admins).where(eq(tables.admins.id, id));
      yield* writer.update(tables.roles).set({ permissions }).where(eq(tables.roles.id, role));
    }),
  );

/** What goes out by now. */
const sent = Effect.gen(function* () {
  yield* Post.clear;
  yield* World.Outside.use(({ waiting }) => Ref.set(waiting, []));
  yield* Dispatches.order;
  yield* Post.send;
  return yield* Post.letters;
});
const readersNow = Effect.map(sent, (all) => Array.map(all, ({ recipient }) => recipient));

const paid = Effect.gen(function* () {
  const { id } = yield* World.addCustomer("Lena");
  const productId = yield* World.addProduct({ prices: { monthly: 1250 } });
  const { invoice } = yield* World.order(id, { products: [World.cartProduct(productId)] });
  assert.isNotNull(invoice);
  if (invoice !== null) yield* World.pay({ customerId: id, id: invoice.id }, "one");
});

const viewed = (admin: AdminId, id: DispatchId) =>
  Effect.map(inquiry(Dispatches.list).pipe(Desk.asAdmin(admin)), (all) =>
    Option.getOrThrow(Array.findFirst(all, (one) => one.id === id)),
  );

layer(Post.layer, { buildPerTest: true })("What goes out regularly", (test) => {
  test.effect("has the figures of a report and its file, comes once when it is due, and lets in who works here", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* paid;
      const exportId = yield* anExport;
      const id = yield* add(ada, { colleagues: [ada], exports: [exportId], reports: ["income", "domains"] });
      assert.deepStrictEqual(yield* sent, [], "it is not yet one o’clock");

      yield* TestClock.adjust("1 hour");
      assert.lengthOf(yield* sent, 2);
      const { enclosures, html, subject, text } = yield* Post.letterTo("ada@staff.example");
      assert.match(subject, /^Reports: 1\s?–\s?15 Jan 2025$/u);
      assert.include(text, "Income\nReceived: US$12.50\nRefunded: US$0.00\n");
      assert.match(text, /Entries: 1/u);
      assert.match(html, /<a href="[^"]*\/admin\/reports\/income\?from=2025-01-01/u);
      assert.deepStrictEqual(
        Array.map(enclosures, ({ name }) => name),
        ["income-2025-01-15.csv", "domains-2025-01-15.csv", "Customers 2025-01-15.csv"],
      );
      const [income] = enclosures;
      assert.include(new TextDecoder().decode(income?.content), "2025-01,USD,1,12.50");

      const outside = yield* Post.letterTo("office@example.com");
      assert.include(outside.text, "US$12.50");
      assert.notInclude(outside.text, "/admin/", "nobody else comes to the pages of the staff");

      const { read } = yield* Database;
      const logged = yield* read.query.emailLogs.findMany();
      assert.isTrue(
        Array.every(logged, ({ body }) => !String.includes("12.50")(body)),
        "the log is for more people",
      );

      assert.deepStrictEqual(yield* sent, []);
      yield* TestClock.adjust("1 day");
      assert.lengthOf(yield* sent, 2);
      World.isWith(yield* viewed(ada, id), {
        nextAt: DateTime.makeUnsafe("2025-01-17T13:00:00Z"),
        sentAt: DateTime.makeUnsafe("2025-01-16T13:00:00Z"),
      });
    }),
  );

  test.effect("is about the time before the day that it was due on, and goes out once after a long silence", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* add(ada, { rhythm: { _tag: "Monthly", day: 28 }, period: "last_month" });
      yield* World.setDay("2025-03-02");
      const [letter, ...others] = yield* sent;
      assert.deepStrictEqual(others, []);
      assert.match(letter?.subject ?? "", /^Reports: 1\s?–\s?31 Jan 2025$/u);
    }),
  );

  test.effect("does not go out in a pause, nor what was due in one, and at once if somebody wants that", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const id = yield* add(ada);
      const turn = (enabled: boolean) => operation(Dispatches.turn(id, enabled)).pipe(Desk.asAdmin(ada));
      yield* turn(false);
      yield* TestClock.adjust("2 hours");
      assert.deepStrictEqual(yield* sent, []);
      World.isWith(yield* viewed(ada, id), { enabled: false, nextAt: null });
      yield* turn(true);
      assert.deepStrictEqual(yield* sent, []);

      yield* operation(Dispatches.send(id)).pipe(Desk.asAdmin(ada));
      yield* Post.send;
      assert.deepStrictEqual(yield* Post.addressesWritten, ["office@example.com"]);
      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(yield* readersNow, ["office@example.com"]);
    }),
  );

  test.effect("goes to nobody of the staff who may not see all of it, and is not theirs to handle", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const ben = yield* Desk.addAdmin("Ben");
      yield* allow(ben, ["reports.support", "settings.change"]);
      const colleagues = [ben];
      assert.isTrue(Exit.isFailure(yield* Effect.exit(add(ada, { colleagues }))));
      assert.isTrue(Exit.isFailure(yield* Effect.exit(add(ada, { addresses: ["ben@staff.example"] }))));
      assert.isTrue(Exit.isFailure(yield* Effect.exit(add(ben))));

      yield* allow(ben, ["reports.support", "reports.income", "settings.change"]);
      // An address of somebody who works here stands for them.
      const id = yield* add(ada, { addresses: ["ben@staff.example", "office@example.com"] });
      World.isWith(yield* viewed(ben, id), {
        addresses: ["office@example.com"],
        colleagues: [{ id: ben, name: "Ben", isReached: true }],
      });
      yield* TestClock.adjust("1 hour");
      assert.sameMembers(yield* readersNow, ["ben@staff.example", "office@example.com"]);

      yield* allow(ben, ["reports.support", "settings.change"]);
      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(yield* readersNow, ["office@example.com"]);
      assert.deepStrictEqual(yield* inquiry(Dispatches.list).pipe(Desk.asAdmin(ben)), []);
      assert.isTrue(Exit.isFailure(yield* Effect.exit(operation(Dispatches.remove(id)).pipe(Desk.asAdmin(ben)))));
      World.isWith(yield* viewed(ada, id), {
        colleagues: [{ id: ben, name: "Ben", isReached: false }],
      });
    }),
  );

  test.effect("keeps its exports, which cannot be deleted as long as they go out", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const exportId = yield* anExport;
      const id = yield* add(ada, { reports: [], exports: [exportId] });
      const remove = operation(Exports.remove(exportId)).pipe(Desk.asAdmin(ada));
      World.isWith(yield* Effect.flip(remove), { rule: "in_use" });
      yield* operation(Dispatches.remove(id)).pipe(Desk.asAdmin(ada));
      yield* remove;
    }),
  );

  test.effect("leaves out a file that is too large for a mail, and says so", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      yield* paid;
      const long = String.repeat(1024 * 1024)("x");
      yield* Effect.forEach(Array.range(1, 11), (index) => World.addCustomer(`Customer ${index}`, { company: long }));
      yield* add(ada, { exports: [yield* anExport] });
      yield* TestClock.adjust("1 hour");
      const [letter] = yield* sent;
      assert.include(letter?.text, "No file, as it would be too large for a mail");
      assert.deepStrictEqual(
        Array.map(letter?.enclosures ?? [], ({ name }) => name),
        ["income-2025-01-15.csv"],
      );
    }),
  );
});
