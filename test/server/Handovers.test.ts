/** How an account gets another owner, and who can have a hand in that. */
import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, Deferred, Effect, Fiber, Layer, Option, Schema, Struct } from "effect";
import { HttpServer } from "effect/http";
import { TestClock } from "effect/testing";

import type { HandoverOffer } from "#domain/Accounts";
import * as CalendarDate from "#domain/CalendarDate";
import { sets } from "#domain/ContactRights";
import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Handovers from "#server/Handovers";
import { Backend } from "#server/http/Backend";
import * as Joining from "#server/Joining";
import * as Merging from "#server/Merging";
import { inquiry, known, ofAccount, Office, operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Users from "#server/Users";

import { cookieOf, send } from "../support/calls.ts";
import * as TestDatabase from "../support/database.ts";
import { addContact, addMember } from "../support/desk.ts";
import { charles, contact, invite } from "../support/joining.ts";
import * as World from "../support/world.ts";

const joan = Email.make("joan@example.org");
const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));
const asUser = (id: UserId, contactId: ContactId | null = null) =>
  Effect.provideService(Actor, { _tag: "User", id, contactId, ip: "198.51.100.7" });

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const customer = (id: CustomerId) =>
  Database.use(({ read }) => known(read.query.customers.findFirst({ where: { id } })));
const membersOf = (id: CustomerId) => inquiry(ofAccount(id)(Contacts.list));
const view = (id: CustomerId) => inquiry(ofAccount(id)(Handovers.view));
const inDays = (days: number) => inquiry(Effect.map(Office, ({ today }) => CalendarDate.addDays(today, days)));

/** The owner offers the account to a member, for a week unless a test says otherwise. */
const offer = Effect.fnUntraced(function* (
  { id, ownerId }: { readonly id: CustomerId; readonly ownerId: UserId },
  contactId: ContactId,
  values: Partial<HandoverOffer> = {},
) {
  const until = yield* inDays(7);
  const offering = Handovers.offer({ contactId, role: "everything", until, ...values });
  return yield* outcome(World.onAccount(id, offering).pipe(asUser(ownerId)));
});
const withdraw = ({ id, ownerId }: { readonly id: CustomerId; readonly ownerId: UserId }) =>
  outcome(World.onAccount(id, Handovers.withdraw).pipe(asUser(ownerId)));

const enter = (id: UserId) => operation(Sessions.begin({ _tag: "User", id }, ["password"])).pipe(asUser(id));
const accept = Effect.fnUntraced(function* (id: UserId, contactId: ContactId) {
  const session = yield* enter(id);
  return yield* outcome(operation(Joining.takeOver(id, session, contactId)).pipe(asUser(id)));
});
/** To what somebody can say yes. */
const waiting = (id: UserId) => Effect.map(inquiry(Joining.listOwn(id)), Array.map(Struct.pick(["id", "rights"])));

layer(services, { buildPerTest: true })("An account that is offered to a member", (test) => {
  test.effect("stays with its owner until that one accepts, and is theirs with everything about it then", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      yield* World.addPayMethod(ada.id);
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles, copies: ["invoice"] });
      assert.deepInclude(yield* view(ada.id), {
        owner: "Ada Lovelace",
        movesMails: true,
        payMethods: ["4242"],
        unpaid: [],
        offer: null,
      });

      assert.strictEqual(yield* offer(ada, contactId, { role: "billing" }), "done");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("AccountOffered"), 1);
      World.isWith((yield* view(ada.id)).offer ?? undefined, { contactId, role: "billing" });
      assert.strictEqual((yield* customer(ada.id)).ownerId, ada.ownerId);
      assert.deepStrictEqual(yield* waiting(userId), [{ id: contactId, rights: null }]);

      const session = yield* enter(userId);
      assert.strictEqual(yield* operation(Joining.takeOver(userId, session, contactId)).pipe(asUser(userId)), ada.id);
      World.isWith(yield* customer(ada.id), { ownerId: userId, email: charles });
      const at = Option.getOrThrow(yield* Sessions.customerOf(session, ""));
      assert.deepStrictEqual([at.id, at.as._tag], [ada.id, "Owner"]);
      // The one until then is one of its members, and their card is not there any more to be charged.
      const [former, ...others] = yield* membersOf(ada.id);
      assert.deepStrictEqual(others, []);
      World.isWith(former, { email: ada.email, state: "member", copies: [] });
      assert.deepStrictEqual(former?.rights?.permissions, sets.billing);
      assert.deepStrictEqual((yield* view(ada.id)).payMethods, []);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OwnerChanged"), 2);
      assert.deepStrictEqual(yield* waiting(userId), []);
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
    }),
  );

  test.effect("is theirs only once they have shown again who they are", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      yield* offer(ada, contactId);
      const headers = { cookie: cookieOf("customer", yield* enter(userId)) };
      // Somebody else may sit at their computer by now.
      yield* TestClock.adjust("11 minutes");
      const taking = (path: string) =>
        Effect.map(
          send(`/api/accounts/invitations/${contactId}/${path}`, { method: "POST", headers }),
          Struct.get("status"),
        );
      assert.deepStrictEqual([yield* taking("acceptance"), yield* taking("ownership")], [404, 403]);
      World.isWith(yield* customer(ada.id), { ownerId: ada.ownerId });
    }),
  );

  test.effect("is not theirs if they decline, which its owner reads", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      yield* offer(ada, contactId);
      const decline = operation(Joining.declineOwn(userId, contactId)).pipe(asUser(userId));
      assert.strictEqual(yield* outcome(decline), "done");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OfferDeclined"), 1);
      assert.isNull((yield* view(ada.id)).offer);
      assert.strictEqual((yield* customer(ada.id)).ownerId, ada.ownerId);
      // They are in it as before.
      World.isWith((yield* membersOf(ada.id))[0], { id: contactId, state: "member" });
      assert.strictEqual(yield* outcome(decline), "NotFound");
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
    }),
  );

  test.effect("is offered to nobody but a member who gets in now", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const { id: invited } = yield* invite(ada.id);
      assert.strictEqual(yield* offer(ada, invited), "contact_not_member");
      const { id: copied } = yield* World.onAccount(
        ada.id,
        Effect.map(Contacts.add({ ...contact, email: joan, rights: null }), (id) => ({ id })),
      );
      assert.strictEqual(yield* offer(ada, copied), "contact_not_member");
      const { id: elsewhere } = yield* addMember(grace.id, { email: Email.make("rose@example.org") });
      assert.strictEqual(yield* offer(ada, elsewhere), "NotFound");
      const { id: late } = yield* addMember(ada.id, {
        email: Email.make("mary@example.org"),
        rights: { ...World.rightsTo("support"), until: yield* inDays(-1) },
      });
      assert.strictEqual(yield* offer(ada, late), "contact_not_member");
      assert.deepStrictEqual((yield* view(ada.id)).members, []);
    }),
  );

  test.effect("says where its mails go then, but not with which other address somebody signs in", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      yield* addMember(ada.id, { email: charles });
      const { userId } = yield* addMember(ada.id, { email: joan });
      yield* operation(
        Writer.use((writer) =>
          writer
            .update(tables.users)
            .set({ email: Email.make("joan@elsewhere.example") })
            .where(eq(tables.users.id, userId)),
        ),
      );
      const { members } = yield* view(ada.id);
      assert.sameDeepMembers(Array.map(members, Struct.pick(["email", "isReachedThere"])), [
        { email: charles, isReachedThere: true },
        { email: joan, isReachedThere: false },
      ]);
    }),
  );

  test.effect("can be had by nobody else", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId } = yield* addMember(ada.id, { email: charles });
      const other = yield* addMember(ada.id, { email: joan });
      yield* offer(ada, contactId);
      assert.deepStrictEqual(yield* waiting(other.userId), []);
      assert.strictEqual(yield* accept(other.userId, contactId), "NotFound");
      assert.strictEqual(yield* accept(other.userId, other.id), "NotFound");
      assert.strictEqual(yield* accept(ada.ownerId, contactId), "NotFound");
      const declining = operation(Joining.declineOwn(other.userId, contactId)).pipe(asUser(other.userId));
      assert.strictEqual(yield* outcome(declining), "NotFound");
      assert.isNotNull((yield* view(ada.id)).offer);
    }),
  );

  test.effect("waits for them for thirty days at most, and until the day that its owner said", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      const offered = (days: number) => Effect.flatMap(inDays(days), (until) => offer(ada, contactId, { until }));
      assert.strictEqual(yield* offered(-1), "handover_day_out_of_reach");
      assert.strictEqual(yield* offered(31), "handover_day_out_of_reach");
      assert.strictEqual(yield* offered(30), "done");
      assert.strictEqual(yield* offered(2), "done");
      yield* TestClock.adjust("2 days");
      assert.strictEqual((yield* waiting(userId)).length, 1);
      yield* TestClock.adjust("1 day");
      assert.deepStrictEqual(yield* waiting(userId), []);
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
      assert.isNull((yield* view(ada.id)).offer);
      assert.strictEqual(yield* withdraw(ada), "NotFound");
      assert.strictEqual(yield* offered(0), "done");
      assert.strictEqual(yield* accept(userId, contactId), "done");
    }),
  );

  test.effect("is not theirs any more once its owner takes that back or offers it to somebody else", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const first = yield* addMember(ada.id, { email: charles });
      const second = yield* addMember(ada.id, { email: joan });
      yield* offer(ada, first.id);
      assert.strictEqual(yield* withdraw(ada), "done");
      assert.strictEqual(yield* accept(first.userId, first.id), "NotFound");
      yield* offer(ada, first.id);
      yield* offer(ada, second.id);
      assert.deepStrictEqual(yield* waiting(first.userId), []);
      assert.strictEqual(yield* accept(first.userId, first.id), "NotFound");
      assert.strictEqual(yield* accept(second.userId, second.id), "done");
    }),
  );

  test.effect("is taken back before somebody accepts, or accepted before, but not both", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      yield* offer(ada, contactId);
      const isWithdrawn = yield* Deferred.make<void>();
      const isAccepted = yield* Deferred.make<void>();
      const withdrawing = yield* World.onAccount(
        ada.id,
        Effect.gen(function* () {
          yield* Handovers.withdraw;
          yield* Deferred.succeed(isWithdrawn, undefined);
          yield* Deferred.await(isAccepted);
        }),
      ).pipe(asUser(ada.ownerId), Effect.forkChild);
      yield* Deferred.await(isWithdrawn);
      const accepting = yield* Effect.forkChild(accept(userId, contactId));
      // They have found the offer as it was, and wait for the account.
      yield* TestDatabase.blocked;
      yield* Deferred.succeed(isAccepted, undefined);
      yield* Fiber.join(withdrawing);
      assert.strictEqual(yield* Fiber.join(accepting), "NotFound");
      assert.strictEqual((yield* customer(ada.id)).ownerId, ada.ownerId);
    }),
  );

  test.effect("does not wait for somebody who was put out of it meanwhile, not even when they are let in again", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles, name: "Charles Babbage" });
      const edit = (values: Partial<typeof contact>) =>
        World.onAccount(ada.id, Contacts.editAll(contactId, { ...contact, ...values })).pipe(asUser(ada.ownerId));
      yield* offer(ada, contactId);
      yield* edit({ rights: null });
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
      yield* edit({});
      const session = yield* enter(userId);
      yield* operation(Joining.acceptOwn(userId, session, contactId)).pipe(asUser(userId));
      World.isWith(yield* customer(ada.id), { ownerId: ada.ownerId });
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");

      // Whose time is over does not get the whole of it either.
      yield* offer(ada, contactId);
      const rights = { ...World.rightsTo("support"), until: yield* inDays(1) };
      yield* edit({ rights });
      yield* TestClock.adjust("2 days");
      assert.deepStrictEqual(yield* waiting(userId), []);
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
    }),
  );

  test.effect("is not offered any more once it was merged with another one", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      yield* offer(ada, contactId);
      yield* operation(Merging.merge(ada.id, grace.id));
      // They are a member of the other one now, which nobody has offered them.
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
      assert.strictEqual((yield* customer(grace.id)).ownerId, grace.ownerId);

      // Nor does its own offer hold for what has come to it.
      const { id: more } = yield* World.addCustomer("Rose Dieng", { email: Email.make("rose@example.org") });
      yield* offer(grace, contactId);
      yield* operation(Merging.merge(more, grace.id));
      assert.strictEqual(yield* accept(userId, contactId), "NotFound");
      assert.strictEqual((yield* customer(grace.id)).ownerId, grace.ownerId);
    }),
  );

  test.effect("is not offered any more once staff gave it to somebody", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const first = yield* addMember(ada.id, { email: charles });
      const second = yield* addMember(ada.id, { email: joan });
      yield* offer(ada, first.id);
      yield* World.onAccount(ada.id, Handovers.giveNow(second.id));
      assert.strictEqual((yield* customer(ada.id)).ownerId, second.userId);
      assert.strictEqual(yield* accept(first.userId, first.id), "NotFound");
    }),
  );

  test.effect("has its owner until then take the place that their address had among its contacts", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const place = yield* addContact(ada.id, { email: ada.email, name: "Accounts", copies: ["invoice", "product"] });
      const { id: contactId } = yield* addMember(ada.id, { email: charles });
      assert.strictEqual(yield* outcome(World.onAccount(ada.id, Handovers.giveNow(contactId))), "done");
      const [former, ...others] = yield* membersOf(ada.id);
      assert.deepStrictEqual(others, []);
      World.isWith(former, { id: place.id, email: ada.email, name: "Ada Lovelace", state: "member" });
      assert.deepStrictEqual(former?.copies, ["invoice", "product"]);
    }),
  );

  test.effect(
    "says in its log that invoices are written to its customer again, as whoever they were written to owns it now",
    () =>
      Effect.gen(function* () {
        const ada = yield* World.addCustomer();
        const { address } = World.registrant;
        const payers = yield* Effect.forEach([charles, joan], (email) => addMember(ada.id, { email, address }));
        const changes = Database.use(({ read }) =>
          Effect.map(read.query.activities.findMany({ where: { customerId: ada.id }, orderBy: { id: "asc" } }), (all) =>
            Array.flatMap(all, ({ activity }) => (activity._tag === "PayerChanged" ? [activity.payer] : [])),
          ),
        );
        const [first, second] = payers;
        assert(first !== undefined && second !== undefined);
        // One of them leaves, and the other takes the account.
        yield* World.onAccount(ada.id, Contacts.choosePayer(first.id));
        yield* operation(Users.leave(first.userId, ada.id)).pipe(asUser(first.userId, first.id));
        assert.isNull((yield* customer(ada.id)).payerId);
        assert.deepStrictEqual(yield* changes, ["Charles Babbage", null]);
        yield* World.onAccount(ada.id, Contacts.choosePayer(second.id));
        yield* World.onAccount(ada.id, Handovers.giveNow(second.id));
        assert.isNull((yield* customer(ada.id)).payerId);
        assert.deepStrictEqual(yield* changes, ["Charles Babbage", null, "Charles Babbage", null]);
      }),
  );

  test.effect("can only be had by whoever has shown that their address is theirs", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id: contactId, userId } = yield* addMember(ada.id, { email: charles });
      yield* offer(ada, contactId);
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.users).set({ verifiedAt: null }).where(eq(tables.users.id, userId)),
        ),
      );
      assert.strictEqual(yield* accept(userId, contactId), "email_not_verified");
      assert.strictEqual((yield* customer(ada.id)).ownerId, ada.ownerId);
    }),
  );
});
