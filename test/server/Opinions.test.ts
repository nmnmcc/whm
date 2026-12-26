import { assert, layer } from "@effect/vitest";
import { Array, Effect, Exit, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AdminId, CustomerId, TicketId } from "#domain/Ids";
import { type OpenedTicket, OpinionInput, type OpinionView, type TicketNumber } from "#domain/Support";
import * as Automation from "#server/Automation";
import * as Filing from "#server/Filing";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Reports from "#server/Reports";
import * as Support from "#server/Support";

import {
  addAdmin,
  addDepartment,
  answer,
  answerOf,
  asAdmin,
  open,
  openAsGuest,
  reply,
  staffView,
  telling,
  view,
} from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const office = Effect.gen(function* () {
  const { id } = yield* World.addCustomer();
  const desk = yield* addDepartment("Desk", { asksOpinion: true });
  return { id, desk, admin: yield* addAdmin("Grace") };
});

const judge = (id: CustomerId, ticket: TicketNumber, opinion: OpinionInput) =>
  World.onAccount(id, Support.asCustomer(Support.judge(ticket, opinion)));
const closeOwn = (id: CustomerId, ticket: TicketNumber) =>
  World.onAccount(id, Support.asCustomer(Support.close(ticket)));
const closeByStaff = (admin: AdminId, id: TicketId) =>
  Filing.editSome({ status: "closed", tickets: [id] }).pipe(asAdmin(admin));

layer(Post.layer, { buildPerTest: true })("An opinion", (test) => {
  test.effect("is asked for once, when a ticket is closed that staff have answered", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const unanswered = yield* open(id, desk);
      assert.deepStrictEqual(yield* telling(closeByStaff(admin, unanswered.id)), []);
      const ticket = yield* open(id, desk);
      assert.deepStrictEqual(yield* telling(answer(admin, ticket.id, { status: "closed" })), [
        "TicketReplied to Customer",
        "TicketOpinion to Customer",
      ]);
      yield* reply(id, ticket.number, "Thank you!");
      assert.deepStrictEqual(yield* telling(closeByStaff(admin, ticket.id)), []);
      const sales = yield* addDepartment("Sales");
      const other = yield* open(id, sales);
      assert.deepStrictEqual(yield* telling(answer(admin, other.id, { status: "closed" })), [
        "TicketReplied to Customer",
      ]);
    }),
  );

  test.effect("is asked for on the page if they close the ticket themselves, and in the mail about silence", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const own = yield* open(id, desk);
      yield* answer(admin, own.id);
      assert.isNull((yield* view(id, own.number)).opinion);
      assert.deepStrictEqual(yield* telling(closeOwn(id, own.number)), []);
      assert.deepStrictEqual((yield* view(id, own.number)).opinion, {
        comment: "",
        scores: [{ adminId: admin, name: "Grace", score: null }],
      });
      const silent = yield* open(id, desk);
      yield* answer(admin, silent.id);
      yield* World.work;
      yield* Post.clear;
      yield* TestClock.adjust("30 days");
      assert.deepStrictEqual(yield* telling(Automation.run), ["TicketClosed to Customer"]);
      yield* World.work;
      assert.include((yield* Post.onlyLetter).text, "Rating: https://");
    }),
  );

  test.effect("stands with how the ticket went and when it is deleted, for staff", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const ticket = yield* open(id, desk);
      yield* answer(admin, ticket.id);
      World.isWith(yield* staffView(admin, ticket.id), { closedAt: null, ratedAt: null, removedOn: null });
      yield* TestClock.adjust("1 day");
      yield* closeByStaff(admin, ticket.id);
      yield* judge(id, ticket.number, { scores: [{ adminId: admin, score: 5 }] });
      const kept = yield* staffView(admin, ticket.id);
      assert.isNotNull(kept.closedAt);
      assert.isNotNull(kept.ratedAt);
      assert.isNull(kept.removedOn);
      yield* World.setRules({ deleteTicketsAfter: 30 });
      // The last word was said on the 15th of January.
      assert.strictEqual((yield* staffView(admin, ticket.id)).removedOn, "2025-02-14");
      yield* reply(id, ticket.number, "One more thing.");
      World.isWith(yield* staffView(admin, ticket.id), { closedAt: null, removedOn: null });
    }),
  );

  test.effect("is about everybody who has answered, can be changed, and is read by staff", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const alan = yield* addAdmin("Alan");
      const ticket = yield* open(id, desk);
      yield* answer(alan, ticket.id, { internal: true, message: "I know them." });
      yield* answer(admin, ticket.id, { status: "closed" });
      assert.isNull((yield* staffView(admin, ticket.id)).opinion);
      yield* judge(id, ticket.number, { scores: [{ adminId: admin, score: 1 }] });
      yield* judge(id, ticket.number, { comment: " Quick. " });
      yield* judge(id, ticket.number, { scores: [{ adminId: admin, score: 4 }] });
      // What was not said again stays.
      const said: OpinionView = { comment: "Quick.", scores: [{ adminId: admin, name: "Grace", score: 4 }] };
      const seen = yield* staffView(admin, ticket.id);
      assert.deepStrictEqual(seen.opinion, said);
      assert.isNotNull(seen.ratedAt);
      assert.deepStrictEqual((yield* view(id, ticket.number)).opinion, said);
      const { entries } = yield* inquiry(ofAccount(id)(Support.list()));
      assert.deepStrictEqual(Array.map(entries, Struct.get("rating")), [4]);
      // Who only wrote a note is nobody whom the customer knows.
      const ofNote = judge(id, ticket.number, { scores: [{ adminId: alan, score: 1 }] });
      assert.strictEqual(yield* answerOf(ofNote), "NotFound");
      const { rows: scores } = yield* inquiry(Reports.view("scores", {}));
      assert.lengthOf(scores, 1);
      const { rows: opinions } = yield* inquiry(Reports.view("opinions", {}));
      assert.lengthOf(opinions, 1);
    }),
  );

  test.effect("is taken from whoever asked, and only while the ticket is closed", () =>
    Effect.gen(function* () {
      const { admin, desk, id } = yield* office;
      const opinion = { comment: "Good." };
      const ticket = yield* open(id, desk);
      yield* answer(admin, ticket.id);
      assert.strictEqual(yield* answerOf(judge(id, ticket.number, opinion)), "NotFound");
      yield* closeByStaff(admin, ticket.id);
      const other = yield* World.addCustomer("Charles Babbage");
      assert.strictEqual(yield* answerOf(judge(other.id, ticket.number, opinion)), "NotFound");
      assert.strictEqual(yield* answerOf(judge(id, ticket.number, opinion)), "done");
      const guest: OpenedTicket = yield* openAsGuest(desk).pipe(operation);
      yield* answer(admin, guest.id, { status: "closed" });
      const { key } = guest;
      assert.isNotNull(key);
      if (key === null) return;
      const judging = operation(Support.asGuest(key)(Support.judge(guest.number, opinion)));
      assert.strictEqual(yield* answerOf(judging), "done");
    }),
  );

  test.effect("scores everybody once, with one of five words", () =>
    Effect.gen(function* () {
      const { admin } = yield* office;
      const read = Schema.decodeUnknownExit(OpinionInput);
      const good = { adminId: admin, score: 4 };
      assert.isTrue(Exit.isSuccess(read({ scores: [good] })));
      assert.isTrue(Exit.isFailure(read({ scores: [good, good] })));
      assert.isTrue(Exit.isFailure(read({ scores: [{ ...good, score: 6 }] })));
    }),
  );
});

layer(Post.layer, { buildPerTest: true })("A department", (test) => {
  test.effect("can leave it to staff to close tickets, and each ticket can be different", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const admin = yield* addAdmin("Grace");
      const desk = yield* addDepartment("Desk", { closedBy: "staff" });
      const ticket = yield* open(id, desk);
      assert.isFalse((yield* view(id, ticket.number)).isClosable);
      assert.strictEqual(yield* answerOf(closeOwn(id, ticket.number)), "ticket_closed_by_staff");
      const { assignee, service, status, ...filed } = yield* staffView(admin, ticket.id);
      yield* operation(
        Filing.edit(ticket.id, {
          ...Struct.pick(filed, ["subject", "departmentId", "priority", "pinned", "tags", "copies"]),
          status: status.id,
          assigneeId: assignee?.id ?? null,
          serviceId: service?.id ?? null,
          closedBy: "requester",
        }),
      ).pipe(asAdmin(admin));
      assert.isTrue((yield* view(id, ticket.number)).isClosable);
      assert.strictEqual(yield* answerOf(closeOwn(id, ticket.number)), "done");
      const another = yield* open(id, desk);
      yield* closeByStaff(admin, another.id);
      assert.strictEqual((yield* staffView(admin, another.id)).status.id, "closed");
    }),
  );

  test.effect("can keep quiet about new tickets", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const loud = yield* addDepartment("Desk");
      const quiet = yield* addDepartment("Sales", { confirms: false });
      assert.deepStrictEqual(yield* telling(open(id, loud)), ["TicketOpened to Customer", "StaffTicket to Staff"]);
      assert.deepStrictEqual(yield* telling(open(id, quiet)), ["StaffTicket to Staff"]);
    }),
  );
});
