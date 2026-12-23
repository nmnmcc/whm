import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Redacted, Struct } from "effect";
import { SqlClient } from "effect/sql";

import type { AdminId, CustomerId, RoleId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import * as CustomerNotes from "#server/CustomerNotes";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as FirstPage from "#server/FirstPage";
import { inquiry, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

/** How many steps there are, the outer ones, and those in which something happened. */
const trend = (step: "day" | "month" | "year") =>
  Effect.map(inquiry(FirstPage.trend(step)), ({ points }) => ({
    length: points.length,
    first: Array.map(Array.take(points, 1), Struct.get("from")),
    last: Array.map(Array.takeRight(points, 1), Struct.get("from")),
    found: Array.flatMap(points, ({ from, income, orders }) =>
      orders === 0 && income.amount === 0 ? [] : [[from, orders, income.amount]],
    ),
  }));

const addRole = (name: string, permissions: ReadonlyArray<Permission>) =>
  operation(Staff.addRole({ name, permissions, overview: [] }));
const addClerk = (name: string, roleId: RoleId) => Desk.addAdmin(name, [], { roleId });

/** The parts that somebody sees, in their order. One that is not open says how it looks. */
const partsOf = (id: AdminId) =>
  Effect.map(inquiry(FirstPage.arrangement), ({ parts }) =>
    Array.map(parts, ({ look, part }) => (look === "open" ? part : `${part} ${look}`)),
  ).pipe(Desk.asAdmin(id));

/** Where somebody was named and has not dealt with it: what about, by whom, and how it begins. */
const mentionsOf = (id: AdminId) => inquiry(FirstPage.mentions).pipe(Desk.asAdmin(id));
const placesOf = (id: AdminId) =>
  Effect.map(
    mentionsOf(id),
    Array.map(({ place }) => place._tag),
  );

const noted = (admin: AdminId, customerId: CustomerId, text: string) =>
  World.onAccount(customerId, CustomerNotes.add({ text, sticky: false })).pipe(Desk.asAdmin(admin));

const sign = (person: Person) => operation(Sessions.begin(person));

layer(World.layer, { buildPerTest: true })("The first page of the staff", (test) => {
  test.effect("is arranged by each of them, and has only what they may see", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const ben = yield* addClerk("Ben", yield* addRole("Helpers", ["support"]));
      assert.deepStrictEqual(yield* partsOf(ben), ["waiting", "you", "board", "running", "staffOnline"]);

      yield* operation(
        FirstPage.arrange([
          { part: "servers", look: "open" },
          { part: "waiting", look: "folded" },
          { part: "income", look: "hidden" },
        ]),
      ).pipe(Desk.asAdmin(ada));
      // What they did not name follows, so that nobody misses what is new.
      assert.deepStrictEqual(yield* partsOf(ada), [
        "servers",
        "waiting folded",
        "income hidden",
        "you",
        "trend",
        "board",
        "automation",
        "health",
        "activity",
        "running",
        "balances",
        "customersOnline",
        "staffOnline",
      ]);
      assert.deepStrictEqual(yield* partsOf(ben), ["waiting", "you", "board", "running", "staffOnline"]);
    }),
  );

  test.effect("is as the role has it, until somebody arranges their own", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Ada");
      const support = yield* addRole("Support", ["support"]);
      const ben = yield* addClerk("Ben", support);
      yield* operation(
        Staff.editRole(support, {
          name: "Support",
          permissions: ["support"],
          overview: [
            { part: "you", look: "open" },
            { part: "running", look: "hidden" },
          ],
        }),
      );
      const asRole = ["you", "running hidden", "waiting", "board", "staffOnline"];
      assert.deepStrictEqual(yield* partsOf(ben), asRole);
      // Whoever comes later finds the same, and other roles do not.
      assert.deepStrictEqual(yield* partsOf(yield* addClerk("Cleo", support)), asRole);
      const other = yield* addClerk("Dora", yield* addRole("Helpers", ["support"]));
      assert.strictEqual((yield* partsOf(other))[0], "waiting");

      const isOwn = Effect.map(inquiry(FirstPage.arrangement), Struct.get("isOwn")).pipe(Desk.asAdmin(ben));
      assert.isFalse(yield* isOwn);
      yield* operation(FirstPage.arrange([{ part: "board", look: "folded" }])).pipe(Desk.asAdmin(ben));
      // What they did not name follows as the role has it.
      assert.deepStrictEqual(yield* partsOf(ben), ["board folded", "you", "running hidden", "waiting", "staffOnline"]);
      assert.isTrue(yield* isOwn);
      yield* operation(FirstPage.arrange([])).pipe(Desk.asAdmin(ben));
      assert.deepStrictEqual(yield* partsOf(ben), asRole);
      assert.isFalse(yield* isOwn);
    }),
  );

  test.effect("shows income to those who may see the report about it, and not to those who see another", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Ada");
      const taxes = yield* partsOf(yield* addClerk("Ben", yield* addRole("Taxes", ["reports.taxes"])));
      assert.notIncludeMembers(taxes, ["income"]);
      assert.notIncludeMembers(taxes, ["trend"]);
      const income = yield* partsOf(yield* addClerk("Cleo", yield* addRole("Income", ["reports.income"])));
      assert.includeMembers(income, ["income", "trend"]);
    }),
  );

  test.effect("says where somebody was named, until they have dealt with it", () =>
    Effect.gen(function* () {
      yield* World.setRules({ projects: true });
      const ada = yield* Desk.addAdmin("Ada");
      const grace = yield* Desk.addAdmin("Grace");
      const customer = yield* World.addCustomer("Kim Lee");
      const department = yield* Desk.addDepartment("Technical");
      const ticket = yield* Desk.open(customer.id, department);
      yield* Desk.answer(ada, ticket.id, { message: "@Grace, is this the **mail server**?", internal: true });
      yield* noted(ada, customer.id, "@Grace knows her well.");
      const member = { id: ada, permissions: ["all"] } as const;
      const project = yield* operation(
        Projects.create(
          {
            title: "Relaunch",
            customerId: null,
            assigneeId: null,
            status: "open",
            dueOn: null,
            ticketId: null,
            taskListId: null,
          },
          member,
        ),
      ).pipe(Desk.asAdmin(ada));
      yield* operation(Projects.post(project, { message: "Ready, @Grace?", toCustomer: false }, member)).pipe(
        Desk.asAdmin(ada),
      );

      // The latest comes first, and nobody is named by themselves.
      assert.deepStrictEqual(yield* placesOf(grace), ["Project", "Customer", "Ticket"]);
      assert.isEmpty(yield* placesOf(ada));
      const [inProject, inNote, inTicket] = yield* mentionsOf(grace);
      assert(inProject !== undefined && inNote !== undefined && inTicket !== undefined);
      World.isWith(inTicket, { author: "Ada", text: "@Grace, is this the mail server?" });
      assert(inTicket.place._tag === "Ticket");
      World.isWith(inTicket.place, { id: ticket.id, subject: "No mail" });

      // It is theirs alone to say that they have dealt with it, and to take that back.
      const handle = (admin: AdminId, done: boolean) =>
        Desk.answerOf(operation(FirstPage.handle(inTicket.id, done)).pipe(Desk.asAdmin(admin)));
      assert.strictEqual(yield* handle(ada, true), "NotFound");
      assert.strictEqual(yield* handle(grace, true), "done");
      assert.deepStrictEqual(yield* placesOf(grace), ["Project", "Customer"]);
      assert.strictEqual(yield* handle(grace, false), "done");
      assert.deepStrictEqual(yield* placesOf(grace), ["Project", "Customer", "Ticket"]);

      yield* World.setRules({ projects: false });
      assert.deepStrictEqual(yield* placesOf(grace), ["Customer", "Ticket"]);
    }),
  );

  test.effect("says nothing of where somebody was named and may not look any more", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const [technical, billing] = [yield* Desk.addDepartment("Technical"), yield* Desk.addDepartment("Billing")];
      const role = yield* addRole("Support", ["support", "customers"]);
      const grace = yield* Desk.addAdmin("Grace", [technical], { roleId: role });
      const { id } = yield* World.addCustomer("Kim Lee");
      const ticket = yield* Desk.open(id, technical);
      yield* Desk.answer(ada, ticket.id, { message: "@Grace?", internal: true });
      yield* noted(ada, id, "Ask @Grace.");
      assert.deepStrictEqual(yield* placesOf(grace), ["Customer", "Ticket"]);

      yield* operation(Staff.editRole(role, { name: "Support", permissions: ["support"], overview: [] }));
      assert.deepStrictEqual(yield* placesOf(grace), ["Ticket"]);
      yield* operation(Writer.use((writer) => writer.update(tables.tickets).set({ departmentId: billing })));
      assert.isEmpty(yield* placesOf(grace));
      yield* operation(Staff.editRole(role, { name: "Support", permissions: ["billing"], overview: [] }));
      assert.isEmpty(yield* placesOf(grace));
    }),
  );

  test.effect("forgets who was named once a note does not name them any more", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada");
      const [grace, alan] = [yield* Desk.addAdmin("Grace"), yield* Desk.addAdmin("Alan")];
      const { id } = yield* World.addCustomer();
      const noteId = yield* noted(ada, id, "@Grace, please call.");
      const rewrite = (text: string) =>
        World.onAccount(id, CustomerNotes.edit(noteId, { text, sticky: false })).pipe(Desk.asAdmin(ada));
      yield* rewrite("@Alan, please call.");
      assert.isEmpty(yield* placesOf(grace));
      assert.deepStrictEqual(yield* placesOf(alan), ["Customer"]);
      yield* rewrite("Was called.");
      assert.isEmpty(yield* placesOf(alan));
      yield* rewrite("@Alan, please call again.");
      yield* World.onAccount(id, CustomerNotes.remove(noteId)).pipe(Desk.asAdmin(ada));
      assert.isEmpty(yield* placesOf(alan));
    }),
  );

  test.effect("draws orders and income, in the time of the operator and in one currency", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* World.setRules({ timeZone: "Asia/Tokyo" });
      yield* World.setDay("2026-03-02");
      const { id } = yield* World.addCustomer("Grace Hopper");
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(plan)] });
      yield* World.pay(invoice, "ch_1");
      // In Tokyo it is the first of March already.
      yield* sql`update orders set created_at = '2026-02-28T15:30:00Z'`;
      yield* sql`alter table transactions disable trigger user`;
      yield* sql`update transactions set created_at = '2026-01-31T14:59:59Z'`;

      assert.deepStrictEqual(yield* trend("day"), {
        length: 30,
        first: ["2026-02-01"],
        last: ["2026-03-02"],
        found: [["2026-03-01", 1, 0]],
      });
      assert.deepStrictEqual(yield* trend("month"), {
        length: 12,
        first: ["2025-04-01"],
        last: ["2026-03-01"],
        found: [
          ["2026-01-01", 0, 1000],
          ["2026-03-01", 1, 0],
        ],
      });
      assert.deepStrictEqual(yield* trend("year"), {
        length: 5,
        first: ["2022-01-01"],
        last: ["2026-01-01"],
        found: [["2026-01-01", 1, 1000]],
      });
    }),
  );

  test.effect("knows who is here, and who has gone", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const grace = yield* World.addCustomer("Grace Hopper");
      const alan = yield* World.addCustomer("Alan Turing");
      const adaId = yield* Desk.addAdmin("Ada");
      yield* sign(yield* World.ownerOf(grace.id));
      const token = yield* sign(yield* World.ownerOf(alan.id));
      yield* sign({ _tag: "Admin", id: adaId });
      // A colleague who acts for a customer is not that customer.
      yield* World.onAccount(grace.id, Sessions.act({ id: adaId }));

      const names = Effect.map(inquiry(FirstPage.onlineCustomers), ({ count, latest }) => [
        count,
        ...Array.map(latest, ({ customer }) => customer.name),
      ]);
      const colleagues = Effect.map(inquiry(FirstPage.onlineStaff), Array.map(Struct.get("name")));
      assert.strictEqual((yield* names)[0], 2);
      assert.deepStrictEqual(yield* colleagues, ["Ada"]);

      const now = yield* DateTime.now;
      const before = DateTime.formatIso(DateTime.subtractDuration(now, Duration.minutes(20)));
      yield* sql`update sessions set seen_at = ${before}`;
      assert.deepStrictEqual(yield* names, [0]);
      assert.deepStrictEqual(yield* colleagues, []);

      // Using the session again tells that its customer is back.
      yield* Sessions.customerOf(Redacted.make(Redacted.value(token)), "");
      assert.deepStrictEqual(yield* names, [1, "Alan Turing"]);
    }),
  );
});
