/** What staff do in the account of a customer in their place: as whom, how long, what only looking means, and what is told. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Duration, Effect, Exit, Option, Result, Schema, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { CustomerSession } from "#domain/Access";
import { ErrandRequest } from "#domain/Errands";
import { ContactId, type CustomerId, type UserId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import * as Contacts from "#server/Contacts";
import * as Endings from "#server/Endings";
import * as EntryLinks from "#server/EntryLinks";
import * as Errands from "#server/Errands";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const setting = Effect.gen(function* () {
  const { id, ownerId } = yield* World.addCustomer();
  const admin = yield* Desk.addAdmin("Grace");
  const here = yield* operation(Sessions.begin({ _tag: "Admin", id: admin }, ["password"]));
  const go = (how: Partial<ErrandRequest> = {}) => Desk.goInto(id, admin, here, how).pipe(Desk.asAdmin(admin));
  return { id, ownerId, admin, here, go };
});

const sessionOf = (token: Parameters<typeof Sessions.customerOf>[0]) => Sessions.customerOf(token, Desk.ip);
const isIn = (token: Parameters<typeof Sessions.customerOf>[0]) => Effect.map(sessionOf(token), Option.isSome);

const readBy = (session: CustomerSession) =>
  Effect.map(inquiry(ofAccount(session.id)(Errands.ofAccount(session, {}))), Struct.get("entries"));

const ownerOf = (id: CustomerId, ownerId: UserId): CustomerSession => ({
  ...World.contactOf(id, []),
  as: { _tag: "Owner", id: ownerId, name: "Ada" },
});

layer(World.layer, { buildPerTest: true })("Staff in the account of a customer", (test) => {
  test.effect("have a reason before they change something", () =>
    Effect.sync(() => {
      const asked = { as: null, mayChange: true, minutes: 30, reason: " " };
      const read = Schema.decodeUnknownResult(ErrandRequest);
      assert.isTrue(Result.isFailure(read(asked)));
      assert.isTrue(Result.isSuccess(read({ ...asked, reason: "They asked on the phone" })));
      assert.isTrue(Result.isSuccess(read({ ...asked, mayChange: false })));
      assert.isTrue(Result.isFailure(read({ ...asked, mayChange: false, minutes: 481 })), "a day of work at most");
    }),
  );

  test.effect("see it as its owner does, or as a member with no more than that one may do", () =>
    Effect.gen(function* () {
      const { admin, go, id, ownerId } = yield* setting;
      const website = HostName.make("example.com");
      const member = yield* Desk.addMember(id, { rights: { ...World.rightsTo("services"), website } });
      const asOwner = Option.getOrThrow(yield* sessionOf(yield* go()));
      World.isWith(asOwner, { id, website: null });
      World.isWith(asOwner.as, { _tag: "Owner", id: ownerId });
      World.isWith(asOwner.errand ?? undefined, { staff: { id: admin, name: "Grace" }, mayChange: false });
      const asMember = Option.getOrThrow(yield* sessionOf(yield* go({ as: member.id })));
      World.isWith(asMember, { id, permissions: ["services"], website });
      World.isWith(asMember.as, { _tag: "Contact", id: member.id, userId: member.userId });
    }),
  );

  test.effect("are out once the member is, and never become the owner by that", () =>
    Effect.gen(function* () {
      const { go, id } = yield* setting;
      const { id: contactId } = yield* Desk.addMember(id, {});
      const token = yield* go({ as: contactId });
      assert.isTrue(yield* isIn(token));
      yield* World.onAccount(id, Contacts.remove(contactId));
      assert.isFalse(yield* isIn(token));
    }),
  );

  test.effect("see it as nobody who does not get in", () =>
    Effect.gen(function* () {
      const { go, id } = yield* setting;
      const invited = yield* Desk.addContact(id, { rights: World.rightsTo("services") });
      const other = yield* World.addCustomer("Alan Turing");
      const stranger = yield* Desk.addMember(other.id, { email: Email.make("kim@example.com") });
      const nobody = ContactId.make("0199a0b2-0000-7000-8000-000000000001");
      yield* Effect.forEach([invited.id, stranger.id, nobody], (as) =>
        Effect.map(Desk.answerOf(go({ as })), (why) => assert.strictEqual(why, "NotFound")),
      );
    }),
  );

  test.effect("are out at the very end of their time, however much they do", () =>
    Effect.gen(function* () {
      const { go } = yield* setting;
      const token = yield* go({ minutes: 10 });
      yield* Effect.replicateEffect(
        Effect.gen(function* () {
          yield* TestClock.adjust("119 seconds");
          assert.isTrue(yield* isIn(token));
        }),
        5,
      );
      yield* TestClock.adjust("5 seconds");
      assert.isFalse(yield* isIn(token));
    }),
  );

  test.effect("are in one account at a time from a browser", () =>
    Effect.gen(function* () {
      const { admin, go, here } = yield* setting;
      const other = yield* World.addCustomer("Alan Turing");
      const first = yield* go();
      const second = yield* Desk.goInto(other.id, admin, here).pipe(Desk.asAdmin(admin));
      assert.isFalse(yield* isIn(first));
      assert.isTrue(yield* isIn(second));
      yield* operation(Sessions.end(here));
      assert.isFalse(yield* isIn(second), "who is signed out is nowhere");
    }),
  );

  test.effect("change nothing while they only look, even where a call was let through", () =>
    Effect.gen(function* () {
      const { go, id, ownerId } = yield* setting;
      const session = Option.getOrThrow(yield* sessionOf(yield* go()));
      const ended = yield* Effect.exit(Desk.doingIn(session, EntryLinks.allow(false)));
      assert.isTrue(Exit.hasDies(ended));
      World.isWith((yield* readBy(ownerOf(id, ownerId)))[0], { mayChange: false, changes: [], others: 0 });
    }),
  );

  test.effect("do no more there than the customer may", () =>
    Effect.gen(function* () {
      const { go, id } = yield* setting;
      const service = yield* World.running(id, yield* World.addProduct({ prices: { monthly: 1000 } }));
      yield* World.setRules({ cancellation: false });
      const session = Option.getOrThrow(yield* sessionOf(yield* go({ mayChange: true, reason: "They asked" })));
      const asked = { kind: "immediate", reason: "", stopDomain: false } as const;
      const refusal = yield* Effect.flip(Desk.doingIn(session, Endings.request(service.id, asked)));
      assert.deepInclude(refusal, { _tag: "Refused", rule: "cancellation_not_offered" });
    }),
  );

  test.effect("are told to the customer, with why they came, how long they stayed and what they changed", () =>
    Effect.gen(function* () {
      const { admin, go, id, ownerId } = yield* setting;
      const owner = ownerOf(id, ownerId);
      const department = yield* Desk.addDepartment("Support");
      const { number } = yield* Desk.open(id, department);
      const other = yield* World.addCustomer("Alan Turing");
      const theirs = yield* Desk.open(other.id, department);

      yield* go({ reason: theirs.number });
      const token = yield* go({ mayChange: true, reason: String.toLowerCase(number) });
      const session = Option.getOrThrow(yield* sessionOf(token));
      yield* Desk.doingIn(session, EntryLinks.allow(false));
      yield* TestClock.adjust("6 minutes");
      yield* operation(Sessions.end(token)).pipe(Desk.asAdmin(admin));
      yield* TestClock.adjust("1 hour");

      const read = yield* readBy(owner);
      World.isWith(read[0], { staff: "Grace", mayChange: true, reason: String.toLowerCase(number), ticket: number });
      // The number of a ticket of somebody else is a text as any other.
      World.isWith(read[1], { staff: "Grace", mayChange: false, reason: theirs.number, ticket: null });
      const stayed = Array.map(read, ({ createdAt, seenAt }) => DateTime.distance(createdAt, seenAt));
      assert.deepStrictEqual(Array.map(stayed, Duration.toMinutes), [6, 0]);
      const changed = Array.map(read, ({ changes }) => Array.map(changes, Struct.get("activity")));
      assert.deepStrictEqual(changed, [[{ _tag: "EntryLinksAllowed", on: false }], []]);

      // Whoever may not see what was changed knows that something was.
      World.isWith((yield* readBy(World.contactOf(id, ["contacts"])))[0], { changes: [], others: 1 });
    }),
  );
});
