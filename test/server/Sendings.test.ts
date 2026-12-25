/** Answers that are sent in a moment, and what can become of them until then. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, TicketId } from "#domain/Ids";
import type { StaffReplyInput } from "#domain/Support";
import { withFiles } from "#server/Attachments";
import * as Drafts from "#server/Drafts";
import * as Filing from "#server/Filing";
import { inquiry, operation } from "#server/Operation";
import * as Sendings from "#server/Sendings";
import * as Staff from "#server/Staff";

import {
  addAdmin,
  addDepartment,
  answer,
  answerOf,
  asAdmin,
  open,
  reply,
  staffView,
  status,
  stored,
  telling,
  upload,
} from "../support/desk.ts";
import * as World from "../support/world.ts";

const order = (
  admin: AdminId,
  ticket: TicketId,
  values: Partial<StaffReplyInput> = {},
  files = Array.empty<string>(),
) =>
  withFiles(
    Array.map(files, (name) => upload(name)),
    (kept) => operation(Sendings.add(ticket, { message: "Restarted.", ...values }, kept)),
    "attachments",
  ).pipe(asAdmin(admin));

const undo = (admin: AdminId, ticket: TicketId) => operation(Sendings.undo(ticket)).pipe(asAdmin(admin));
const draftsOf = (admin: AdminId, ticket: TicketId) => inquiry(Drafts.view(ticket)).pipe(asAdmin(admin));

const said = (admin: AdminId, ticket: TicketId) =>
  Effect.map(staffView(admin, ticket), ({ replies }) => Array.map(replies, Struct.get("message")));

const desk = Effect.gen(function* () {
  const departmentId = yield* addDepartment("Desk");
  const [ann, ben] = [yield* addAdmin("Ann", [departmentId]), yield* addAdmin("Ben")];
  const { id: customer } = yield* World.addCustomer();
  const ticket = yield* open(customer, departmentId);
  yield* TestClock.adjust("1 minute");
  return { ann, ben, customer, departmentId, ticket };
});

layer(World.layer, { buildPerTest: true })("An answer", (test) => {
  test.effect("waits for half a minute, and goes out with its files and all that was said of it", () =>
    Effect.gen(function* () {
      const { ann, ticket } = yield* desk;
      const { id } = ticket;
      yield* operation(Drafts.save(id, { message: "Restar", internal: false, note: "" })).pipe(asAdmin(ann));
      const { sendsAt } = yield* order(ann, id, { status: "closed", note: "It was the queue." }, ["log.txt"]);
      World.isWith(yield* draftsOf(ann, id), {
        own: null,
        sending: {
          message: "Restarted.",
          internal: false,
          note: "It was the queue.",
          files: 1,
          sendsAt,
          status: "closed",
          assigneeId: ann,
        },
      });
      yield* TestClock.adjust("29 seconds");
      assert.deepStrictEqual(yield* telling(Sendings.run), []);
      assert.strictEqual(yield* status(id), "open");

      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(yield* telling(Sendings.run), ["TicketReplied to Customer"]);
      const sent = yield* staffView(ann, id);
      assert.strictEqual(yield* status(id), "closed");
      assert.strictEqual(sent.assignee?.name, "Ann");
      assert.deepStrictEqual(
        Array.map(sent.replies, ({ attachments, internal, message }) => [
          message,
          internal,
          Array.map(attachments, Struct.get("name")),
        ]),
        [
          ["Nothing arrives.", false, []],
          ["Restarted.", false, ["log.txt"]],
          ["It was the queue.", true, []],
        ],
      );
      assert.isNull((yield* draftsOf(ann, id)).sending);
      assert.strictEqual(yield* answerOf(undo(ann, id)), "answer_sent");
    }),
  );

  test.effect("can be taken back, above what was begun since", () =>
    Effect.gen(function* () {
      const { ann, ben, ticket } = yield* desk;
      const { id } = ticket;
      yield* order(ann, id, {}, ["log.txt"]);
      assert.strictEqual((yield* stored).length, 1);
      assert.strictEqual(yield* answerOf(undo(ben, id)), "answer_sent");
      yield* operation(Drafts.save(id, { message: "One more thing.", internal: false, note: "" })).pipe(asAdmin(ann));
      World.isWith(yield* undo(ann, id), { message: "Restarted.\n\nOne more thing.", internal: false });
      yield* TestClock.adjust("1 minute");
      assert.deepStrictEqual(yield* telling(Sendings.run), []);
      assert.deepStrictEqual(yield* said(ann, id), ["Nothing arrives."]);
    }),
  );

  test.effect("is a draft again if somebody else has written in the meantime, and its writer hears of it", () =>
    Effect.gen(function* () {
      const { ann, ben, customer, ticket } = yield* desk;
      const { id, number } = ticket;
      yield* order(ann, id);
      yield* TestClock.adjust("10 seconds");
      yield* reply(customer, number, "It works again.");
      yield* TestClock.adjust("20 seconds");
      assert.deepStrictEqual(yield* telling(Sendings.run), ["StaffAnswerUnsent to Person"]);
      assert.deepStrictEqual(yield* said(ann, id), ["Nothing arrives.", "It works again."]);
      const since = DateTime.subtractDuration(yield* DateTime.now, "30 seconds");
      const unsent = { rule: "ticket_changed", since } as const;
      World.isWith((yield* draftsOf(ann, id)).own ?? undefined, { message: "Restarted.", unsent });
      // That stays with it while its writer goes on with it, and is over once it is sent.
      const save = (message: string) =>
        operation(Drafts.save(id, { message, internal: false, note: "" })).pipe(asAdmin(ann));
      World.isWith((yield* save("Good to hear.")) ?? undefined, { message: "Good to hear.", unsent });
      assert.isNull(yield* save(""));
      World.isWith((yield* save("Good.")) ?? undefined, { message: "Good.", unsent: null });

      // A note of a colleague may be why it should not go out.
      yield* order(ann, id);
      yield* answer(ben, id, { message: "Wait, please.", internal: true });
      yield* TestClock.adjust("30 seconds");
      assert.deepStrictEqual(yield* telling(Sendings.run), ["StaffAnswerUnsent to Person"]);
      yield* TestClock.adjust("1 minute");
      assert.deepStrictEqual(yield* telling(Sendings.run), []);
    }),
  );

  test.effect("says who takes care of the ticket from then on", () =>
    Effect.gen(function* () {
      const { ann, ben, ticket } = yield* desk;
      const { id } = ticket;
      const roleId = yield* operation(Staff.addRole({ name: "Clerks", permissions: ["billing"], leavesOut: [] }));
      const clerk = yield* addAdmin("Clara", [], { roleId });
      const eve = yield* addAdmin("Eve", [], { notices: { tickets: "now" } });
      assert.strictEqual(yield* answerOf(order(ann, id, { assigneeId: clerk })), "not_for_assignee");
      const takerAfter = (values: Partial<StaffReplyInput>) =>
        Effect.gen(function* () {
          yield* order(ann, id, values);
          yield* TestClock.adjust("30 seconds");
          const mails = yield* telling(Sendings.run);
          return [(yield* staffView(ben, id)).assignee?.name, mails];
        });
      assert.deepStrictEqual(yield* takerAfter({ assigneeId: null }), [undefined, ["TicketReplied to Customer"]]);
      assert.deepStrictEqual(yield* takerAfter({}), ["Ann", ["TicketReplied to Customer"]]);
      assert.deepStrictEqual(yield* takerAfter({ assigneeId: eve }), [
        "Eve",
        ["TicketReplied to Customer", "StaffAssignment to Colleague"],
      ]);
      // Whoever answers what somebody else takes care of leaves it with them.
      assert.deepStrictEqual(yield* takerAfter({}), ["Eve", ["TicketReplied to Customer"]]);
      yield* answer(ann, id, { message: "Mine now.", internal: true, assigneeId: ann });
      const { assignee, events } = yield* staffView(ben, id);
      assert.strictEqual(assignee?.name, "Ann");
      assert.deepInclude(
        Array.flatMap(events, ({ activity }) => (activity._tag === "TicketEdited" ? activity.changes : [])),
        { field: "assignee", from: "Eve", to: "Ann" },
      );
    }),
  );

  test.effect("changes nothing of how the ticket was filed after it was written", () =>
    Effect.gen(function* () {
      const { ann, ben, departmentId, ticket } = yield* desk;
      const { id } = ticket;
      const sent = yield* order(ann, id, { status: "closed", assigneeId: ann });
      World.isWith(sent, { status: "closed", assigneeId: ann });
      yield* operation(Filing.edit(id, { priority: "low" })).pipe(asAdmin(ben));
      World.isWith((yield* draftsOf(ann, id)).sending ?? undefined, { status: "closed", assigneeId: ann });
      yield* operation(Filing.edit(id, { status: "customer_reply" })).pipe(asAdmin(ben));
      yield* operation(
        Filing.handOver(id, {
          assigneeId: ben,
          departmentId,
          note: "",
          watches: false,
        }),
      ).pipe(asAdmin(ben));
      World.isWith((yield* draftsOf(ann, id)).sending ?? undefined, { status: "customer_reply", assigneeId: ben });
      yield* TestClock.adjust("30 seconds");
      yield* Sendings.run;
      const after = yield* staffView(ben, id);
      assert.deepStrictEqual(
        [after.status.id, after.assignee?.name, after.replies.length],
        ["customer_reply", "Ben", 2],
      );
    }),
  );

  test.effect("goes out although its writer does not see the ticket any more, or writes again", () =>
    Effect.gen(function* () {
      const { ann, ben, ticket } = yield* desk;
      const { id } = ticket;
      yield* order(ann, id, { message: "First." });
      yield* order(ann, id, { message: "Second." });
      assert.deepStrictEqual(yield* said(ben, id), ["Nothing arrives.", "First."]);
      const sales = yield* addDepartment("Sales");
      yield* operation(Filing.edit(id, { departmentId: sales, assigneeId: null })).pipe(asAdmin(ann));
      yield* TestClock.adjust("30 seconds");
      yield* Sendings.run;
      assert.deepStrictEqual(yield* said(ben, id), ["Nothing arrives.", "First.", "Second."]);
    }),
  );

  test.effect("is not sent into a ticket that its writer has not read", () =>
    Effect.gen(function* () {
      const { ann, ben, customer, departmentId, ticket } = yield* desk;
      const other = yield* open(customer, departmentId);
      yield* order(ann, other.id);
      const merged = yield* telling(operation(Filing.merge({ tickets: [ticket.id, other.id] })).pipe(asAdmin(ben)));
      assert.include(merged, "StaffAnswerUnsent to Person");
      World.isWith((yield* draftsOf(ann, ticket.id)).own ?? undefined, { message: "Restarted." });
    }),
  );
});
