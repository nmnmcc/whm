import { assert, layer } from "@effect/vitest";
import { Array, Effect, Redacted, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { ActivityId, AdminId, TicketId } from "#domain/Ids";
import type { StaffTicketView, TicketEdit, TicketSplit, TicketView } from "#domain/Support";
import { Email } from "#domain/Text";
import type { ActorKind } from "#server/Actor";
import { withFiles } from "#server/Attachments";
import { Database } from "#server/database/Database";
import * as Filing from "#server/Filing";
import { inquiry, known, operation } from "#server/Operation";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";

import {
  addAdmin,
  addContact,
  addDepartment,
  answer,
  answerOf,
  as,
  asAdmin,
  ip,
  look,
  open,
  openAsGuest,
  question,
  reply,
  staffView,
  stored,
  telling,
  upload,
  view,
} from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const changesOf = ({ events }: StaffTicketView) =>
  Array.map(events, ({ activity }) => (activity._tag === "TicketEdited" ? activity.changes : []));

const said = ({ replies }: TicketView) =>
  Array.map(replies, ({ author, message, name }) => `${author} ${name ?? ""}: ${message}`);

const merge = (admin: AdminId, ...tickets: ReadonlyArray<TicketId>) =>
  operation(Filing.merge({ tickets })).pipe(asAdmin(admin));

/** An office with one department and one person. */
const office = Effect.gen(function* () {
  const { id, email } = yield* World.addCustomer();
  return { id, email, desk: yield* addDepartment("Desk"), admin: yield* addAdmin("Grace") };
});

layer(Post.layer, { buildPerTest: true })("Filing", (test) => {
  test.effect("changes what is said, and tells the log what is different then", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      const ticket = yield* open(id, desk);
      const file = (values: TicketEdit) => operation(Filing.edit(ticket.id, values)).pipe(asAdmin(admin));
      yield* file({});
      yield* file({ priority: "medium" });
      assert.lengthOf((yield* staffView(admin, ticket.id)).events, 1);
      yield* file({ departmentId: sales, pinned: true, subject: "My password is in here" });
      yield* file({ subject: "Lost" });
      const filed = yield* staffView(admin, ticket.id);
      World.isWith(filed, { departmentId: sales, pinned: true, priority: "medium", subject: "Lost" });
      assert.deepStrictEqual(changesOf(filed), [
        [{ field: "subject", from: null, to: "Lost" }],
        [
          { field: "subject", from: null, to: "My password is in here" },
          { field: "department", from: "Desk", to: "Sales" },
          { field: "pinned", from: null, to: "Yes" },
        ],
        [],
      ]);
    }),
  );

  test.effect("keeps staff from acting on what they have not seen, and knows that they saw what they did", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const other = yield* addAdmin("Edsger");
      const ticket = yield* open(id, desk);
      const latest = Effect.map(staffView(admin, ticket.id), ({ events }) => events[0]?.id ?? null);
      const file = (who: ActorKind, values: TicketEdit, seen: ActivityId | null) =>
        answerOf(operation(Filing.edit(ticket.id, { ...values, seen })).pipe(as(who)));
      const person = { _tag: "Admin", id: admin, ip, program: null } as const;
      const { key } = yield* operation(
        Staff.addKey(admin, { description: "Robot", permissions: ["all"], networks: [], days: null }),
      ).pipe(as(person));
      const { program: robot } = yield* Staff.ofKey(key, ip);
      const program = { ...person, program: robot } as const;

      const opened = yield* latest;
      yield* reply(id, ticket.number);
      assert.strictEqual(yield* answerOf(answer(admin, ticket.id, { seen: opened })), "ticket_changed");
      assert.strictEqual(yield* file(person, { priority: "low" }, opened), "ticket_changed");

      const replied = yield* latest;
      assert.strictEqual(yield* file(person, { priority: "low" }, replied), "done");
      assert.strictEqual(yield* file(person, { pinned: true }, replied), "done");
      assert.strictEqual(yield* answerOf(answer(admin, ticket.id, { seen: replied })), "done");
      // Nobody has seen what a program did for them, and it has not seen what they did.
      assert.strictEqual(yield* file(program, { priority: "high" }, replied), "ticket_changed");
      const answered = yield* latest;
      assert.strictEqual(yield* file(program, { priority: "high" }, answered), "done");
      assert.strictEqual(yield* file(program, { priority: "low" }, answered), "done");
      assert.strictEqual(yield* file(person, { pinned: false }, answered), "ticket_changed");
      const { events } = yield* staffView(admin, ticket.id);
      assert.deepStrictEqual(Array.map(events, Struct.get("isOwn")), [
        false,
        false,
        true,
        true,
        true,
        true,
        false,
        false,
      ]);

      // Of two who answer at once one is told.
      const seen = yield* latest;
      const both = yield* Effect.all(
        Array.map([admin, other], (who) => answerOf(answer(who, ticket.id, { seen }))),
        { concurrency: 2 },
      );
      assert.sameMembers(both, ["done", "ticket_changed"]);
    }),
  );

  test.effect("gives a ticket that nobody takes care of to whoever answers it first, and says so in the log", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const other = yield* addAdmin("Edsger");
      const ticket = yield* open(id, desk);
      yield* operation(Support.watch(ticket.id, true)).pipe(asAdmin(other));
      yield* answer(admin, ticket.id, { internal: true });
      assert.isNull((yield* staffView(admin, ticket.id)).assignee);
      // Whoever watches hears of the answer, and not once more of who gave it.
      assert.deepStrictEqual(yield* telling(answer(admin, ticket.id)), [
        "TicketReplied to Customer",
        "StaffTicketNews to Person",
      ]);
      yield* answer(other, ticket.id);
      const answered = yield* staffView(admin, ticket.id);
      World.isWith(answered, { assignee: { id: admin, name: "Grace" } });
      assert.deepStrictEqual(Array.flatten(changesOf(answered)), [{ field: "assignee", from: null, to: "Grace" }]);
    }),
  );

  test.effect("takes back what a message said, also where a mail repeated it", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* open(id, desk);
      yield* answer(admin, ticket.id, { message: "Your password is sesame." });
      const [asked, answered] = (yield* staffView(admin, ticket.id)).replies;
      const replyId = (yield* known(Effect.succeed(answered))).id;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "TicketReplied", replyId });
      const bodies = Database.use(({ read }) =>
        Effect.map(read.query.emailLogs.findMany({ where: { replyId } }), Array.map(Struct.get("body"))),
      );
      yield* operation(Filing.editReply(ticket.id, replyId, "Ask me by phone.")).pipe(asAdmin(admin));
      const [body] = yield* bodies;
      assert.include(body, "Ask me by phone.");
      assert.notInclude(body, "sesame");
      const edited = yield* view(id, ticket.number);
      World.isWith(edited.replies[1], { message: "Ask me by phone." });
      assert.isNotNull(edited.replies[1]?.editedAt);
      assert.isNull(edited.replies[0]?.editedAt);

      const removeReply = (of: TicketId, message: typeof replyId) =>
        operation(Filing.removeReply(of, message)).pipe(asAdmin(admin));
      // A message is only found in its own ticket.
      const another = yield* open(id, desk);
      assert.strictEqual(yield* answerOf(removeReply(another.id, replyId)), "NotFound");
      yield* removeReply(ticket.id, replyId);
      assert.isEmpty(yield* bodies);
      yield* answer(admin, ticket.id, { internal: true });
      const first = yield* known(Effect.succeed(asked));
      assert.strictEqual(yield* answerOf(removeReply(ticket.id, first.id)), "ticket_without_message");
    }),
  );

  test.effect("deletes a ticket with its files, and the log says so", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* withFiles(
        [upload("key.txt", "secret")],
        (files) => World.onAccount(id, Support.open({ ...question, departmentId: desk }, files)),
        "attachments",
      );
      const only = yield* addAdmin("Sales", [yield* addDepartment("Sales")]);
      const remove = operation(Filing.remove(ticket.id));
      assert.strictEqual(yield* answerOf(remove.pipe(asAdmin(only))), "NotFound");
      yield* remove.pipe(asAdmin(admin));
      assert.strictEqual(yield* answerOf(view(id, ticket.number)), "NotFound");
      const left = yield* Database.use(({ read }) => read.query.attachments.findMany());
      assert.isEmpty(left);
      assert.lengthOf(yield* stored, 1);
      const log = yield* Database.use(({ read }) => read.query.activities.findMany({ where: { customerId: id } }));
      assert.deepInclude(Array.map(log, Struct.get("activity")), {
        _tag: "TicketDeleted",
        ticketId: ticket.id,
        ticket: ticket.number,
      });
    }),
  );

  test.effect("gives a ticket of a guest to a customer, and takes it from the guest", () =>
    Effect.gen(function* () {
      const { admin, desk, email, id } = yield* office;
      const ticket = yield* openAsGuest(desk);
      const key = yield* Effect.fromNullishOr(ticket.key);
      const contact = yield* addContact(id, {});
      const stranger = yield* World.addCustomer("Eve");
      const move = (customerId: typeof id, contactId: typeof contact.id | null) =>
        operation(Filing.move(ticket.id, { customerId, contactId })).pipe(asAdmin(admin));
      assert.strictEqual(yield* answerOf(move(stranger.id, contact.id)), "NotFound");
      yield* move(id, contact.id);
      assert.strictEqual(yield* look(ticket.number, key), "NotFound");
      const { requester } = yield* staffView(admin, ticket.id);
      assert.strictEqual(requester._tag === "Customer" ? requester.contact?.id : undefined, contact.id);
      assert.deepStrictEqual(said(yield* view(id, ticket.number)), ["guest grace@example.org: How much is it?"]);

      // To another customer nothing of it is left behind.
      yield* reply(id, ticket.number);
      yield* move(stranger.id, null);
      assert.strictEqual(yield* answerOf(view(id, ticket.number)), "NotFound");
      assert.deepStrictEqual(said(yield* view(stranger.id, ticket.number)), [
        "guest grace@example.org: How much is it?",
        `guest ${email}: Still nothing.`,
      ]);
    }),
  );

  test.effect("makes one ticket of several, to which all their numbers lead", () =>
    Effect.gen(function* () {
      const { admin, desk, email, id } = yield* office;
      const guest = yield* openAsGuest(desk);
      const one = yield* open(id, desk);
      const two = yield* open(id, desk);
      yield* answer(admin, one.id);
      yield* TestClock.adjust("1 minute");
      yield* reply(id, two.number, "It is urgent.");
      const seller = yield* addAdmin("Sales", [yield* addDepartment("Sales")]);
      assert.strictEqual(yield* answerOf(merge(seller, one.id, two.id)), "NotFound");

      assert.strictEqual(yield* merge(admin, two.id, one.id), one.id);
      const merged = yield* view(id, two.number);
      World.isWith(merged, { id: one.id, number: one.number, formerNumbers: [two.number] });
      assert.strictEqual(merged.status.id, "customer_reply");
      assert.strictEqual((yield* staffView(admin, two.id)).id, one.id);
      World.isWith(yield* inquiry(Support.findNamed({ number: two.number })), { id: one.id });
      assert.deepStrictEqual(Array.map(merged.replies, Struct.get("message")), [
        "Nothing arrives.",
        "Nothing arrives.",
        "It works now.",
        "It is urgent.",
      ]);

      // What a customer says in the ticket of a guest has their name on it. The numbers move on once more.
      const key = yield* Effect.fromNullishOr(guest.key);
      assert.strictEqual(yield* merge(admin, one.id, guest.id), guest.id);
      const all = yield* inquiry(Support.asGuest(key)(Support.view(guest.number)));
      assert.sameMembers([...all.formerNumbers], [one.number, two.number]);
      assert.include(said(all), `guest ${email}: It is urgent.`);
      assert.strictEqual(yield* answerOf(view(id, two.number)), "NotFound");
    }),
  );

  test.effect("keeps the ticket that staff choose, which was opened when the first of them was", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const older = yield* open(id, desk);
      yield* TestClock.adjust("1 hour");
      const younger = yield* open(id, desk);
      const other = yield* open(id, desk);
      const into = (stays: TicketId) =>
        operation(Filing.merge({ into: stays, tickets: [older.id, younger.id] })).pipe(asAdmin(admin));
      const { createdAt } = yield* staffView(admin, older.id);
      assert.strictEqual(yield* answerOf(into(other.id)), "NotFound");
      assert.strictEqual(yield* into(younger.id), younger.id);
      const left = yield* staffView(admin, younger.id);
      World.isWith(left, {
        number: younger.number,
        formerNumbers: [older.number],
        createdAt,
      });
      assert.strictEqual((yield* staffView(admin, older.id)).id, younger.id);
      assert.lengthOf((yield* view(id, older.number)).replies, 2);
    }),
  );

  test.effect("lets a guest in with the key of a ticket that was merged into another one of theirs", () =>
    Effect.gen(function* () {
      const { admin, desk } = yield* office;
      const one = yield* openAsGuest(desk);
      const two = yield* openAsGuest(desk);
      const eve = yield* openAsGuest(desk, { email: Email.make("eve@example.org") });
      const keys = yield* Effect.all([Effect.fromNullishOr(two.key), Effect.fromNullishOr(eve.key)]);
      yield* merge(admin, one.id, two.id, eve.id);
      assert.strictEqual(yield* look(two.number, keys[0]), "done");
      assert.strictEqual(yield* look(one.number, keys[0]), "done");
      assert.strictEqual(yield* look(eve.number, keys[1]), "NotFound");
      assert.strictEqual(yield* look(eve.number, Redacted.make("")), "NotFound");
    }),
  );

  test.effect("makes a ticket of its own of messages that are about something else", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const sales = yield* addDepartment("Sales");
      const ticket = yield* open(id, desk);
      yield* reply(id, ticket.number, "And what does a domain cost?");
      yield* answer(admin, ticket.id, { internal: true, message: "Let us ask Sales." });
      const messages = Array.map((yield* staffView(admin, ticket.id)).replies, Struct.get("id"));
      const split = (values: Partial<TicketSplit>) =>
        operation(
          Filing.split(ticket.id, {
            replies: [],
            departmentId: sales,
            subject: "A domain",
            priority: "low",
            tells: true,
            ...values,
          }),
        ).pipe(asAdmin(admin));
      assert.strictEqual(yield* answerOf(split({ replies: messages })), "ticket_without_message");
      assert.strictEqual(yield* answerOf(split({ replies: Array.drop(messages, 2) })), "ticket_without_message");
      assert.strictEqual(yield* answerOf(split({ replies: Array.drop(messages, 1), departmentId: desk })), "done");

      const { events, replies } = yield* staffView(admin, ticket.id);
      assert.deepStrictEqual(Array.map(replies, Struct.get("id")), Array.take(messages, 1));
      const [event] = events;
      assert.strictEqual(event?.activity._tag, "TicketSplit");
      const [own] = (yield* inquiry(Support.staffList({ search: "A domain" })).pipe(asAdmin(admin))).entries;
      const made = yield* view(id, yield* known(Effect.succeed(own?.number)));
      World.isWith(made, { subject: "A domain", priority: "low" });
      assert.strictEqual(made.status.id, "open");
      assert.deepStrictEqual(Array.map(made.replies, Struct.get("message")), ["And what does a domain cost?"]);
    }),
  );

  test.effect("tells the requester of the new ticket if that is wanted", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* open(id, desk);
      yield* reply(id, ticket.number);
      const replies = Array.map((yield* view(id, ticket.number)).replies, Struct.get("id"));
      const split = operation(
        Filing.split(ticket.id, {
          replies: Array.drop(replies, 1),
          departmentId: desk,
          subject: "Another",
          priority: "low",
          tells: true,
        }),
      ).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* telling(split), ["TicketOpened to Customer"]);
    }),
  );
});
