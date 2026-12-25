import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Result, Schema, String, Struct } from "effect";
import { TestClock } from "effect/testing";

import type { AccountOpening, ContactInput } from "#domain/Accounts";
import { Refused } from "#domain/Errors";
import type { ContactId, CustomerId, UserId } from "#domain/Ids";
import { Rate } from "#domain/Rate";
import { deviceOf } from "#domain/Sessions";
import { CountryCode, Email } from "#domain/Text";
import type { EntryRequest, InvitationAnswer } from "#domain/Users";
import * as Accounts from "#server/Accounts";
import { Actor, type ActorKind } from "#server/Actor";
import * as Contacts from "#server/Contacts";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as EntryLinks from "#server/EntryLinks";
import * as Erasure from "#server/Erasure";
import { inquiry, known, ofAccount, operation } from "#server/Operation";
import * as PhonePins from "#server/PhonePins";
import * as Sessions from "#server/Sessions";
import * as Support from "#server/Support";
import * as Users from "#server/Users";

import { addDepartment, addMember } from "../support/desk.ts";
import { wholeCountry } from "../support/places.ts";
import * as World from "../support/world.ts";

const ip = "198.51.100.7";
const charles = Email.make("charles@example.org");
const password = Redacted.make("correct horse battery");

const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
const asGuest = as({ _tag: "Guest", ip });
const asUser = (id: UserId, contactId: ContactId | null = null) => as({ _tag: "User", id, contactId, ip });

/** Why something was refused, or how else it ended. */
const outcome = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const contact: ContactInput = {
  name: "Charles Babbage",
  company: "",
  email: charles,
  phone: null,
  address: null,
  taxId: "",
  language: "fr",
  rights: World.rightsTo("billing"),
  copies: ["invoice"],
};

const invite = Effect.fnUntraced(function* (customerId: CustomerId, values: Partial<ContactInput> = {}) {
  const id = yield* World.onAccount(customerId, Contacts.add({ ...contact, ...values }));
  return { id, link: yield* World.lastLink };
});

const answer = (token: Redacted.Redacted, values: Partial<InvitationAnswer> = {}) =>
  Users.answer({ name: "Charles Babbage", language: "fr", password, token, ...values }).pipe(asGuest);

const signIn = (email: Email) => World.entered("customer", { email, password }).pipe(asGuest);

const follow = (entry: Redacted.Redacted) => operation(EntryLinks.follow(entry)).pipe(asGuest);
const endOf = (entry: Redacted.Redacted) => inquiry(EntryLinks.endOf(entry));

/** In which account the holder of a session is, and as what. */
const place = (token: Redacted.Redacted) =>
  Effect.map(
    Sessions.customerOf(token, ""),
    Option.match({ onNone: () => null, onSome: ({ as: who, id, permissions }) => ({ id, as: who._tag, permissions }) }),
  );

const userWith = (email: Email) => Database.use(({ read }) => known(read.query.users.findFirst({ where: { email } })));

const accountsOf = (id: UserId) =>
  Effect.map(
    inquiry(Sessions.memberships(id)),
    Array.map(({ isOwner, name }) => [name, isOwner]),
  );

const remove = (id: UserId) => outcome(operation(Users.remove(id)));

const contactsOf = (id: CustomerId) => inquiry(ofAccount(id)(Contacts.list));

const opening: AccountOpening = {
  name: "Analytical Engines",
  company: "",
  address: World.registrant.address,
  phone: null,
  taxId: "",
  language: "en",
  timeZone: null,
  marketing: false,
  currency: World.usd,
};

layer(World.layer, { buildPerTest: true })("People who sign in", (test) => {
  test.effect("come into the account of somebody else with an invitation, and do what they are let do", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id, link } = yield* invite(customerId);
      World.isWith((yield* inquiry(Users.invitation(link))) ?? {}, {
        account: "Ada Lovelace",
        email: charles,
        language: "fr",
      });
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "invited");

      const token = yield* answer(link);
      assert.deepStrictEqual(yield* place(token), { id: customerId, as: "Contact", permissions: ["billing"] });
      assert.isNotNull((yield* userWith(charles)).verifiedAt);
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "member");
      assert.isNull(yield* inquiry(Users.invitation(link)));
      assert.strictEqual(yield* outcome(answer(link)), "link_expired");

      const { id: stranger } = yield* World.addCustomer("Mallory");
      assert.strictEqual(yield* outcome(World.onAccount(stranger, Contacts.remove(id))), "NotFound");

      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: World.rightsTo("support") }));
      assert.deepStrictEqual((yield* place(token))?.permissions, ["support"]);
      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: null }));
      assert.isNull(yield* place(token));
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "copies");
      // They are still someone who can sign in, and find no account there.
      assert.isNull(yield* place(yield* signIn(charles)));
    }),
  );

  test.effect("have to show whose their address is, unless it is the one that was invited", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      // Whoever reads the mails there gets in wherever this person does, and may be somebody else.
      const home = Email.make("babbage@example.net");
      const { id: own } = yield* World.addCustomer("Charles Babbage", { email: home, isProven: false });
      const person = yield* World.ownerOf(own);
      const token = yield* operation(Sessions.begin(person, ["password"]));
      const { link } = yield* invite(customerId);
      const accept = outcome(operation(Users.accept(person.id, token, link)));
      assert.strictEqual(yield* accept, "email_not_verified");
      yield* operation(Credentials.prove(person, home, token));
      assert.strictEqual(yield* accept, "done");
      assert.deepStrictEqual((yield* place(token))?.id, customerId);

      const { id: another } = yield* World.addCustomer("Grace Hopper", { email: charles, isProven: false });
      const grace = yield* World.ownerOf(another);
      const session = yield* operation(Sessions.begin(grace, ["password"]));
      const { id: third } = yield* World.addCustomer("Joan Clarke");
      const { link: second } = yield* invite(third);
      yield* operation(Users.accept(grace.id, session, second));
      assert.isNotNull((yield* userWith(charles)).verifiedAt);
      assert.deepStrictEqual((yield* place(session))?.id, third);
    }),
  );

  test.effect("cannot sign up again with the address that they have already", () =>
    Effect.gen(function* () {
      const { email, id: customerId } = yield* World.addCustomer();
      const { id: other } = yield* World.addCustomer("Mallory");
      const { link } = yield* invite(other, { email });
      assert.strictEqual(yield* outcome(answer(link)), "users_email_taken");
      // Nothing of it is left, and the link still works.
      const owner = yield* World.ownerOf(customerId);
      const token = yield* operation(Sessions.begin(owner, ["password"]));
      assert.strictEqual(yield* outcome(operation(Users.accept(owner.id, token, link))), "done");
    }),
  );

  test.effect("say themselves what they are called if whoever invites them has not", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const nameless = { name: null, language: "en" } as const;
      const said = Effect.map(contactsOf(customerId), Array.map(Struct.pick(["name", "language"])));
      const { id, link } = yield* invite(customerId, nameless);
      assert.deepStrictEqual(yield* said, [{ name: null, language: "en" }]);
      assert.isNull((yield* inquiry(Users.invitation(link)))?.name);
      yield* answer(link, { name: "Charles B." });
      assert.deepStrictEqual(yield* said, [{ name: "Charles B.", language: "fr" }]);
      // Whoever takes the name away again finds the one that the person says.
      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, ...nameless }));
      assert.deepStrictEqual(yield* said, [{ name: "Charles B.", language: "fr" }]);

      const { ownerId } = yield* World.addCustomer("Grace Hopper");
      const second = yield* invite(customerId, { ...nameless, email: Email.make("grace@example.org") });
      const session = yield* operation(Sessions.begin({ _tag: "User", id: ownerId }, ["password"]));
      yield* operation(Users.accept(ownerId, session, second.link)).pipe(asUser(ownerId));
      assert.deepStrictEqual(yield* said, [
        { name: "Charles B.", language: "fr" },
        { name: "Grace Hopper", language: "en" },
      ]);
    }),
  );

  test.effect("follow an invitation only once, whoever is faster", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const joan = yield* World.addCustomer("Joan Clarke");
      const { link } = yield* invite(customerId);
      const accept = ({ ownerId: id }: typeof grace) =>
        Effect.gen(function* () {
          const session = yield* operation(Sessions.begin({ _tag: "User", id }, ["password"])).pipe(asUser(id));
          const ended = yield* outcome(operation(Users.accept(id, session, link)).pipe(asUser(id)));
          return { ended, at: (yield* place(session))?.id };
        });
      const both = yield* Effect.all([accept(grace), accept(joan)], { concurrency: 2 });
      assert.sameMembers(
        Array.map(both, ({ ended }) => ended),
        ["done", "link_expired"],
      );
      // Whoever was let in goes on there, and the other stays where they were.
      assert.strictEqual(Array.filter(both, ({ at }) => at === customerId).length, 1);
    }),
  );

  test.effect("are in an account only once, and not beside owning it", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const member = yield* addMember(customerId, {});
      const { link } = yield* invite(customerId);
      const accept = (id: UserId) =>
        Effect.gen(function* () {
          const session = yield* operation(Sessions.begin({ _tag: "User", id }, ["password"]));
          return yield* outcome(operation(Users.accept(id, session, link)));
        }).pipe(asUser(id));
      assert.strictEqual(yield* accept(ownerId), "contacts_user_once");
      assert.strictEqual(yield* accept(member.userId), "contacts_user_once");
    }),
  );

  test.effect("have a week to follow an invitation, as long as it stands", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const { id, link: late } = yield* invite(customerId);
      yield* TestClock.adjust("8 days");
      assert.strictEqual(yield* outcome(answer(late)), "link_expired");
      assert.strictEqual((yield* contactsOf(customerId))[0]?.state, "missed");

      yield* World.onAccount(customerId, Contacts.inviteAgain(id));
      const second = yield* World.lastLink;
      yield* World.onAccount(customerId, Contacts.inviteAgain(id));
      const third = yield* World.lastLink;
      assert.isNull(yield* inquiry(Users.invitation(second)));
      assert.isNotNull(yield* inquiry(Users.invitation(third)));

      yield* World.onAccount(customerId, Contacts.editAll(id, { ...contact, rights: null }));
      assert.strictEqual(yield* outcome(answer(third)), "link_expired");
      assert.strictEqual(yield* outcome(World.onAccount(customerId, Contacts.inviteAgain(id))), "invitation_not_open");

      yield* World.onAccount(customerId, Contacts.editAll(id, contact));
      const fourth = yield* World.lastLink;
      yield* World.onAccount(customerId, Erasure.close());
      assert.strictEqual(yield* outcome(answer(fourth)), "link_expired");
    }),
  );

  test.effect("choose among their accounts, and get into no other", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const grace = yield* World.addCustomer("Grace Hopper");
      const { userId } = yield* addMember(ada.id, { email: charles });
      const id = userId;
      const token = yield* operation(Sessions.begin({ _tag: "User", id }, ["password"])).pipe(asUser(id));
      assert.strictEqual((yield* place(token))?.id, ada.id);

      const own = yield* operation(Accounts.open(id, opening)).pipe(asUser(id));
      const choose = (customerId: CustomerId) =>
        outcome(operation(Sessions.choose(id, token, customerId)).pipe(asUser(id)));
      assert.strictEqual(yield* choose(own), "done");
      assert.deepInclude(yield* place(token), { id: own, as: "Owner" });
      assert.strictEqual(yield* choose(grace.id), "NotFound");
      assert.strictEqual((yield* place(token))?.id, own);
      assert.deepStrictEqual(yield* accountsOf(id), [
        ["Ada Lovelace", false],
        ["Analytical Engines", true],
      ]);

      // Whoever has several is asked into which of them they want.
      const next = yield* operation(Sessions.begin({ _tag: "User", id }, ["password"])).pipe(asUser(id));
      assert.isNull(yield* place(next));
      assert.strictEqual(Option.getOrUndefined(yield* Sessions.userOf(next))?.accounts, 2);

      yield* operation(Users.leave(id, ada.id)).pipe(asUser(id));
      assert.strictEqual(yield* choose(ada.id), "NotFound");
      assert.strictEqual(yield* outcome(operation(Users.leave(id, own)).pipe(asUser(id))), "NotFound");
      yield* World.onAccount(own, Erasure.close());
      assert.isNull(yield* place(token));
      assert.deepStrictEqual(yield* accountsOf(id), []);
    }),
  );

  test.effect("pay for an account as a contact, with the taxes of their place", () =>
    Effect.gen(function* () {
      yield* World.setRules({ taxes: true });
      yield* operation(
        Writer.use((writer) =>
          writer
            .insert(tables.taxRules)
            .values({ name: { en: "VAT" }, level: 1, rate: Rate.make(20_000), country: wholeCountry("GB") }),
        ),
      );
      const address = { ...World.registrant.address, country: CountryCode.make("GB") };
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { id, ownerId } = yield* World.addCustomer();
      const payer = yield* World.onAccount(id, Contacts.add({ ...contact, rights: null }));
      const choose = (contactId: ContactId | null) => World.onAccount(id, Contacts.choosePayer(contactId));
      const edit = (values: Partial<ContactInput>) =>
        World.onAccount(id, Contacts.editAll(payer, { ...contact, rights: null, ...values }));
      const invoiced = Effect.map(
        World.order(id, { products: [World.cartProduct(product)] }),
        ({ invoice }) => invoice,
      );

      assert.strictEqual(yield* outcome(choose(payer)), "payer_without_address");
      yield* edit({ company: "Engines Ltd", taxId: "GB 1", address });
      yield* choose(payer);
      const theirs = yield* invoiced;
      World.isWith(theirs, { total: 1200 });
      World.isWith(theirs.buyer, { name: "Charles Babbage", company: "Engines Ltd", taxId: "GB 1", country: "GB" });
      assert.strictEqual(yield* outcome(edit({ address: null })), "payer_without_address");

      yield* choose(null);
      const own = yield* invoiced;
      World.isWith(own, { total: 1000 });
      World.isWith(own.buyer, { name: "Ada Lovelace" });

      yield* choose(payer);
      yield* World.setRules({ taxes: true, lockedFields: ["name"] });
      const mine = <A, E extends { readonly _tag: string }, R>(change: Effect.Effect<A, E, R>) =>
        outcome(asUser(ownerId)(change));
      assert.strictEqual(yield* mine(choose(null)), "profile_locked");
      assert.strictEqual(yield* mine(edit({ address })), "profile_locked");
      assert.strictEqual(yield* mine(World.onAccount(id, Contacts.remove(payer))), "profile_locked");

      // Without the contact the account pays for itself again.
      yield* World.onAccount(id, Contacts.remove(payer));
      World.isWith((yield* invoiced).buyer, { name: "Ada Lovelace" });
    }),
  );

  test.effect("show on the phone who they are, with a PIN that staff can only compare", () =>
    Effect.gen(function* () {
      const { id } = yield* World.ownerOf((yield* World.addCustomer()).id);
      const compare = (heard: string) => operation(PhonePins.compare(id, Redacted.make(heard)));
      assert.strictEqual(yield* outcome(operation(PhonePins.renew(id))), "phone_pin_off");
      yield* World.setRules({ phonePin: true });
      assert.isTrue(Option.isNone(yield* inquiry(PhonePins.of(id))));
      assert.isNull(yield* compare(""));

      yield* operation(PhonePins.renew(id));
      const pin = Redacted.value(yield* Effect.fromOption(yield* inquiry(PhonePins.of(id))));
      assert.match(pin, /^\d{6}$/);
      assert.strictEqual(yield* compare(`${String.slice(0, 3)(pin)} ${String.slice(3)(pin)}`), "pin");
      assert.isNull(yield* compare(String.slice(1)(pin)));
      yield* Effect.ignore(compare(pin));
      yield* Effect.ignore(compare(pin));
      // Not even the right one is confirmed any more, so that nobody finds it by trying.
      assert.strictEqual(yield* outcome(compare(pin)), "TooMany");
    }),
  );

  test.effect("show the same with a code from a mail, once and within ten minutes", () =>
    Effect.gen(function* () {
      const { id } = yield* World.ownerOf((yield* World.addCustomer()).id);
      const { id: another } = yield* World.ownerOf((yield* World.addCustomer("Mary Shelley")).id);
      const compare = (heard: Redacted.Redacted, whose = id) => operation(PhonePins.compare(whose, heard));
      const send = operation(PhonePins.sendCode(id));
      assert.strictEqual(yield* outcome(send), "phone_pin_off");
      yield* World.setRules({ phonePin: true });

      yield* send;
      const first = yield* World.lastCode;
      assert.isNull(yield* compare(first, another), "it is good for whom it was sent alone");
      yield* send;
      const code = yield* World.lastCode;
      assert.isNull(yield* compare(first), "the next one takes its place");
      assert.strictEqual(yield* compare(code), "code");
      assert.isNull(yield* compare(code), "nobody says it a second time");

      yield* send;
      yield* TestClock.adjust("11 minutes");
      assert.isNull(yield* compare(yield* World.lastCode));

      const { read } = yield* Database;
      const log = yield* read.query.activities.findMany({ where: { userId: id }, orderBy: { id: "asc" } });
      const said = Array.filterMap(log, ({ activity }) =>
        activity._tag === "PhoneCodeSent" || activity._tag === "PhoneCodeHeard" || activity._tag === "PhonePinCompared"
          ? Result.succeed(activity._tag)
          : Result.failVoid,
      );
      assert.deepStrictEqual(said, [
        "PhoneCodeSent",
        "PhoneCodeSent",
        "PhonePinCompared",
        "PhoneCodeHeard",
        "PhonePinCompared",
        "PhoneCodeSent",
        "PhonePinCompared",
      ]);
      yield* Effect.ignore(Effect.replicateEffect(send, 5));
      assert.strictEqual(yield* outcome(send), "TooMany");
    }),
  );

  test.effect("come in with a link that a program asked for, once and soon", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const make = (values: EntryRequest = {}) => World.onAccount(id, EntryLinks.make(values));
      assert.strictEqual(yield* outcome(make()), "entry_links_off");
      yield* World.setRules({ entryLinks: true });

      const { url } = yield* make({ to: "/invoices?status=unpaid" });
      const link = new URL(Redacted.value(url));
      assert.strictEqual(link.searchParams.get("next"), "/invoices?status=unpaid");
      const token = Redacted.make(String.replace(/^.*\//, "")(link.pathname));
      assert.isNull(yield* endOf(token));
      const session = yield* follow(token);
      assert.deepInclude(yield* place(session), { id, as: "Owner" });
      assert.strictEqual(yield* outcome(follow(token)), "link_expired");
      assert.deepStrictEqual(yield* endOf(token), { at: yield* DateTime.now, usedWith: deviceOf("") });

      const late = yield* make();
      yield* TestClock.adjust("6 minutes");
      const secretOf = (made: typeof late) =>
        Redacted.make(String.replace(/^.*\/|\?.*$/g, "")(Redacted.value(made.url)));
      assert.strictEqual(yield* outcome(follow(secretOf(late))), "link_expired");
      assert.deepStrictEqual(yield* endOf(secretOf(late)), { at: late.expiresAt, usedWith: null });
      // It tells nothing of a link that there never was.
      assert.isNull(yield* endOf(Redacted.make("another")));

      // Nobody comes in who is not in the account, and no link leads to another site or to nowhere.
      const stranger = yield* World.ownerOf((yield* World.addCustomer("Grace Hopper")).id);
      assert.strictEqual(yield* outcome(make({ userId: stranger.id })), "NotFound");
      assert.strictEqual(yield* outcome(make({ to: "//evil.example/invoices" })), "NotFound");
      assert.strictEqual(yield* outcome(make({ to: "/nothing-here" })), "NotFound");

      const last = yield* make();
      yield* World.onAccount(id, EntryLinks.allow(false));
      assert.strictEqual(yield* outcome(follow(secretOf(last))), "entry_links_off");
      assert.strictEqual(yield* outcome(make()), "entry_links_off");
    }),
  );

  test.effect("give others no more than they have themselves", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const manager = yield* addMember(customerId, { rights: World.rightsTo("contacts", "services.change") });
      const owner = yield* World.onAccount(customerId, Contacts.add(contact));
      const managing = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
        outcome(World.onAccount(customerId, effect).pipe(asUser(manager.userId, manager.id)));
      const adding = (email: string, rights: ContactInput["rights"], copies: ContactInput["copies"] = []) =>
        managing(Contacts.add({ ...contact, email: Email.make(email), rights, copies }));
      assert.strictEqual(yield* adding("one@example.org", World.rightsTo("services"), ["product"]), "done");
      assert.strictEqual(yield* adding("two@example.org", World.rightsTo("billing")), "permission_not_yours");
      assert.strictEqual(yield* adding("two@example.org", null, ["invoice"]), "copies_not_yours");

      // Whoever gets copies cannot be given another address either, to which they would go then.
      const copied = yield* World.onAccount(
        customerId,
        Contacts.add({ ...contact, email: Email.make("copies@example.org"), rights: null }),
      );
      assert.strictEqual(
        yield* managing(Contacts.editAll(copied, { ...contact, rights: null, copies: [] })),
        "copies_not_yours",
      );
      const reader = yield* addMember(customerId, {
        email: Email.make("reader@example.org"),
        rights: World.rightsTo("contacts", "mails"),
      });
      assert.strictEqual(
        yield* outcome(World.onAccount(customerId, Contacts.remove(copied)).pipe(asUser(reader.userId, reader.id))),
        "done",
      );
      assert.strictEqual(yield* managing(Contacts.remove(owner)), "permission_not_yours");
      assert.strictEqual(
        yield* managing(Contacts.editAll(owner, { ...contact, rights: null })),
        "permission_not_yours",
      );
    }),
  );

  test.effect("hand an account over to a contact, and stay in it as one", () =>
    Effect.gen(function* () {
      const { email, id: customerId, ownerId } = yield* World.addCustomer();
      const desk = yield* addDepartment("Desk");
      const { id: heirId, userId: heir } = yield* addMember(customerId, {
        email: charles,
        rights: World.rightsTo("support"),
      });
      const question = {
        subject: "No mail",
        message: "Nothing arrives.",
        priority: "medium",
        serviceId: null,
        answers: {},
      } as const;
      const asking = World.onAccount(customerId, Support.open({ ...question, departmentId: desk }, []));
      const ofOwner = yield* asking.pipe(asUser(ownerId));
      const ofHeir = yield* asking.pipe(asUser(heir, heirId));

      const { id: copyOnly } = yield* invite(customerId, { email: Email.make("joan@example.org") });
      const handOver = (id: ContactId) => outcome(World.onAccount(customerId, Contacts.handOver(id)));
      assert.strictEqual(yield* handOver(copyOnly), "contact_not_member");
      assert.strictEqual(yield* handOver(heirId), "done");

      const { read } = yield* Database;
      const account = yield* known(read.query.customers.findFirst({ where: { id: customerId } }));
      assert.deepInclude(account, { ownerId: heir, email: charles });
      const former = yield* known(read.query.contacts.findFirst({ where: { customerId, userId: ownerId } }));
      assert.strictEqual(former.email, email);
      const asker = (id: typeof ofOwner.id) =>
        Effect.map(known(read.query.tickets.findFirst({ where: { id } })), (ticket) => ticket.contactId);
      assert.strictEqual(yield* asker(ofOwner.id), former.id);
      assert.isNull(yield* asker(ofHeir.id));

      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("OwnerChanged"), 2);
      const token = yield* operation(Sessions.begin({ _tag: "User", id: ownerId }, ["password"])).pipe(asUser(ownerId));
      assert.strictEqual((yield* place(token))?.as, "Contact");
    }),
  );

  test.effect("own what staff open for their address", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const values = { ...opening, name: "Ada’s other firm", email: ada.email };
      const id = yield* operation(Accounts.create(values));
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("Invitation"), 0);
      assert.strictEqual(yield* World.mailsOf("Welcome"), 1);
      const { read } = yield* Database;
      assert.strictEqual((yield* known(read.query.customers.findFirst({ where: { id } }))).ownerId, ada.ownerId);

      // Somebody new has to choose a password first.
      const next = Email.make("mary@example.org");
      yield* operation(Accounts.create({ ...values, name: "Mary Somerville", email: next }));
      const link = yield* World.lastLink;
      yield* World.resetPassword(link, password).pipe(asGuest);
      assert.isNotNull(yield* place(yield* signIn(next)));
    }),
  );

  test.effect("move to another address together with what is sent to it, and nothing else", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const bills = Email.make("bills@example.org");
      yield* operation(Accounts.create({ ...opening, name: "Firm", email: ada.email }));
      yield* World.onAccount(ada.id, Accounts.moveTo(bills));
      const grace = yield* World.addCustomer("Grace Hopper");
      const member = yield* addMember(grace.id, { email: charles });
      yield* operation(Credentials.moveUser(ada.ownerId, Email.make("ada@example.net")));
      yield* operation(Credentials.moveUser(member.userId, Email.make("charles@example.net")));
      const { read } = yield* Database;
      const addresses = yield* read.query.customers.findMany({
        where: { ownerId: ada.ownerId },
        orderBy: { name: "asc" },
        columns: { email: true },
      });
      assert.deepStrictEqual(addresses, [{ email: bills }, { email: Email.make("ada@example.net") }]);
      assert.strictEqual((yield* contactsOf(grace.id))[0]?.email, "charles@example.net");
      assert.strictEqual(
        yield* outcome(operation(Credentials.moveUser(member.userId, grace.email))),
        "users_email_taken",
      );
    }),
  );

  test.effect("are forgotten only when no account needs them", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const member = yield* addMember(ada.id, {});
      assert.strictEqual(yield* remove(ada.ownerId), "in_use");
      assert.strictEqual(yield* remove(member.userId), "in_use");
      yield* World.onAccount(ada.id, Contacts.remove(member.id));
      const token = yield* operation(Sessions.begin({ _tag: "User", id: member.userId }, ["password"]));
      assert.strictEqual(yield* remove(member.userId), "done");
      assert.isTrue(Option.isNone(yield* Sessions.userOf(token)));

      const late = yield* addMember(ada.id, { email: charles });
      yield* World.onAccount(ada.id, Contacts.remove(late.id));
      yield* operation(Users.removeIdle);
      assert.strictEqual((yield* userWith(charles)).id, late.userId);
      yield* TestClock.adjust("91 days");
      yield* operation(Users.removeIdle);
      const { read } = yield* Database;
      assert.isUndefined(yield* read.query.users.findFirst({ where: { email: charles } }));
      assert.isDefined(yield* read.query.users.findFirst({ where: { id: ada.ownerId } }));
    }),
  );

  test.effect("forget themselves once they are in no account", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { id, link } = yield* invite(ada.id);
      yield* answer(link);
      const { id: userId } = yield* userWith(charles);
      const go = outcome(operation(Users.remove(userId)).pipe(asUser(userId)));
      assert.notStrictEqual(yield* go, "done");
      yield* World.onAccount(ada.id, Contacts.remove(id));
      assert.strictEqual(yield* go, "done");
      const { read } = yield* Database;
      assert.strictEqual(yield* read.$count(tables.users, eq(tables.users.id, userId)), 0);
    }),
  );

  test.effect("are listed for staff with how they sign in and where they get in", () =>
    Effect.gen(function* () {
      const ada = yield* World.addCustomer();
      const { link } = yield* invite(ada.id);
      yield* answer(link);
      const found = yield* inquiry(Users.list({ search: "BABB" }));
      const [entry] = found.entries;
      assert(entry !== undefined);
      World.isWith(entry, { email: charles, isTwoStep: false, isVerified: true });
      const seen = yield* inquiry(Users.view(entry.id));
      World.isWith(seen, { hasPhonePin: false, passkeys: [], totpSince: null });
      assert.isNotNull(seen.passwordSince);
      const [account, ...others] = seen.accounts;
      assert(account !== undefined);
      assert.isEmpty(others);
      World.isWith(account, { id: ada.id, name: "Ada Lovelace", isOwner: false, rights: World.rightsTo("billing") });
      const joinedAt = account.lastEnteredAt;
      assert.isNotNull(joinedAt);

      // The owner comes in later, which is no news of the contact.
      yield* TestClock.adjust("2 days");
      const owner = yield* World.ownerOf(ada.id);
      yield* operation(Sessions.begin({ _tag: "User", id: owner.id }, ["password"]));
      const [own] = (yield* inquiry(Users.view(owner.id))).accounts;
      assert(own !== undefined);
      World.isWith(own, { isOwner: true, rights: null });
      assert.notDeepEqual(own.lastEnteredAt, joinedAt);
      assert.deepStrictEqual((yield* inquiry(Users.view(entry.id))).accounts[0]?.lastEnteredAt, joinedAt);
      yield* operation(
        Users.edit(entry.id, { name: "C. Babbage", language: "en", email: Email.make("c@example.org") }),
      );
      World.isWith(yield* inquiry(Users.view(entry.id)), { name: "C. Babbage", isVerified: false });
    }),
  );
});
