/** What staff begin to write in tickets, who is there with them, and what they say when they open one themselves. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, DepartmentId, TicketId } from "#domain/Ids";
import { Email, Tag } from "#domain/Text";
import * as Drafts from "#server/Drafts";
import * as Filing from "#server/Filing";
import { inquiry, operation, withAccount } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const empty = { message: "", internal: false, note: "" };

const save = (who: AdminId, id: TicketId, draft: Partial<typeof empty>) =>
  operation(Drafts.save(id, { ...empty, ...draft })).pipe(Desk.asAdmin(who));
const draftsFor = (who: AdminId, id: TicketId) => inquiry(Drafts.view(id)).pipe(Desk.asAdmin(who));
const arrive = (who: AdminId, id: TicketId) => operation(Drafts.arrive(id)).pipe(Desk.asAdmin(who));

const isNewFor = (who: AdminId) =>
  inquiry(Support.staffList({})).pipe(
    Desk.asAdmin(who),
    Effect.map(({ entries }) => Array.map(entries, Struct.get("isNew"))),
  );

/** How many of the messages in the queue are of a kind. */
const countOf = (told: ReadonlyArray<string>, kind: string) =>
  Array.length(Array.filter(told, String.startsWith(kind)));

const input = (departmentId: DepartmentId) => ({ ...Desk.question, departmentId, message: "The site is slow." });

/** A ticket of a customer, and two who can answer it. */
const asked = Effect.gen(function* () {
  const ada = yield* Desk.addAdmin("Ada");
  const bo = yield* Desk.addAdmin("Bo");
  const { id: customerId } = yield* World.addCustomer();
  const departmentId = yield* Desk.addDepartment("Desk");
  const ticket = yield* Desk.open(customerId, departmentId);
  return { ada, bo, customerId, departmentId, ticket };
});

layer(World.layer, { buildPerTest: true })("What staff write", (test) => {
  test.effect("is kept until it is sent, for each of them", () =>
    Effect.gen(function* () {
      const { ada, bo, ticket } = yield* asked;
      yield* save(ada, ticket.id, { message: "Dear Ma" });
      yield* save(ada, ticket.id, { message: "Dear Mary," });
      yield* save(bo, ticket.id, { message: "Is it the disk?", internal: true });
      const { others, own } = yield* draftsFor(ada, ticket.id);
      World.isWith(own ?? {}, { message: "Dear Mary,", internal: false });
      assert.lengthOf(others, 1);
      World.isWith(others[0], { name: "Bo", message: "Is it the disk?", internal: true });

      yield* Desk.answer(ada, ticket.id, { message: "Dear Mary, it works." });
      assert.isNull((yield* draftsFor(ada, ticket.id)).own);
      yield* save(bo, ticket.id, { message: " " });
      assert.isNull((yield* draftsFor(bo, ticket.id)).own);
      // Whoever does not see a ticket has nothing there.
      const outsider = yield* Desk.addAdmin("Cy", [yield* Desk.addDepartment("Sales")]);
      assert.strictEqual(yield* Desk.answerOf(save(outsider, ticket.id, { message: "Hello" })), "NotFound");
      assert.strictEqual(yield* Desk.answerOf(draftsFor(outsider, ticket.id)), "NotFound");
    }),
  );

  test.effect("can be gone on with by a colleague, and never makes an answer of a note", () =>
    Effect.gen(function* () {
      const { ada, bo, ticket } = yield* asked;
      yield* save(ada, ticket.id, { message: "He owes us money.", internal: true });
      yield* save(bo, ticket.id, { message: "Dear Mary,", note: "Call her." });
      const taken = yield* operation(Drafts.take(ticket.id, ada)).pipe(Desk.asAdmin(bo));
      World.isWith(taken, { message: "Dear Mary,\n\nHe owes us money.", internal: true, note: "Call her." });
      assert.isNull((yield* draftsFor(ada, ticket.id)).own);
      assert.strictEqual(
        yield* Desk.answerOf(operation(Drafts.take(ticket.id, ada)).pipe(Desk.asAdmin(bo))),
        "NotFound",
      );
    }),
  );

  test.effect("moves along when tickets are merged", () =>
    Effect.gen(function* () {
      const { ada, bo, customerId, departmentId, ticket } = yield* asked;
      yield* TestClock.adjust("1 minute");
      const other = yield* Desk.open(customerId, departmentId);
      yield* save(ada, other.id, { message: "Of the second" });
      yield* save(bo, ticket.id, { message: "Of the first" });
      yield* TestClock.adjust("1 minute");
      yield* save(bo, other.id, { message: "Of the second" });
      const id = yield* operation(Filing.merge({ tickets: [ticket.id, other.id] })).pipe(Desk.asAdmin(ada));
      assert.strictEqual(id, ticket.id);
      assert.strictEqual((yield* draftsFor(ada, id)).own?.message, "Of the second");
      assert.strictEqual((yield* draftsFor(bo, id)).own?.message, "Of the first");
    }),
  );

  test.effect("goes to the ticket that stays, from whoever still has the other one open", () =>
    Effect.gen(function* () {
      const { ada, bo, customerId, departmentId, ticket } = yield* asked;
      const { id: later } = yield* Desk.open(customerId, departmentId);
      yield* arrive(ada, later);
      yield* operation(Filing.merge({ tickets: [ticket.id, later] })).pipe(Desk.asAdmin(bo));
      yield* save(ada, later, { message: "Dear Mary," });
      World.isWith((yield* draftsFor(ada, later)).own ?? {}, { message: "Dear Mary," });
      World.isWith((yield* draftsFor(ada, ticket.id)).own ?? {}, { message: "Dear Mary," });
      yield* arrive(ada, later);
      assert.lengthOf(yield* arrive(bo, ticket.id), 1);
      // They have gone from the one that is no more, and not from the one that stays.
      yield* operation(Drafts.leave(later)).pipe(Desk.asAdmin(ada));
      assert.lengthOf(yield* arrive(bo, ticket.id), 1);
      yield* operation(Drafts.leave(ticket.id)).pipe(Desk.asAdmin(ada));
      assert.lengthOf(yield* arrive(bo, ticket.id), 0);
    }),
  );

  test.effect("can be an answer with a note, and says which canned replies it was made with", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId, ticket } = yield* asked;
      const ready = yield* operation(
        Support.addCannedReply({ category: "", name: "Hello", message: { en: "Hello,", de: "Guten Tag," } }),
      ).pipe(Desk.asAdmin(ada));
      yield* Desk.answer(ada, ticket.id, { message: "Hello, all is well.", note: "It was the disk.", canned: [ready] });
      const { replies } = yield* Desk.staffView(ada, ticket.id);
      assert.deepStrictEqual(
        Array.map(replies, ({ internal, message }) => [internal, message]),
        [
          [false, Desk.question.message],
          [false, "Hello, all is well."],
          [true, "It was the disk."],
        ],
      );
      assert.lengthOf((yield* Desk.view(customerId, ticket.number)).replies, 2);
      yield* Desk.answer(ada, (yield* Desk.open(customerId, departmentId)).id, { canned: [ready] });
      const uses = Effect.map(inquiry(Support.cannedReplyList), Array.map(Struct.get("uses")));
      assert.deepStrictEqual(yield* uses, [2]);
      yield* TestClock.adjust("31 days");
      assert.deepStrictEqual(yield* uses, [0]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A ticket", (test) => {
  test.effect("tells who has it open and who writes there", () =>
    Effect.gen(function* () {
      const { ada, bo, ticket } = yield* asked;
      assert.deepStrictEqual(yield* arrive(ada, ticket.id), []);
      const begun = yield* DateTime.now;
      yield* TestClock.adjust("1 minute");
      assert.deepStrictEqual(yield* arrive(bo, ticket.id), [{ id: ada, name: "Ada", since: begun, writes: null }]);
      yield* arrive(ada, ticket.id);
      yield* save(ada, ticket.id, { message: "Is it" });
      const writing = yield* DateTime.now;
      yield* TestClock.adjust("90 seconds");
      yield* save(ada, ticket.id, { message: "Is it the disk?", internal: true });
      assert.deepStrictEqual(yield* arrive(bo, ticket.id), [
        { id: ada, name: "Ada", since: begun, writes: { internal: true, since: writing } },
      ]);
      const present = inquiry(Drafts.present);
      const namesFor = (who: AdminId) =>
        present.pipe(
          Desk.asAdmin(who),
          Effect.map(Array.map((each) => [each.ticketId, Array.map(each.present, Struct.get("name"))])),
        );
      assert.deepStrictEqual(yield* namesFor(bo), [[ticket.id, ["Ada"]]]);
      assert.deepStrictEqual(yield* namesFor(ada), [[ticket.id, ["Bo"]]]);
      const outsider = yield* Desk.addAdmin("Cy", [yield* Desk.addDepartment("Sales")]);
      assert.deepStrictEqual(yield* present.pipe(Desk.asAdmin(outsider)), []);

      // Whoever closes the page is gone at once, and others after a while.
      yield* operation(Drafts.leave(ticket.id)).pipe(Desk.asAdmin(bo));
      assert.deepStrictEqual(yield* present.pipe(Desk.asAdmin(ada)), []);
      yield* TestClock.adjust("121 seconds");
      assert.deepStrictEqual(yield* present.pipe(Desk.asAdmin(bo)), []);
    }),
  );

  test.effect("is new to each of the staff until they have had it open", () =>
    Effect.gen(function* () {
      const { ada, bo, customerId, ticket } = yield* asked;
      assert.deepStrictEqual(yield* isNewFor(ada), [true]);
      yield* arrive(ada, ticket.id);
      assert.deepStrictEqual(yield* isNewFor(ada), [false]);
      assert.deepStrictEqual(yield* isNewFor(bo), [true]);
      yield* TestClock.adjust("1 minute");
      yield* Desk.reply(customerId, ticket.number);
      assert.deepStrictEqual(yield* isNewFor(ada), [true]);
      yield* Desk.answer(ada, ticket.id);
      assert.deepStrictEqual(yield* isNewFor(ada), [false]);
      yield* Desk.answer(ada, ticket.id, { status: "closed" });
      assert.deepStrictEqual(yield* isNewFor(bo), [false]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Staff who open a ticket for a customer", (test) => {
  test.effect("say who takes care of it, who gets copies, and what only they know", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* asked;
      const bo = yield* Desk.addAdmin("Bea", [], { notices: { tickets: "now" } });
      const copy = Email.make("it@example.com");
      const said = {
        ...input(departmentId),
        assigneeId: bo,
        copies: [copy],
        tags: [Tag.make("speed")],
        note: "He was angry.",
      };
      const before = (yield* Desk.told).length;
      const { id, number } = yield* operation(withAccount(customerId)(Support.openFor(said, []))).pipe(
        Desk.asAdmin(ada),
      );
      const view = yield* Desk.staffView(ada, id);
      World.isWith(view, { source: "staff", copies: [copy], tags: ["speed"], assignee: { id: bo, name: "Bea" } });
      assert.deepStrictEqual(Array.map(view.replies, Struct.get("internal")), [false, true]);
      const told = Array.drop(yield* Desk.told, before);
      assert.strictEqual(countOf(told, "StaffAssignment"), 1);
      // One to the customer, and one to whom they get copies for.
      assert.strictEqual(countOf(told, "TicketReplied"), 2);
      assert.lengthOf((yield* Desk.view(customerId, number)).replies, 1);
    }),
  );

  test.effect("can keep a call for themselves, which waits for them and tells the customer nothing", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* asked;
      const said = { ...input(departmentId), source: "phone", internal: true } as const;
      const before = (yield* Desk.told).length;
      const { id } = yield* operation(withAccount(customerId)(Support.openFor(said, []))).pipe(Desk.asAdmin(ada));
      const { source, status } = yield* Desk.staffView(ada, id);
      assert.deepStrictEqual([source, status.id], ["phone", "open"]);
      assert.strictEqual(countOf(Array.drop(yield* Desk.told, before), "TicketReplied"), 0);
    }),
  );

  test.effect("give it to nobody who would not see it", () =>
    Effect.gen(function* () {
      const { ada, customerId, departmentId } = yield* asked;
      const roleId = yield* operation(Staff.addRole({ name: "Clerks", permissions: ["billing"], leavesOut: [] }));
      const clerk = yield* Desk.addAdmin("Clara", [], { roleId });
      const said = { ...input(departmentId), assigneeId: clerk };
      assert.strictEqual(
        yield* Desk.answerOf(operation(withAccount(customerId)(Support.openFor(said, []))).pipe(Desk.asAdmin(ada))),
        "not_for_assignee",
      );
    }),
  );
});
