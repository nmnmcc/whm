import { assert, layer } from "@effect/vitest";
import { Array, Effect } from "effect";

import type { AdminId, CustomerId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import * as CustomerNotes from "#server/CustomerNotes";
import { Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Notices from "#server/Notices";
import { inquiry, operation } from "#server/Operation";
import * as Projects from "#server/Projects";
import * as Staff from "#server/Staff";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const addRole = (name: string, permissions: ReadonlyArray<Permission>) =>
  operation(Staff.addRole({ name, permissions, leavesOut: [] }));

/** Where somebody was named and has not dealt with it: what about, by whom, and how it begins. */
const mentionsOf = (id: AdminId) => inquiry(Notices.all).pipe(Desk.asAdmin(id));
const placesOf = (id: AdminId) =>
  Effect.map(
    mentionsOf(id),
    Array.map(({ place }) => place._tag),
  );

const noted = (admin: AdminId, customerId: CustomerId, text: string) =>
  World.onAccount(customerId, CustomerNotes.add({ text, sticky: false })).pipe(Desk.asAdmin(admin));

layer(World.layer, { buildPerTest: true })("What the staff are told when a colleague names them", (test) => {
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
        Desk.answerOf(operation(Notices.handle(inTicket.id, done)).pipe(Desk.asAdmin(admin)));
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

      yield* operation(Staff.editRole(role, { name: "Support", permissions: ["support"], leavesOut: [] }));
      assert.deepStrictEqual(yield* placesOf(grace), ["Ticket"]);
      yield* operation(Writer.use((writer) => writer.update(tables.tickets).set({ departmentId: billing })));
      assert.isEmpty(yield* placesOf(grace));
      yield* operation(Staff.editRole(role, { name: "Support", permissions: ["billing"], leavesOut: [] }));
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
});
