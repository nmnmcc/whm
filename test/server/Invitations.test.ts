/** How somebody comes into an account of somebody else, and what others can do with the link of the mail. */
import { assert, layer } from "@effect/vitest";
import { Array, Deferred, Effect, Fiber, Option, Redacted, Ref, Schema, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import { Email, HostName } from "#domain/Text";
import { Actor, type ActorKind } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import * as Credentials from "#server/Credentials";
import { Database } from "#server/database/Database";
import * as Entrance from "#server/Entrance";
import * as Erasure from "#server/Erasure";
import * as Invitations from "#server/Invitations";
import * as Joining from "#server/Joining";
import * as MailDomains from "#server/MailDomains";
import * as Merging from "#server/Merging";
import { inquiry, known, ofAccount, Office, operation } from "#server/Operation";
import * as SecondSteps from "#server/SecondSteps";
import * as Sessions from "#server/Sessions";
import * as Users from "#server/Users";

import * as TestDatabase from "../support/database.ts";
import * as Desk from "../support/desk.ts";
import * as Device from "../support/device.ts";
import { charles, contact, follow, invite, password } from "../support/joining.ts";
import * as World from "../support/world.ts";

const ip = "198.51.100.7";
const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
const asGuest = as({ _tag: "Guest", ip });
const asUser = (id: UserId, contactId: ContactId | null = null) => as({ _tag: "User", id, contactId, ip });

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

/** In which account the holder of a session is, and as what. */
const place = (token: Redacted.Redacted) =>
  Effect.map(
    Sessions.customerOf(token, ""),
    Option.match({ onNone: () => null, onSome: ({ as: who, id, permissions }) => ({ id, as: who._tag, permissions }) }),
  );

const userWith = (email: Email) => Database.use(({ read }) => known(read.query.users.findFirst({ where: { email } })));
const contactsOf = (id: CustomerId) => inquiry(ofAccount(id)(Contacts.list));
const view = (link: Redacted.Redacted) => inquiry(Invitations.view(link));
/** What somebody with the link sees of it. */
const seen = (link: Redacted.Redacted) => Effect.flatMap(view(link), Effect.fromNullishOr);
const enter = (id: UserId) => operation(Sessions.begin({ _tag: "User", id }, ["password"])).pipe(asUser(id));
const accept = (id: UserId, session: Redacted.Redacted, link: Redacted.Redacted) =>
  outcome(operation(Joining.accept(id, session, link)).pipe(asUser(id)));
const own = (id: UserId) => inquiry(Joining.listOwn(id));
const acceptOwn = (id: UserId, session: Redacted.Redacted, contactId: ContactId) =>
  outcome(operation(Joining.acceptOwn(id, session, contactId)).pipe(asUser(id)));
const declineOwn = (id: UserId, contactId: ContactId) =>
  outcome(operation(Joining.declineOwn(id, contactId)).pipe(asUser(id)));

layer(World.layer, { buildPerTest: true })("An invitation", (test) => {
  test.effect("lets somebody new in, who does what they are let do", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id, link } = yield* invite(customerId);
      World.isWith(yield* seen(link), {
        _tag: "Open",
        account: "Ada Lovelace",
        owner: "Ada Lovelace",
        inviter: null,
        rights: World.rightsTo("billing"),
        email: charles,
        isKnown: false,
      });
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "invited");

      const { codes, token } = yield* follow(link).pipe(asGuest);
      assert.deepStrictEqual(codes, []);
      assert.deepStrictEqual(yield* place(token), { id: customerId, as: "Contact", permissions: ["billing"] });
      assert.isNotNull((yield* userWith(charles)).verifiedAt);
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "member");
      assert.isNull(yield* view(link));
      assert.strictEqual(yield* outcome(follow(link).pipe(asGuest)), "link_expired");

      const { id: stranger } = yield* World.addCustomer("Mallory");
      assert.strictEqual(yield* outcome(World.onAccount(stranger, Contacts.remove(id))), "NotFound");

      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: World.rightsTo("support") }));
      assert.deepStrictEqual((yield* place(token))?.permissions, ["support"]);
      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: null }));
      assert.isNull(yield* place(token));
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "copies");
      // They are still someone who can sign in, and find no account there.
      assert.isNull(yield* place(yield* World.entered("customer", { email: charles, password }).pipe(asGuest)));
    }),
  );

  test.effect("is accepted with a passkey, which comes with codes for the day on which it is lost", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { link } = yield* invite(customerId);
      const begun = yield* operation(Joining.begin(link));
      const passkey = Device.make("laptop").create(yield* inquiry(SecondSteps.proposeFirstPasskey(begun)));
      const profile = { name: "Charles Babbage", language: "fr", token: link } as const;
      const { codes, token } = yield* Joining.answer(begun, { ...profile, key: { passkey } });
      assert.isAbove(codes.length, 5);
      assert.strictEqual((yield* place(token))?.id, customerId);
      assert.isNull((yield* userWith(charles)).passwordHash);
    }).pipe(asGuest),
  );

  test.effect("is accepted with another address once a code has shown that it is theirs", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { link } = yield* invite(customerId);
      const home = Email.make("babbage@example.net");
      const profile = { name: "Charles Babbage", language: "fr", token: link, key: { password } } as const;
      // The link says nothing about any other address, and is worth nothing without a browser that has shown one.
      assert.strictEqual(yield* outcome(Joining.answer(Redacted.make("made-up"), profile)), "sign_in_expired");
      const asked = yield* Entrance.requestAccountCode({ email: home, language: "fr" });
      assert.strictEqual(yield* outcome(Joining.answer(asked, profile)), "sign_in_expired");

      const { token } = yield* Joining.answer(yield* World.introduced(home), profile);
      assert.strictEqual((yield* place(token))?.id, customerId);
      const { read } = yield* Database;
      assert.isUndefined(yield* read.query.users.findFirst({ where: { email: charles } }));
      assert.isNotNull((yield* userWith(home)).verifiedAt);
    }).pipe(asGuest),
  );

  test.effect("cannot be answered with what a browser has begun a second time", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Grace Hopper");
      const { link } = yield* invite(customerId);
      const { link: second } = yield* invite(other);
      const begun = yield* operation(Joining.begin(link));
      const profile = { name: "Charles Babbage", language: "fr", key: { password } } as const;
      yield* Joining.answer(begun, { ...profile, token: link });
      assert.strictEqual(yield* outcome(Joining.answer(begun, { ...profile, token: second })), "sign_in_expired");
    }).pipe(asGuest),
  );

  test.effect("needs somebody whose address is theirs, unless it is the one that was invited", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      // Whoever reads the mails there gets in wherever this person does, and may be somebody else.
      const home = Email.make("babbage@example.net");
      const { ownerId } = yield* World.addCustomer("Charles Babbage", { email: home, isProven: false });
      const token = yield* enter(ownerId);
      const { link } = yield* invite(customerId);
      assert.strictEqual(yield* accept(ownerId, token, link), "email_not_verified");
      yield* operation(Credentials.prove({ _tag: "User", id: ownerId }, home, token));
      assert.strictEqual(yield* accept(ownerId, token, link), "done");
      assert.strictEqual((yield* place(token))?.id, customerId);

      const grace = yield* World.addCustomer("Grace Hopper", { email: charles, isProven: false });
      const session = yield* enter(grace.ownerId);
      const { id: third } = yield* World.addCustomer("Joan Clarke");
      const { link: second } = yield* invite(third);
      // Without the link, that they typed the address says nothing.
      assert.deepStrictEqual(yield* own(grace.ownerId), []);
      assert.strictEqual(yield* accept(grace.ownerId, session, second), "done");
      assert.isNotNull((yield* userWith(charles)).verifiedAt);
      assert.strictEqual((yield* place(session))?.id, third);
    }),
  );

  test.effect("makes nobody a second person with the same address, and says so to whoever has the link", () =>
    Effect.gen(function* () {
      const { email, ownerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Mallory");
      const { link } = yield* invite(other, { email });
      World.isWith(yield* seen(link), { isKnown: true });
      assert.strictEqual(yield* outcome(follow(link).pipe(asGuest)), "users_email_taken");
      // Nothing of it is left, and the link still works.
      assert.strictEqual(yield* accept(ownerId, yield* enter(ownerId), link), "done");
    }),
  );

  test.effect("has people say themselves what they are called if whoever invites them has not", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const nameless = { name: null, language: "en" } as const;
      const said = Effect.map(contactsOf(customerId), Array.map(Struct.pick(["name", "language"])));
      const { id, link } = yield* invite(customerId, nameless);
      assert.deepStrictEqual(yield* said, [{ name: null, language: "en" }]);
      World.isWith(yield* seen(link), { name: null });
      yield* follow(link, { name: "Charles B." }).pipe(asGuest);
      assert.deepStrictEqual(yield* said, [{ name: "Charles B.", language: "fr" }]);
      // Whoever takes the name away again finds the one that the person says.
      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, ...nameless }));
      assert.deepStrictEqual(yield* said, [{ name: "Charles B.", language: "fr" }]);

      const { ownerId } = yield* World.addCustomer("Grace Hopper");
      const second = yield* invite(customerId, { ...nameless, email: Email.make("grace@example.org") });
      assert.strictEqual(yield* accept(ownerId, yield* enter(ownerId), second.link), "done");
      assert.deepStrictEqual(yield* said, [
        { name: "Charles B.", language: "fr" },
        { name: "Grace Hopper", language: "en" },
      ]);
    }),
  );

  test.effect("is looked at and followed only so often by one visitor, signed in or not", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { link } = yield* invite(customerId);
      const grace = yield* World.addCustomer("Grace Hopper");
      const session = yield* enter(grace.ownerId);
      const made = Redacted.make("made-up");
      const tries = [
        outcome(view(link).pipe(asGuest)),
        outcome(view(made).pipe(asGuest)),
        accept(grace.ownerId, session, made),
      ];
      const ends = yield* Effect.forEach(Array.range(1, 8), () => Effect.all(tries));
      assert.include(Array.flatten(ends), "TooMany");
      assert.strictEqual(yield* outcome(view(link).pipe(asGuest)), "TooMany");
      assert.strictEqual(yield* accept(grace.ownerId, session, link), "TooMany");
    }),
  );

  test.effect("makes nobody new at a mail domain that the operator turns away", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { link } = yield* invite(customerId);
      yield* operation(MailDomains.add({ domain: HostName.make("example.org") }));
      assert.strictEqual(yield* outcome(follow(link).pipe(asGuest)), "email_domain_refused");
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "invited");
    }),
  );

  test.effect("works only once, whoever is faster", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const joan = yield* World.addCustomer("Joan Clarke");
      const { link } = yield* invite(customerId);
      const race = ({ ownerId: id }: typeof grace) =>
        Effect.gen(function* () {
          const session = yield* enter(id);
          const ended = yield* accept(id, session, link);
          return { ended, at: (yield* place(session))?.id };
        });
      const both = yield* Effect.all([race(grace), race(joan)], { concurrency: 2 });
      assert.sameMembers(Array.map(both, Struct.get("ended")), ["done", "link_expired"]);
      // Whoever was let in goes on there, and the other stays where they were.
      assert.strictEqual(Array.filter(both, ({ at }) => at === customerId).length, 1);
    }),
  );

  test.effect("is accepted or declined, but not both at the same time", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const { link } = yield* invite(customerId);
      const session = yield* enter(grace.ownerId);
      const both = yield* Effect.all(
        [accept(grace.ownerId, session, link), outcome(operation(Joining.decline(link)).pipe(asGuest))],
        { concurrency: 2 },
      );
      assert.sameMembers(both, ["done", "link_expired"]);
    }),
  );

  test.effect("lets nobody in who follows it while another address is written down", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const mallory = yield* World.addCustomer("Mallory");
      const session = yield* enter(mallory.ownerId);
      // It went to the wrong person.
      const { id, link } = yield* invite(customerId, { email: Email.make("mallory@example.org") });
      const isWritten = yield* Deferred.make<void>();
      const isFollowed = yield* Deferred.make<void>();
      const correcting = yield* World.onAccount(
        customerId,
        Effect.gen(function* () {
          yield* Contacts.editAll(id, contact);
          yield* Deferred.succeed(isWritten, undefined);
          yield* Deferred.await(isFollowed);
        }),
      ).pipe(Effect.forkChild);
      yield* Deferred.await(isWritten);
      const following = yield* Effect.forkChild(accept(mallory.ownerId, session, link));
      // It has found the link as it was, and waits for the account.
      yield* TestDatabase.blocked;
      yield* Deferred.succeed(isFollowed, undefined);
      yield* Fiber.join(correcting);
      assert.strictEqual(yield* Fiber.join(following), "link_expired");
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "invited");
      World.isWith(yield* seen(yield* World.lastLink), { _tag: "Open", email: charles });
    }),
  );

  test.effect("is over once its account takes in the one of whoever was invited", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper", { email: charles });
      const { link } = yield* invite(customerId);
      yield* operation(Merging.merge(grace.id, customerId));
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "member");
      assert.isNull(yield* view(link));
    }),
  );

  test.effect("brings nobody into an account twice, nor its owner", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const member = yield* Desk.addMember(customerId, {});
      const { link } = yield* invite(customerId);
      assert.strictEqual(yield* accept(ownerId, yield* enter(ownerId), link), "contacts_user_once");
      assert.strictEqual(yield* accept(member.userId, yield* enter(member.userId), link), "contacts_user_once");
    }),
  );

  test.effect("lasts a week, as long as it stands, and not longer than what it is for", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id, link: late } = yield* invite(customerId);
      yield* TestClock.adjust("8 days");
      assert.strictEqual(yield* outcome(follow(late).pipe(asGuest)), "link_expired");
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "missed");

      yield* World.onAccount(customerId, Contacts.inviteAgain(id));
      const second = yield* World.lastLink;
      yield* World.onAccount(customerId, Contacts.inviteAgain(id));
      const third = yield* World.lastLink;
      assert.isNull(yield* view(second));
      World.isWith(yield* seen(third), { _tag: "Open" });

      const { today: until } = yield* inquiry(Office);
      yield* World.onAccount(customerId, Contacts.editRights(id, { ...World.rightsTo("billing"), until }));
      yield* TestClock.adjust("2 days");
      World.isWith(yield* seen(third), { _tag: "Over" });

      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: null }));
      assert.strictEqual(yield* outcome(follow(third).pipe(asGuest)), "link_expired");
      assert.strictEqual(yield* outcome(World.onAccount(customerId, Contacts.inviteAgain(id))), "invitation_not_open");

      yield* World.onAccount(customerId, Contacts.editAll(id, contact));
      const fourth = yield* World.lastLink;
      yield* World.onAccount(customerId, Erasure.close());
      assert.strictEqual(yield* outcome(follow(fourth).pipe(asGuest)), "link_expired");
      assert.isNull(yield* view(fourth));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Whoever sent an invitation", (test) => {
  /** Who is to get the mails of a kind about an invitation that wait. */
  const toldOf = Effect.fnUntraced(function* (kind: "InvitationDeclined" | "InvitationWanted") {
    const { waiting } = yield* World.Outside;
    return Array.flatMap(yield* Ref.get(waiting), ({ job }) =>
      job._tag === "Mail" && job.message._tag === kind && job.recipient._tag === "Person"
        ? [job.recipient.person.id]
        : [],
    );
  });

  test.effect("hears that it was declined, and finds nobody in the account who did not want to be there", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const nameless = yield* invite(customerId, { name: null });
      yield* operation(Joining.decline(nameless.link)).pipe(asGuest);
      assert.deepStrictEqual(yield* contactsOf(customerId), []);
      assert.isNull(yield* view(nameless.link));
      assert.strictEqual(yield* outcome(operation(Joining.decline(nameless.link)).pipe(asGuest)), "link_expired");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvitationDeclined"), 1);

      // Whoever got mails before goes on getting them.
      const copied = yield* Desk.addContact(customerId, { email: charles, copies: ["invoice"] });
      const { rights } = contact;
      assert(rights !== null);
      yield* World.onAccount(customerId, Contacts.invite({ email: charles, language: "en", rights }));
      yield* operation(Joining.decline(yield* World.lastLink)).pipe(asGuest);
      World.isWith((yield* contactsOf(customerId))[0], { id: copied.id, state: "copies", copies: ["invoice"] });
    }),
  );

  test.effect("is asked for a new one by whoever came too late, once for each, and only then", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { link } = yield* invite(customerId);
      const ask = outcome(operation(Invitations.askAnew(link)).pipe(asGuest));
      assert.strictEqual(yield* ask, "NotFound");
      yield* TestClock.adjust("8 days");
      const over = yield* seen(link);
      assert.deepStrictEqual(Struct.keys(over), ["_tag", "sentAt", "expiresAt", "isAsked"]);
      World.isWith(over, { isAsked: false });
      assert.strictEqual(yield* ask, "done");
      assert.strictEqual(yield* ask, "done");
      World.isWith(yield* seen(link), { isAsked: true });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("InvitationWanted"), 1);
    }),
  );

  test.effect("backs it only as long as they could send it, and the owner hears of whoever wants another one", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const kim = yield* Desk.addMember(customerId, { rights: World.rightsTo("billing", "contacts") });
      const inviting = (email: string) =>
        World.onAccount(
          customerId,
          Contacts.invite({ email: Email.make(email), language: "en", rights: World.rightsTo("billing") }),
        ).pipe(asUser(kim.userId, kim.id));
      yield* inviting("one@example.org");
      const first = yield* World.lastLink;
      World.isWith(yield* seen(first), { owner: "Ada Lovelace", inviter: "Charles Babbage" });
      yield* operation(Joining.decline(first)).pipe(asGuest);
      assert.deepStrictEqual(yield* toldOf("InvitationDeclined"), [kim.userId]);

      // Whoever may no more say who gets in has nobody come in either, to an address that may be their own.
      yield* inviting("two@example.org");
      const second = yield* World.lastLink;
      const invited = Effect.map(
        contactsOf(customerId),
        Array.findFirst(({ email }) => email === "two@example.org"),
      );
      assert.strictEqual(Option.getOrThrow(yield* invited).state, "invited");
      yield* World.onAccount(customerId, Contacts.editRights(kim.id, World.rightsTo("billing")));
      World.isWith(yield* seen(second), { _tag: "Over" });
      assert.strictEqual(Option.getOrThrow(yield* invited).state, "missed");
      assert.strictEqual(yield* outcome(follow(second).pipe(asGuest)), "link_expired");
      assert.strictEqual(yield* outcome(operation(Joining.decline(second)).pipe(asGuest)), "link_expired");
      yield* operation(Invitations.askAnew(second)).pipe(asGuest);
      assert.deepStrictEqual(yield* toldOf("InvitationWanted"), [ownerId]);

      yield* World.onAccount(customerId, Contacts.editRights(kim.id, World.rightsTo("billing", "contacts")));
      World.isWith(yield* seen(second), { _tag: "Open" });
      yield* World.onAccount(customerId, Contacts.remove(kim.id));
      World.isWith(yield* seen(second), { _tag: "Over" });
      // It is not one of staff once nobody knows any more who sent it.
      yield* operation(Users.remove(kim.userId));
      assert.isNull(yield* view(second));
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Whoever is signed in", (test) => {
  test.effect("finds the invitations to their address without the mail, and accepts or declines them", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Joan Clarke");
      const grace = yield* World.addCustomer("Grace Hopper", { email: charles });
      const session = yield* enter(grace.ownerId);
      const { id: first } = yield* invite(customerId);
      const { id: second } = yield* invite(other);
      assert.sameMembers(Array.map(yield* own(grace.ownerId), Struct.get("account")), ["Ada Lovelace", "Joan Clarke"]);

      const mallory = yield* World.addCustomer("Mallory");
      const theirs = yield* enter(mallory.ownerId);
      assert.deepStrictEqual(yield* own(mallory.ownerId), []);
      assert.strictEqual(yield* acceptOwn(mallory.ownerId, theirs, first), "NotFound");
      assert.strictEqual(yield* declineOwn(mallory.ownerId, first), "NotFound");

      assert.strictEqual(yield* acceptOwn(grace.ownerId, session, first), "done");
      assert.strictEqual((yield* place(session))?.id, customerId);
      assert.strictEqual(yield* declineOwn(grace.ownerId, second), "done");
      assert.deepStrictEqual(yield* own(grace.ownerId), []);
      assert.strictEqual((yield* contactsOf(other))[0]?.state, "copies");

      // Staff see them in the account that they have come into, and not in the other one.
      const { accounts } = yield* inquiry(Users.view(grace.ownerId));
      const joined = Array.findFirst(accounts, ({ id }) => id === customerId);
      assert.sameMembers(Array.map(accounts, Struct.get("id")), [grace.id, customerId]);
      World.isWith(Option.getOrUndefined(joined), { isOwner: false, rights: contact.rights });
      assert.isNotNull(Option.getOrThrow(joined).lastEnteredAt);
    }),
  );

  test.effect("finds none that is over, that is for an account in which they are, or for one that is closed", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer("Ada Lovelace", { email: Email.make("ada@example.com") });
      yield* World.addCustomer("Grace Hopper", { email: charles });
      const { id: userId } = yield* userWith(charles);
      yield* invite(ada.id, { email: Email.make("ada@example.com") });
      assert.deepStrictEqual(yield* own(ada.ownerId), []);
      yield* invite(ada.id);
      assert.lengthOf(yield* own(userId), 1);
      yield* TestClock.adjust("8 days");
      assert.deepStrictEqual(yield* own(userId), []);
      const { id: other } = yield* World.addCustomer("Joan Clarke");
      yield* invite(other);
      assert.lengthOf(yield* own(userId), 1);
      yield* World.onAccount(other, Erasure.close());
      assert.deepStrictEqual(yield* own(userId), []);
    }),
  );
});
