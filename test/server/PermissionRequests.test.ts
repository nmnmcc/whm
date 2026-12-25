/** What members ask for who may not do something in an account, who lets them, and for how long that lasts. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Layer, Option, Schema, Struct } from "effect";
import { HttpServer } from "effect/http";
import { TestClock } from "effect/testing";

import { type AnsweredRequest, type PermissionRequest, sets } from "#domain/ContactRights";
import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import type { ContactPermission } from "#domain/Vocabulary";
import { Actor, system } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import * as Handovers from "#server/Handovers";
import { Backend } from "#server/http/Backend";
import { inquiry, ofAccount, operation } from "#server/Operation";
import * as PermissionRequests from "#server/PermissionRequests";
import * as Sessions from "#server/Sessions";

import { cookieOf, send } from "../support/calls.ts";
import { addMember } from "../support/desk.ts";
import { charles } from "../support/joining.ts";
import * as World from "../support/world.ts";

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

interface Member {
  readonly id: ContactId;
  readonly userId: UserId;
}
const asMember = ({ id, userId }: Member) =>
  Effect.provideService(Actor, { _tag: "User", id: userId, contactId: id, ip: "198.51.100.7" });
const asOwner = (id: UserId) => Effect.provideService(Actor, { _tag: "User", id, contactId: null, ip: "198.51.100.7" });

/** An account with a member who may only look, and who comes in. */
const looking = Effect.gen(function* () {
  const ada = yield* World.addCustomer();
  const member = yield* addMember(ada.id, { email: charles, rights: World.rightsTo(...sets.look) });
  const session = yield* operation(Sessions.begin({ _tag: "User", id: member.userId }, ["password"]));
  /** What they may do there now, as the pages ask it. */
  const may = Effect.map(Sessions.customerOf(session, ""), (found) => Option.getOrThrow(found).permissions);
  return { ada, member, may };
});

const billing: PermissionRequest = { permissions: ["billing"], time: "day", note: "What did the move cost?" };
const ask = (account: CustomerId, member: Member, request: Partial<PermissionRequest> = {}) =>
  outcome(World.onAccount(account, PermissionRequests.ask({ ...billing, ...request })).pipe(asMember(member)));
/** How the member stands on the page of all of them. */
const standing = (account: CustomerId) =>
  Effect.map(inquiry(ofAccount(account)(Contacts.members)), ({ others }) => {
    const { grants, request, rights } = Option.getOrThrow(Array.head(others));
    return { rights: rights.permissions, grants: Array.map(grants, Struct.get("permission")), request };
  });
/** The request of a member as that page shows it now to whoever may answer all of them, which is what its buttons answer. */
const shown = (account: CustomerId, id: ContactId) =>
  inquiry(ofAccount(account)(Contacts.members)).pipe(
    Effect.provideService(Actor, system),
    Effect.map(({ others }) => ({
      askedAt: Array.findFirst(others, (other) => other.id === id).pipe(
        Option.flatMapNullishOr(({ request }) => request?.askedAt),
        Option.getOrElse(() => DateTime.makeUnsafe(0)),
      ),
    })),
  );
const grant = (account: CustomerId, id: ContactId) =>
  Effect.flatMap(shown(account, id), (seen) => World.onAccount(account, PermissionRequests.grant(id, seen)));
const decline = (account: CustomerId, id: ContactId) =>
  Effect.flatMap(shown(account, id), (seen) => World.onAccount(account, PermissionRequests.decline(id, seen)));

layer(World.layer, { buildPerTest: true })("A member who may not do something", (test) => {
  test.effect("asks for it, and may do it for as long as they asked once the owner lets them", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      assert.strictEqual(yield* ask(ada.id, member), "done");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PermissionsRequested"), 1);
      assert.deepStrictEqual(yield* may, sets.look, "to ask is not to have");
      World.isWith((yield* standing(ada.id)).request ?? undefined, billing);
      const seen = yield* inquiry(ofAccount(ada.id)(PermissionRequests.own)).pipe(asMember(member));
      assert.strictEqual(seen.owner, "Ada Lovelace");
      World.isWith(seen.request ?? undefined, billing);

      assert.strictEqual(yield* outcome(grant(ada.id, member.id).pipe(asOwner(ada.ownerId))), "done");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PermissionsGranted"), 1);
      assert.sameMembers([...(yield* may)], [...sets.look, "billing"]);
      assert.deepStrictEqual(yield* standing(ada.id), {
        rights: [...sets.look],
        grants: ["billing"],
        request: null,
      });
      assert.strictEqual(yield* outcome(grant(ada.id, member.id)), "NotFound", "it is answered once");

      yield* TestClock.adjust("23 hours");
      assert.include(yield* may, "billing");
      yield* TestClock.adjust("2 hours");
      assert.deepStrictEqual(yield* may, sets.look);
      assert.deepStrictEqual((yield* standing(ada.id)).grants, []);
    }),
  );

  test.effect("has it from then on if they asked for that", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      yield* ask(ada.id, member, { permissions: ["domains.change"], time: "always" });
      yield* grant(ada.id, member.id);
      assert.sameMembers([...(yield* may)], [...sets.look, "domains.change"]);
      yield* TestClock.adjust("60 days");
      assert.sameMembers([...(yield* standing(ada.id)).rights], [...sets.look, "domains.change"]);
    }),
  );

  test.effect("keeps what they have if it is declined, or if nobody answers for a week", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      yield* ask(ada.id, member);
      yield* decline(ada.id, member.id);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("PermissionsDeclined"), 1);
      assert.isNull((yield* standing(ada.id)).request);

      yield* ask(ada.id, member);
      yield* TestClock.adjust("8 days");
      assert.isNull((yield* standing(ada.id)).request);
      assert.strictEqual(yield* outcome(grant(ada.id, member.id)), "NotFound");
      assert.deepStrictEqual((yield* standing(ada.id)).grants, []);
      assert.strictEqual(yield* World.mailsOf("PermissionsGranted"), 0);
    }),
  );

  test.effect("has the later end of two that are the same, and none once the owner ends them", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      for (const time of ["week", "day"] as const) {
        yield* ask(ada.id, member, { time });
        yield* grant(ada.id, member.id);
      }
      yield* TestClock.adjust("3 days");
      assert.include(yield* may, "billing");
      yield* World.onAccount(ada.id, PermissionRequests.end(member.id));
      assert.deepStrictEqual(yield* may, sets.look);
      assert.strictEqual(yield* outcome(World.onAccount(ada.id, PermissionRequests.end(member.id))), "NotFound");
    }),
  );

  test.effect("still asks for the first thing when they ask for another", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      yield* ask(ada.id, member);
      yield* ask(ada.id, member, { permissions: ["orders"], time: "week" });
      World.isWith((yield* standing(ada.id)).request ?? undefined, {
        permissions: ["billing", "orders"],
        time: "week",
      });
      // What nobody has answered in time is not asked for again with something else.
      yield* TestClock.adjust("8 days");
      yield* ask(ada.id, member, { permissions: ["quotes"] });
      World.isWith((yield* standing(ada.id)).request ?? undefined, { permissions: ["quotes"] });
    }),
  );

  test.effect("writes no more than a few mails a day with that", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      const tries = yield* Effect.replicateEffect(ask(ada.id, member), 6);
      assert.deepStrictEqual(Array.dedupe(tries), ["done", "TooMany"]);
      assert.strictEqual(Array.lastNonEmpty(["", ...tries]), "TooMany");
    }),
  );

  test.effect("asks for nothing about the whole account if they get to one website only", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const rights = { ...World.rightsTo(...sets.look), website: HostName.make("shop.example") };
      const member = yield* addMember(ada.id, { email: charles, rights });
      assert.strictEqual(yield* ask(ada.id, member), "permission_beyond_website");
      assert.strictEqual(yield* ask(ada.id, member, { permissions: ["services.access"] }), "done");
    }),
  );
});

const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));

layer(services, { buildPerTest: true })("Whoever answers what a member asks for", (test) => {
  test.effect("lets nobody do more than they may themselves, and never themselves", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      const joan = yield* addMember(ada.id, {
        email: Email.make("joan@example.org"),
        rights: World.rightsTo("contacts", ...sets.look),
      });
      yield* ask(ada.id, member);
      assert.strictEqual(yield* outcome(grant(ada.id, member.id).pipe(asMember(joan))), "permission_not_yours");
      yield* decline(ada.id, member.id).pipe(asMember(joan));
      yield* ask(ada.id, member, { permissions: ["services"] });
      assert.strictEqual(yield* outcome(grant(ada.id, member.id).pipe(asMember(joan))), "done");

      yield* ask(ada.id, joan, { permissions: ["contacts"] });
      assert.strictEqual(yield* outcome(grant(ada.id, joan.id).pipe(asMember(joan))), "rights_of_oneself");
      // What somebody has only for a while they do not hand on.
      yield* ask(ada.id, joan);
      yield* grant(ada.id, joan.id).pipe(asOwner(ada.ownerId));
      yield* ask(ada.id, member);
      assert.strictEqual(yield* outcome(grant(ada.id, member.id).pipe(asMember(joan))), "permission_not_yours");
    }),
  );

  test.effect("allows what they have seen, and not what the member asks for after that", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      yield* ask(ada.id, member);
      const seen = yield* shown(ada.id, member.id);
      yield* TestClock.adjust("1 minute");
      yield* ask(ada.id, member, { permissions: ["contacts", "profile"], time: "always" });
      const allowing = World.onAccount(ada.id, PermissionRequests.grant(member.id, seen));
      assert.strictEqual(yield* outcome(allowing).pipe(asOwner(ada.ownerId)), "NotFound");
      assert.deepStrictEqual(yield* may, sets.look);

      // Whoever declines says the same, as the address of the call.
      const owner = yield* operation(Sessions.begin({ _tag: "User", id: ada.ownerId }, ["password"]));
      const declining = ({ askedAt }: AnsweredRequest) =>
        Effect.map(
          send(
            `/api/account/members/${member.id}/request?${new URLSearchParams({ askedAt: DateTime.formatIso(askedAt) })}`,
            {
              method: "DELETE",
              headers: { cookie: cookieOf("customer", owner) },
            },
          ),
          ({ status }) => status,
        );
      assert.strictEqual(yield* declining(seen), 404);
      World.isWith((yield* standing(ada.id)).request ?? undefined, { time: "always" });
      assert.strictEqual(yield* declining(yield* shown(ada.id, member.id)), 204);
      assert.isNull((yield* standing(ada.id)).request);
    }),
  );

  test.effect("has no say about a member who may do more for a while than they may themselves", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      const joan = yield* addMember(ada.id, {
        email: Email.make("joan@example.org"),
        rights: World.rightsTo("contacts", ...sets.look),
      });
      yield* ask(ada.id, member);
      yield* grant(ada.id, member.id).pipe(asOwner(ada.ownerId));
      const tried = [
        PermissionRequests.end(member.id),
        Contacts.editRights(member.id, World.rightsTo("support")),
        Contacts.remove(member.id),
      ];
      assert.deepStrictEqual(
        yield* Effect.forEach(tried, (each) => outcome(World.onAccount(ada.id, each)).pipe(asMember(joan))),
        ["permission_not_yours", "permission_not_yours", "permission_not_yours"],
      );
      assert.include(yield* may, "billing");
    }),
  );

  test.effect("reads what a member asks for and why only if they can answer it, and whether they can allow it", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      const adding = (name: string, ...permissions: ReadonlyArray<ContactPermission>) =>
        addMember(ada.id, { email: Email.make(`${name}@example.org`), rights: World.rightsTo(...permissions) });
      const joan = yield* adding("joan", "contacts", ...sets.look);
      const kim = yield* adding("kim", "contacts", "billing");
      yield* ask(ada.id, member);
      /** The request as the list of members tells it to somebody. */
      const told = Effect.map(
        inquiry(ofAccount(ada.id)(Contacts.members)),
        ({ others }) => Option.getOrThrow(Array.findFirst(others, ({ id }) => id === member.id)).request,
      );
      World.isWith((yield* told.pipe(asOwner(ada.ownerId))) ?? undefined, { ...billing, isAllowable: true });
      // She may change what he may do, but has no invoices to show him.
      World.isWith((yield* told.pipe(asMember(joan))) ?? undefined, { ...billing, isAllowable: false });
      // Who sees neither services nor domains has no say about somebody who does.
      assert.isNull(yield* told.pipe(asMember(kim)));
    }),
  );

  test.effect("finds no member of another account, and nobody asks who is none", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      const mallory = yield* World.addCustomer("Mallory");
      yield* ask(ada.id, member);
      assert.strictEqual(yield* outcome(grant(mallory.id, member.id).pipe(asOwner(mallory.ownerId))), "NotFound");
      const own = World.onAccount(ada.id, PermissionRequests.ask(billing)).pipe(asOwner(ada.ownerId));
      assert.strictEqual(yield* outcome(own), "NotFound");
    }),
  );

  test.effect("says all of it who says what somebody may do from then on", () =>
    Effect.gen(function* () {
      const { ada, may, member } = yield* looking;
      yield* ask(ada.id, member);
      yield* grant(ada.id, member.id);
      yield* ask(ada.id, member, { permissions: ["orders"] });
      yield* World.onAccount(ada.id, Contacts.editRights(member.id, World.rightsTo("support")));
      assert.deepStrictEqual(yield* may, ["support"]);
      assert.isNull((yield* standing(ada.id)).request);
    }),
  );

  test.effect("gives them the whole account in the end, with which nothing of it is left", () =>
    Effect.gen(function* () {
      const { ada, member } = yield* looking;
      yield* ask(ada.id, member);
      yield* grant(ada.id, member.id);
      yield* ask(ada.id, member, { permissions: ["orders"] });
      assert.strictEqual(yield* outcome(World.onAccount(ada.id, Handovers.giveNow(member.id))), "done");
    }),
  );
});
