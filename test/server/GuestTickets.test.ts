/** What becomes of the tickets of people without an account. */
import { assert, layer } from "@effect/vitest";
import { Array, Duration, Effect, Redacted, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { TicketNumber } from "#domain/Support";
import { Email } from "#domain/Text";
import * as Credentials from "#server/Credentials";
import * as Filing from "#server/Filing";
import * as GuestTickets from "#server/GuestTickets";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Support from "#server/Support";

import {
  addAdmin,
  addDepartment,
  answer,
  asAdmin,
  look,
  mailedKey,
  openAsGuest,
  telling,
  view,
} from "../support/desk.ts";
import * as World from "../support/world.ts";

/** The address of the guest of the tests. */
const grace = Email.make("grace@example.org");

const ask = (number: TicketNumber | null, email = grace) => telling(GuestTickets.sendLinks({ email, number }));

layer(World.layer, { buildPerTest: true })("The tickets of a guest", (test) => {
  test.effect("are reached with a new link for a day, and no longer with the former one", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const { id, key: made, number } = yield* openAsGuest(desk);
      const former = yield* Effect.fromNullishOr(made);
      assert.deepStrictEqual(yield* ask(number), ["TicketLink to grace@example.org"]);
      const key = yield* mailedKey(number);
      assert.strictEqual(yield* look(number, former), "NotFound");
      assert.strictEqual(yield* look(number, key), "done");
      yield* TestClock.adjust(Duration.hours(24));
      assert.strictEqual(yield* look(number, key), "NotFound");

      // The link in the mail about an answer leads there again, and does not end.
      yield* answer(admin, id);
      const lasting = yield* mailedKey(number);
      assert.strictEqual(yield* look(number, key), "NotFound");
      yield* TestClock.adjust(Duration.days(30));
      assert.strictEqual(yield* look(number, lasting), "done");
    }),
  );

  test.effect("are found by the address alone if they are open, and nobody is told that there are none", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const [open, closed] = [yield* openAsGuest(desk), yield* openAsGuest(desk)];
      yield* answer(admin, closed.id, { status: "closed" });
      assert.deepStrictEqual(yield* ask(null), ["TicketLink to grace@example.org"]);
      assert.strictEqual(yield* look(open.number, yield* mailedKey(open.number)), "done");
      assert.deepStrictEqual(yield* ask(closed.number), ["TicketLink to grace@example.org"]);
      assert.deepStrictEqual(yield* ask(open.number, Email.make("mallory@example.com")), []);
      assert.deepStrictEqual(yield* ask(null), ["TicketLink to grace@example.org"]);
      yield* Effect.replicateEffect(ask(null), 7);
      const { _tag } = yield* Effect.flip(GuestTickets.sendLinks({ email: grace, number: null }));
      assert.strictEqual(_tag, "TooMany");
    }),
  );

  test.effect("are in one that they were merged into, whose link leads there alone", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      const [first, second] = [yield* openAsGuest(desk), yield* openAsGuest(desk)];
      // As a mail about it had it.
      const former = yield* mailedKey(second.number);
      yield* operation(Filing.merge({ tickets: [first.id, second.id] })).pipe(asAdmin(admin));
      assert.strictEqual(yield* look(second.number, former), "done");
      assert.deepStrictEqual(yield* ask(second.number), ["TicketLink to grace@example.org"]);
      assert.strictEqual(yield* look(second.number, former), "NotFound");
      assert.strictEqual(yield* look(second.number, yield* mailedKey(first.number)), "done");
    }),
  );

  test.effect("are not read with what a form gave to whoever typed the address", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const admin = yield* addAdmin("Grace");
      // Anybody can write her address into the form, and gets a key to what they have opened. Staff see one person and
      // make one ticket of the two, either way round.
      yield* Effect.forEach(
        [true, false],
        Effect.fnUntraced(function* (isKeptHers) {
          const hers = yield* openAsGuest(desk);
          const theirs = yield* openAsGuest(desk, { message: "Me too" });
          const key = yield* Effect.fromNullishOr(theirs.key);
          assert.strictEqual(yield* look(hers.number, key), "NotFound");
          const into = isKeptHers ? hers.id : theirs.id;
          yield* operation(Filing.merge({ tickets: [hers.id, theirs.id], into })).pipe(asAdmin(admin));
          assert.strictEqual(yield* look(hers.number, key), "NotFound");
          assert.strictEqual(yield* look(theirs.number, key), "NotFound");
        }),
        { discard: true },
      );
    }),
  );

  test.effect("belong to their account once they have shown that the address is theirs", () =>
    Effect.gen(function* () {
      const desk = yield* addDepartment("Desk");
      const { key: made, number } = yield* openAsGuest(desk);
      const key = yield* Effect.fromNullishOr(made);
      const { id } = yield* World.addCustomer("Grace Hopper", { email: grace, isProven: false });
      const person = yield* World.ownerOf(id);
      const own = Effect.map(inquiry(ofAccount(id)(Support.list())), ({ entries }) =>
        Array.map(entries, Struct.get("number")),
      );
      // Anybody can sign up with the address of somebody else.
      assert.deepStrictEqual(yield* own, []);
      yield* operation(Credentials.sendVerification(person, grace));
      yield* operation(Credentials.verifyEmail(person.id, Redacted.make(""), yield* World.lastLink));
      assert.deepStrictEqual(yield* own, [number]);
      const { guestEmail, replies } = yield* view(id, number);
      assert.isNull(guestEmail);
      assert.deepStrictEqual(Array.map(replies, Struct.get("author")), ["customer"]);
      assert.strictEqual(yield* look(number, key), "NotFound");
      assert.deepStrictEqual(yield* ask(null), []);
    }),
  );
});
