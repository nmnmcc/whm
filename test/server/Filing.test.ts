import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Effect, Redacted, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { ActivityId, AdminId, CustomerId, TicketId } from "#domain/Ids";
import { RecordId } from "#domain/Matter";
import { block } from "#domain/Redaction";
import { noTargets } from "#domain/ReplyTimes";
import type {
  StaffTicketView,
  TicketEdit,
  TicketHandover,
  TicketPeople,
  TicketSplit,
  TicketView,
} from "#domain/Support";
import { Email } from "#domain/Text";
import { always } from "#domain/WorkTime";
import type { ActorKind } from "#server/Actor";
import { withFiles } from "#server/Attachments";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Filing from "#server/Filing";
import * as Incoming from "#server/Incoming";
import * as Mails from "#server/Mails";
import { inquiry, known, operation } from "#server/Operation";
import * as ReplyTimes from "#server/ReplyTimes";
import * as Staff from "#server/Staff";
import * as Support from "#server/Support";
import * as Timeline from "#server/Timeline";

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

/** Mails the customer that a ticket is closed, which repeats none of its messages. */
const tell = (id: CustomerId, ticketId: TicketId) =>
  Effect.gen(function* () {
    yield* operation(
      Writer.use((writer) =>
        writer.update(tables.tickets).set({ status: "closed" }).where(eq(tables.tickets.id, ticketId)),
      ),
    );
    yield* Post.deliver({ _tag: "Customer", id }, { _tag: "TicketClosed", ticketId, asksOpinion: false });
  });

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

  test.effect("blacks out words wherever they stand in it, also where a mail repeated or quoted them", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* open(id, desk);
      const picture = "![](pictures/0190a2b4-0000-7000-8000-000000000001)";
      yield* answer(admin, ticket.id, { message: `Your password is sesame.\n\n\n${picture}` });
      const [asked, answered] = (yield* staffView(admin, ticket.id)).replies;
      const replyId = (yield* known(Effect.succeed(answered))).id;
      yield* Post.deliver({ _tag: "Customer", id }, { _tag: "TicketReplied", replyId });
      const bodies = Database.use(({ read }) =>
        Effect.map(read.query.emailLogs.findMany({ where: { replyId } }), Array.map(Struct.get("body"))),
      );
      const redaction = { words: ["sesame"] };
      const redact = (of: TicketId) => operation(Filing.redact(of, redaction)).pipe(asAdmin(admin));
      const foreseen = inquiry(Filing.foreseeRedaction(ticket.id, redaction)).pipe(asAdmin(admin));
      assert.deepStrictEqual(yield* foreseen, [
        { _tag: "Messages", count: 1 },
        { _tag: "Copies", count: 1 },
      ]);
      yield* redact(ticket.id);
      const [body] = yield* bodies;
      assert.include(body, `Your password is ${block}.`);
      assert.notInclude(body, "sesame");
      const edited = yield* view(id, ticket.number);
      World.isWith(edited.replies[1], { message: `Your password is ${block}.\n\n\n${picture}` });
      assert.isNotNull(edited.replies[1]?.editedAt);
      assert.isNull(edited.replies[0]?.editedAt);
      // Now that they are nowhere, there is nothing to be done, or to be said of it.
      assert.deepStrictEqual(yield* foreseen, []);
      assert.strictEqual(yield* answerOf(redact(ticket.id)), "NotFound");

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

  test.effect("goes with the mails that have only its subject", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* open(id, desk);
      const other = yield* open(id, desk);
      yield* tell(id, other.id);
      yield* merge(admin, ticket.id, other.id);
      const logged = Effect.map(inquiry(Mails.log({})).pipe(asAdmin(admin)), ({ entries }) =>
        Array.map(entries, ({ subject }) => subject),
      );
      const [before] = yield* logged;
      assert.include(before, question.subject);
      const redaction = { words: [question.subject] };
      yield* operation(Filing.redact(ticket.id, redaction)).pipe(asAdmin(admin));
      const [after] = yield* logged;
      assert.notInclude(after, question.subject);
      yield* operation(Filing.remove(ticket.id)).pipe(asAdmin(admin));
      assert.isEmpty(yield* logged);
    }),
  );

  test.effect("is told of by the logs of mails only to whoever sees it", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const { id: ticketId } = yield* open(id, desk);
      yield* tell(id, ticketId);
      const [sent] = yield* Database.use(({ read }) => read.query.emailLogs.findMany());
      const mail = yield* known(Effect.succeed(sent));
      const arrival = {
        sender: null,
        senderName: "Eve",
        recipient: null,
        subject: "Help",
        message: "Secret.",
        departmentId: null,
      };
      const replyId = (yield* known(Effect.succeed((yield* staffView(admin, ticketId)).replies[0]))).id;
      yield* operation(Incoming.record(arrival, { outcome: "answered", ticketId, replyId }));
      yield* operation(Incoming.record(arrival, { outcome: "ignored", reason: "automatic", filter: null }));
      const incoming = yield* Database.use(({ read }) => read.query.incomingMails.findMany({ orderBy: { id: "asc" } }));

      const seen = Effect.gen(function* () {
        const logs = yield* Effect.all([Mails.log({}), Mails.log({}, id), Incoming.list({})]);
        const found = yield* Effect.all([
          ...Array.map([undefined, id], (of) => Effect.isSuccess(Mails.mail(mail.id, of))),
          ...Array.map(incoming, (one) => Effect.isSuccess(Incoming.view(one.id))),
        ]);
        return [...Array.map(logs, ({ entries }) => entries.length), ...found];
      }).pipe(inquiry);
      /** The same in the list of all logs, on the page of an entry, and before a mail goes out once more. */
      const inOneList = Effect.gen(function* () {
        const { entries } = yield* Timeline.list({});
        const again = { to: { _tag: "Owner" }, language: "en" } as const;
        const found = yield* Effect.all([
          ...Array.map([mail, ...incoming], (one) => Effect.isSuccess(Timeline.view(RecordId.make(one.id)))),
          Effect.isSuccess(Mails.previewAgain(id, mail.id, again)),
        ]);
        const kinds = Array.map(entries, ({ _tag }) => _tag);
        return [Array.filter(kinds, (kind) => kind === "Mail" || kind === "Incoming").length, ...found];
      }).pipe(inquiry);
      assert.deepStrictEqual(yield* seen.pipe(asAdmin(admin)), [1, 1, 2, true, true, true, true]);
      assert.deepStrictEqual(yield* inOneList.pipe(asAdmin(admin)), [3, true, true, true, true]);
      // The last one was written to no department, so it is for those who work for all of them.
      const seller = yield* addAdmin("Sales", [yield* addDepartment("Sales")]);
      assert.deepStrictEqual(yield* seen.pipe(asAdmin(seller)), [0, 0, 0, false, false, false, false]);
      assert.deepStrictEqual(yield* inOneList.pipe(asAdmin(seller)), [0, false, false, false, false]);
      const auditor = yield* addAdmin("Auditor");
      const { roleId } = yield* Database.use(({ read }) =>
        known(read.query.admins.findFirst({ where: { id: auditor } })),
      );
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.roles)
            .set({ permissions: ["logs", "customers"] })
            .where(eq(tables.roles.id, roleId)),
        ),
      );
      assert.deepStrictEqual(yield* seen.pipe(asAdmin(auditor)), [0, 0, 0, false, false, false, false]);
      assert.deepStrictEqual(yield* inOneList.pipe(asAdmin(auditor)), [0, false, false, false, false]);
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

  test.effect("hands a ticket over with a note, and leaves it as urgent as it was", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const [desk, sales] = [yield* addDepartment("Desk"), yield* addDepartment("Sales")];
      yield* operation(
        ReplyTimes.save({
          week: always,
          restDays: [],
          targets: { ...noTargets, medium: 60, next: 60 },
          showsTargets: false,
          showsHours: false,
          departments: [{ id: sales, targets: { ...noTargets, medium: 10, next: 10 } }],
          reminders: [],
        }),
      );
      const grace = yield* addAdmin("Hopper", [desk]);
      const seller = yield* addAdmin("Sally", [sales], { notices: { tickets: "now" } });
      const ticket = yield* open(id, desk);
      const { dueAt } = yield* staffView(grace, ticket.id);
      assert.isNotNull(dueAt);
      yield* TestClock.adjust("5 minutes");
      const handOver = (who: AdminId, values: Partial<TicketHandover>) =>
        operation(
          Filing.handOver(ticket.id, {
            departmentId: sales,
            assigneeId: seller,
            note: "",
            watches: false,
            ...values,
          }),
        ).pipe(asAdmin(who));

      yield* reply(id, ticket.number);
      const [last, opened] = (yield* staffView(grace, ticket.id)).events;
      assert.strictEqual(yield* answerOf(handOver(grace, { seen: opened?.id ?? null })), "ticket_changed");
      assert.strictEqual(yield* answerOf(handOver(seller, {})), "NotFound");

      const seen = last?.id ?? null;
      assert.deepStrictEqual(yield* telling(handOver(grace, { note: "They want a quote.", watches: true, seen })), [
        "StaffAssignment to Colleague",
      ]);
      const handed = yield* staffView(seller, ticket.id);
      World.isWith(handed, { departmentId: sales, assignee: { id: seller, name: "Sally" }, dueAt });
      World.isWith(handed.replies.at(-1) ?? {}, {
        internal: true,
        name: "Hopper",
        message: "They want a quote.",
      });
      assert.deepStrictEqual(Array.map(handed.watchers, Struct.get("id")), [grace]);
      // The customer reads nothing of it, and whoever has handed it over sees it no more.
      assert.lengthOf((yield* view(id, ticket.number)).replies, 2);
      assert.strictEqual(yield* answerOf(staffView(grace, ticket.id)), "NotFound");

      // Whoever takes it themselves is told nothing, and without a note there is none.
      const all = yield* addAdmin("Ada");
      assert.deepStrictEqual(yield* telling(handOver(all, { assigneeId: all })), []);
      World.isWith(yield* staffView(all, ticket.id), { assignee: { id: all, name: "Ada" } });
      assert.lengthOf((yield* staffView(all, ticket.id)).replies, 3);
      yield* handOver(all, { assigneeId: null });
      assert.isNull((yield* staffView(all, ticket.id)).assignee);
    }),
  );

  test.effect("changes at once who has to do with a ticket, on both sides", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const [ann, ben] = [yield* addAdmin("Ann"), yield* addAdmin("Ben")];
      const roleId = yield* operation(Staff.addRole({ name: "Clerks", permissions: ["billing"], leavesOut: [] }));
      const clerk = yield* addAdmin("Clara", [], { roleId });
      const ticket = yield* open(id, desk);
      yield* operation(Support.watch(ticket.id, true)).pipe(asAdmin(ann));
      const copies = [Email.make("books@example.org")];
      const involve = (values: Partial<TicketPeople>) =>
        operation(Filing.involve(ticket.id, { copies, watchers: [ann, ben], closedBy: "staff", ...values })).pipe(
          asAdmin(admin),
        );

      assert.strictEqual(yield* answerOf(involve({ watchers: [clerk] })), "not_for_assignee");
      yield* involve({});
      const involved = yield* staffView(admin, ticket.id);
      World.isWith(involved, { copies, closedBy: "staff" });
      World.isWith(yield* view(id, ticket.number), {
        copies: [{ email: "books@example.org", name: null, source: "staff" }],
      });
      assert.sameMembers(Array.map(involved.watchers, Struct.get("id")), [ann, ben]);
      yield* involve({ watchers: [ben], copies: [], closedBy: null });
      const left = yield* staffView(admin, ticket.id);
      World.isWith(left, { copies: [], closedBy: null });
      assert.deepStrictEqual(Array.map(left.watchers, Struct.get("id")), [ben]);

      const { id: stranger } = yield* World.addCustomer("Eve");
      yield* involve({ owner: { customerId: stranger, contactId: null } });
      assert.strictEqual(yield* answerOf(view(id, ticket.number)), "NotFound");
      assert.lengthOf((yield* view(stranger, ticket.number)).replies, 1);
      const { events } = yield* staffView(admin, ticket.id);
      yield* involve({ owner: { customerId: stranger, contactId: null } });
      assert.lengthOf((yield* staffView(admin, ticket.id)).events, events.length);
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
