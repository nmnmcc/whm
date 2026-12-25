/** What staff do not want a mail about each time, but one with all of it a day. */
import { assert, layer } from "@effect/vitest";
import { DateTime, Effect, Ref, String } from "effect";
import { TestClock } from "effect/testing";

import { MailId, type TicketId } from "#domain/Ids";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Digests from "#server/Digests";
import { asked } from "#server/Operation";
import { Postman } from "#server/Postman";
import * as Support from "#server/Support";

import * as Desk from "../support/desk.ts";
import * as Post from "../support/mail.ts";
import * as World from "../support/world.ts";

const mailOf = (index: number) => MailId.make(`6f0c1d2e-3b4a-7c5d-8e6f-7a8b9c0d1e0${index}`);

/** An order of a customer, of which staff are told, also once more if the job is repeated. */
const tellOfOrder = Effect.fnUntraced(function* (index: number, times = 1) {
  const { id } = yield* World.addCustomer(`Customer ${index}`);
  const productId = yield* World.addProduct({ prices: { monthly: 1000 } });
  const { order } = yield* World.order(id, { products: [World.cartProduct(productId)] });
  const tell = Post.deliver(
    { _tag: "Staff", notice: "orders" },
    { _tag: "StaffNewOrder", orderId: order.id },
    mailOf(index),
  );
  yield* Effect.replicateEffect(tell, times, { discard: true });
  return `New order ${order.number}`;
});

/** Sends the mails that were ordered since the last time. */
const post = Effect.gen(function* () {
  const { waiting } = yield* World.Outside;
  const jobs = yield* Ref.getAndSet(waiting, []);
  const postman = yield* Postman;
  for (const { job } of jobs) if (job._tag === "Mail") yield* postman.deliver(job);
});

const digest = Effect.andThen(Digests.order, post);

/** The world begins at noon in UTC, which is nine in the evening in Tokyo. */
layer(Post.layer, { buildPerTest: true })("A digest", (test) => {
  test.effect("has what was gathered until the hour of its reader, in one mail and once", () =>
    Effect.gen(function* () {
      yield* Desk.addAdmin("Ada", [], { notices: { orders: "digest" }, digestHour: 18, timeZone: "Asia/Tokyo" });
      yield* Desk.addAdmin("Ben", [], { notices: { orders: "now" } });
      // A job that is done once more gathers nothing twice.
      const first = yield* tellOfOrder(1, 2);
      const second = yield* tellOfOrder(2);
      assert.deepStrictEqual(yield* Post.addressesWritten, ["ben@staff.example", "ben@staff.example"]);

      yield* World.Outside.use(({ waiting }) => Ref.set(waiting, []));
      yield* Post.clear;
      yield* digest;
      yield* TestClock.adjust("20 hours");
      yield* digest;
      assert.deepStrictEqual(yield* Post.letters, []);

      yield* TestClock.adjust("1 hour");
      const third = yield* tellOfOrder(3);
      yield* World.Outside.use(({ waiting }) => Ref.set(waiting, []));
      yield* Post.clear;
      yield* digest;
      const letter = yield* Post.letterTo("ada@staff.example");
      assert.strictEqual(letter.subject, "Daily digest, 16 Jan 2025");
      assert.lengthOf(String.split(letter.text, first), 2);
      assert.lengthOf(String.split(letter.text, second), 2);
      // What came at the hour or after it is for the next day.
      assert.notInclude(letter.text, third);
      assert.match(letter.html, /<a href="[^"]*\/admin\/orders\/[^"]+"/u);
      yield* digest;
      assert.lengthOf(yield* Post.letters, 1);

      yield* TestClock.adjust("1 day");
      yield* digest;
      assert.lengthOf(yield* Post.letters, 2);
      const { read } = yield* Database;
      assert.strictEqual(yield* read.$count(tables.digestEntries), 3);

      // They are kept for as long as a mail may be sent once more, and then go with the daily work.
      yield* TestClock.adjust("7 days");
      yield* World.dailyWork;
      assert.strictEqual(yield* read.$count(tables.digestEntries), 1);
    }),
  );

  test.effect("has also what is given to somebody, and nothing that they do not want to hear of", () =>
    Effect.gen(function* () {
      const [ada, ben, eve] = yield* Effect.all([
        Desk.addAdmin("Ada", [], { notices: { tickets: "digest" }, digestHour: 7 }),
        Desk.addAdmin("Ben", [], { notices: { tickets: "now" } }),
        Desk.addAdmin("Eve", []),
      ]);
      const { id } = yield* World.addCustomer("Lena");
      const { id: ticketId } = yield* Desk.open(id, yield* Desk.addDepartment("Support"));
      yield* World.Outside.use(({ waiting }) => Ref.set(waiting, []));
      const give = (ticket: TicketId) =>
        Effect.forEach([ada, ben, eve], (admin) => Support.tellAssignee(ticket, admin), { discard: true });
      yield* give(ticketId);
      yield* post;
      assert.deepStrictEqual(yield* Post.addressesWritten, ["ben@staff.example"]);
      yield* Post.clear;
      yield* TestClock.adjust("1 day");
      yield* digest;
      assert.deepStrictEqual(yield* Post.addressesWritten, ["ada@staff.example"]);
    }),
  );

  test.effect("has no reminder of an answer that is due, as that would come too late", () =>
    Effect.gen(function* () {
      const ada = yield* Desk.addAdmin("Ada", [], { notices: { tickets: "digest" } });
      const { id } = yield* World.addCustomer("Lena");
      yield* Desk.open(id, yield* Desk.addDepartment("Support"));
      const { read } = yield* Database;
      const { id: replyId } = yield* asked(read.query.ticketReplies.findFirst({ columns: { id: true } }));
      const message = { _tag: "StaffReplyDue", replyId, dueAt: yield* DateTime.now } as const;
      yield* Post.clear;
      yield* Post.deliver({ _tag: "Colleague", id: ada, notice: "tickets" }, message, mailOf(1));
      yield* Post.deliver({ _tag: "Staff", notice: "tickets" }, message, mailOf(2));
      assert.deepStrictEqual(yield* Post.addressesWritten, ["ada@staff.example", "ada@staff.example"]);
      assert.strictEqual(yield* read.$count(tables.digestEntries), 0);
    }),
  );
});
