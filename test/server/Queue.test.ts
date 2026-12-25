import { assert, layer } from "@effect/vitest";
import { Array, Effect, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import { type AdminId, TicketId } from "#domain/Ids";
import type { TicketEdit, TicketFilter } from "#domain/Support";
import { Email, Tag } from "#domain/Text";
import { withFiles } from "#server/Attachments";
import * as Filing from "#server/Filing";
import * as Incoming from "#server/Incoming";
import { inquiry, known, operation } from "#server/Operation";
import * as Support from "#server/Support";

import {
  addAdmin,
  addDepartment,
  answer,
  answerOf,
  asAdmin,
  open,
  openAsGuest,
  question,
  reply,
  staffView,
  telling,
  upload,
} from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const list = (admin: AdminId, filter: TicketFilter) =>
  Effect.map(inquiry(Support.staffList(filter)).pipe(asAdmin(admin)), ({ entries }) =>
    Array.map(entries, Struct.get("id")),
  );

const file = (admin: AdminId, id: TicketId, values: TicketEdit) =>
  operation(Filing.edit(id, values)).pipe(asAdmin(admin));

const note = (admin: AdminId, id: TicketId, message: string) => answer(admin, id, { internal: true, message });
const watch = (admin: AdminId, id: TicketId, watches = true) =>
  operation(Support.watch(id, watches)).pipe(asAdmin(admin));

const wait = TestClock.adjust("1 minute");

/** An office with one department and one person, and three tickets that wait there, the oldest first. */
const office = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const desk = yield* addDepartment("Desk");
  const admin = yield* addAdmin("Grace");
  const another = open(id, desk).pipe(Effect.tap(wait));
  return { id, desk, admin, first: yield* another, second: yield* another, third: yield* another };
});

layer(Post.layer, { buildPerTest: true })("The queue", (test) => {
  test.effect("begins with what is pinned, then one's own, and then whoever has waited longest", () =>
    Effect.gen(function* () {
      const { admin, desk, first, id, second, third } = yield* office;
      const fourth = yield* open(id, desk);
      yield* file(admin, third.id, { assigneeId: admin });
      yield* file(admin, fourth.id, { pinned: true });
      const order = [fourth.id, third.id, first.id, second.id];
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), order);
      // A colleague has others of their own.
      const alan = yield* addAdmin("Alan");
      assert.deepStrictEqual(yield* list(alan, { status: "waiting" }), [fourth.id, first.id, second.id, third.id]);
      assert.strictEqual(yield* inquiry(Support.nextWaiting).pipe(asAdmin(alan)), fourth.id);
    }),
  );

  test.effect("keeps the place of a customer who writes again, until somebody has answered", () =>
    Effect.gen(function* () {
      const { admin, first, id, second, third } = yield* office;
      const colleague = yield* addAdmin("Alan");
      yield* reply(id, first.number);
      yield* wait;
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [first.id, second.id, third.id]);
      // A note is no answer.
      yield* note(admin, first.id, "I look into it.");
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [first.id, second.id, third.id]);
      yield* answer(colleague, first.id);
      yield* wait;
      yield* reply(id, first.number);
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [second.id, third.id, first.id]);
      // Whoever answered takes care of it, so that it is the first of their own.
      assert.deepStrictEqual(yield* list(colleague, { status: "waiting" }), [first.id, second.id, third.id]);
    }),
  );

  test.effect("goes by the last message if the operator wants that", () =>
    Effect.gen(function* () {
      const { admin, first, id, second, third } = yield* office;
      yield* World.setRules({ keepPlaceInQueue: false });
      yield* reply(id, first.number);
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [second.id, third.id, first.id]);
    }),
  );

  test.effect("follows from the messages that are left", () =>
    Effect.gen(function* () {
      const { admin, first, id, second, third } = yield* office;
      yield* answer(yield* addAdmin("Alan"), first.id, { status: "open" });
      yield* wait;
      yield* reply(id, first.number);
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [second.id, third.id, first.id]);
      const { replies } = yield* staffView(admin, first.id);
      const answered = Array.filter(replies, ({ author }) => author === "staff");
      yield* Effect.forEach(answered, (said) => operation(Filing.removeReply(first.id, said.id)).pipe(asAdmin(admin)));
      assert.deepStrictEqual(yield* list(admin, { status: "waiting" }), [first.id, second.id, third.id]);
    }),
  );

  test.effect("comes in parts that leave nothing out and repeat nothing", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const more = yield* Effect.forEach(Array.range(1, 60), () => open(id, desk));
      yield* Effect.forEach(Array.take(more, 2), (ticket) => file(admin, ticket.id, { pinned: true }));
      yield* Effect.forEach(Array.takeRight(more, 2), (ticket) => file(admin, ticket.id, { assigneeId: admin }));
      const partsOf = (status: "pending" | "waiting") =>
        Effect.gen(function* () {
          const start = yield* list(admin, { status });
          const rest = yield* list(admin, { status, before: yield* Effect.fromOption(Array.last(start)) });
          assert.lengthOf(start, 50);
          assert.lengthOf(rest, 13);
          assert.lengthOf(Array.dedupe([...start, ...rest]), 63);
        });
      yield* partsOf("waiting");
      yield* partsOf("pending");
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("Who watches a ticket", (test) => {
  test.effect("gets a mail about everything that others do there", () =>
    Effect.gen(function* () {
      const { admin, first, id } = yield* office;
      const alan = yield* addAdmin("Alan");
      const news = ["StaffTicketNews to Person"];
      yield* watch(admin, first.id);
      yield* watch(admin, first.id);
      assert.deepStrictEqual(Array.map((yield* staffView(alan, first.id)).watchers, Struct.get("name")), ["Grace"]);
      assert.deepStrictEqual(yield* telling(note(alan, first.id, "Who knows this?")), news);
      assert.deepStrictEqual(yield* telling(file(alan, first.id, { priority: "high" })), news);
      assert.deepStrictEqual(yield* telling(answer(alan, first.id)), [
        "TicketReplied to Customer",
        "StaffTicketNews to Person",
      ]);
      assert.deepStrictEqual(yield* telling(reply(id, first.number)), ["StaffTicket to Staff"]);
      // Nobody has to be told what they did themselves.
      assert.deepStrictEqual(yield* telling(note(admin, first.id, "I do.")), []);
      yield* watch(admin, first.id, false);
      assert.deepStrictEqual(yield* telling(note(alan, first.id, "Good.")), []);
    }),
  );

  test.effect("reads there what happened, who did it and what was written", () =>
    Effect.gen(function* () {
      const { admin, first } = yield* office;
      const alan = yield* addAdmin("Alan");
      yield* watch(admin, first.id);
      yield* World.work;
      yield* Post.clear;
      yield* note(alan, first.id, "It is the **router**.");
      yield* World.work;
      const { html, text, to } = yield* Post.onlyLetter;
      assert.strictEqual(to.address, "grace@staff.example");
      assert.include(text, "Alan");
      assert.include(text, "It is the **router**.");
      assert.include(html, "<strong>router</strong>");
    }),
  );

  test.effect("hears no more of it once they do not see it", () =>
    Effect.gen(function* () {
      const { admin, desk, first } = yield* office;
      const sales = yield* addDepartment("Sales");
      const alan = yield* addAdmin("Alan", [desk]);
      yield* watch(alan, first.id);
      assert.strictEqual(yield* answerOf(watch(yield* addAdmin("Ida", [sales]), first.id)), "NotFound");
      yield* file(admin, first.id, { departmentId: sales });
      assert.deepStrictEqual(yield* telling(note(admin, first.id, "It is about the price.")), []);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("A note", (test) => {
  test.effect("tells those whom it names, if they see the ticket", () =>
    Effect.gen(function* () {
      const { admin, desk, first } = yield* office;
      yield* addAdmin("Alan", [desk]);
      yield* addAdmin("Ida", [yield* addDepartment("Sales")]);
      yield* addAdmin("Joan", [], { disabled: true });
      const mention = ["StaffMention to Person"];
      assert.deepStrictEqual(yield* telling(note(admin, first.id, "@alan, can you help? @Ida @Joan @Grace")), mention);
      assert.deepStrictEqual(yield* telling(note(admin, first.id, "Write to info@alan.example.")), []);
      // Customers read what an answer says, so nobody is called there.
      assert.deepStrictEqual(yield* telling(answer(admin, first.id, { message: "Ask @Alan." })), [
        "TicketReplied to Customer",
      ]);
    }),
  );

  test.effect("tells nobody twice", () =>
    Effect.gen(function* () {
      const { admin, first } = yield* office;
      const alan = yield* addAdmin("Alan");
      yield* watch(alan, first.id);
      assert.deepStrictEqual(yield* telling(note(admin, first.id, "@Alan and again @Alan")), [
        "StaffMention to Person",
      ]);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("Some tickets", (test) => {
  test.effect("are closed and pinned at once, whoever has deleted one of them", () =>
    Effect.gen(function* () {
      const { admin, first, second, third } = yield* office;
      const ids = [first.id, second.id, third.id];
      yield* operation(Filing.remove(second.id)).pipe(asAdmin(admin));
      yield* Filing.handle({ does: "pin", tickets: ids }).pipe(asAdmin(admin));
      yield* Filing.handle({ does: "close", tickets: ids }).pipe(asAdmin(admin));
      const closed = yield* inquiry(Support.staffList({ status: "closed" })).pipe(asAdmin(admin));
      assert.deepStrictEqual(
        Array.map(closed.entries, ({ id, pinned }) => ({ id, pinned })),
        [
          { id: third.id, pinned: true },
          { id: first.id, pinned: true },
        ],
      );
    }),
  );

  test.effect("become one, and one alone stays as it is", () =>
    Effect.gen(function* () {
      const { admin, first, second, third } = yield* office;
      yield* Filing.handle({ does: "merge", tickets: [third.id] }).pipe(asAdmin(admin));
      yield* Filing.handle({ does: "merge", tickets: [third.id, first.id, second.id] }).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* list(admin, {}), [first.id]);
    }),
  );

  test.effect("are only those that the administrator sees", () =>
    Effect.gen(function* () {
      const { admin, first } = yield* office;
      const ida = yield* addAdmin("Ida", [yield* addDepartment("Sales")]);
      const some = { tickets: [first.id, TicketId.make("0190a2b4-0000-7000-8000-000000000000")] };
      yield* Filing.handle({ does: "close", ...some }).pipe(asAdmin(ida));
      yield* Filing.removeSome({ ...some, block: true }).pipe(asAdmin(ida));
      assert.strictEqual((yield* staffView(admin, first.id)).status.id, "open");
      assert.deepStrictEqual(yield* inquiry(Incoming.filters), []);
      yield* Filing.removeSome({ ...some, block: false }).pipe(asAdmin(admin));
      assert.strictEqual(yield* answerOf(staffView(admin, first.id)), "NotFound");
    }),
  );

  test.effect("tell what goes with them before they are deleted, of those that one sees", () =>
    Effect.gen(function* () {
      const { admin, desk, id, first } = yield* office;
      const ida = yield* addAdmin("Ida", [yield* addDepartment("Sales")]);
      const withFile = yield* withFiles(
        [upload("letter.txt", "Dear all")],
        (files) => World.onAccount(id, Support.open({ ...question, departmentId: desk }, files)),
        "attachments",
      );
      yield* answer(admin, first.id);
      const { replies } = yield* staffView(admin, first.id);
      const { id: replyId } = yield* known(Effect.succeed(replies[1]));
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "TicketReplied", replyId });
      const foreseen = inquiry(Filing.foreseeRemoval({ tickets: [first.id, withFile.id] }));
      assert.deepStrictEqual(yield* foreseen.pipe(asAdmin(admin)), [
        { _tag: "Tickets", count: 2 },
        { _tag: "Messages", count: 3 },
        { _tag: "Files", count: 1 },
        { _tag: "Copies", count: 1 },
      ]);
      assert.deepStrictEqual(yield* foreseen.pipe(asAdmin(ida)), []);
    }),
  );

  test.effect("are deleted with their senders blocked, once for each address", () =>
    Effect.gen(function* () {
      const { admin, first, second, third } = yield* office;
      const spam = Email.make("Offers@Spam.example");
      const sent = yield* openAsGuest(yield* addDepartment("Sales"), { email: spam });
      const again = yield* openAsGuest(yield* addDepartment("Billing"), { email: spam });
      const tickets = [sent.id, again.id, second.id];
      yield* Filing.removeSome({ tickets, block: true }).pipe(asAdmin(admin));
      assert.deepStrictEqual(
        Array.map(yield* inquiry(Incoming.filters), ({ kind, value }) => [kind, value]),
        [
          ["sender", "customer0@example.com"],
          ["sender", "offers@spam.example"],
        ],
      );
      assert.sameMembers(yield* list(admin, {}), [first.id, third.id]);
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("Tags", (test) => {
  const [spam, urgent] = [Tag.make("spam"), Tag.make("urgent")];

  test.effect("are the same word however they are written", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* Schema.decodeEffect(Tag)(" Urgent "), urgent);
      assert.isTrue(Schema.is(Tag)(Tag.make("障害")));
      assert.isFalse(Schema.is(Tag)("two words"));
    }),
  );

  test.effect("narrow the list down, and stay when tickets become one", () =>
    Effect.gen(function* () {
      const { admin, desk, first, second, third } = yield* office;
      yield* file(admin, first.id, { tags: [urgent] });
      yield* file(admin, second.id, { tags: [urgent, spam] });
      yield* answer(admin, second.id, { status: "closed" });
      assert.deepStrictEqual(yield* list(admin, { tag: spam }), [second.id]);
      assert.deepStrictEqual(yield* inquiry(Support.tagList).pipe(asAdmin(admin)), [urgent, spam]);
      const ida = yield* addAdmin("Ida", [yield* addDepartment("Sales")]);
      assert.deepStrictEqual(yield* inquiry(Support.tagList).pipe(asAdmin(ida)), []);
      const guest = yield* openAsGuest(desk, { email: Email.make("g@example.org") });
      yield* operation(Filing.merge({ tickets: [third.id, second.id, guest.id] })).pipe(asAdmin(admin));
      assert.deepStrictEqual((yield* staffView(admin, second.id)).tags, [urgent, spam]);
    }),
  );
});
