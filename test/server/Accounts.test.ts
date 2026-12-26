import { assert, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Schema, String, Struct } from "effect";
import { IpNetwork } from "effect/net";
import { TestClock } from "effect/testing";

import { Profile, type ProfileChange, type Registration } from "#domain/Accounts";
import type { SignIn } from "#domain/Credentials";
import { receivesAsUsual } from "#domain/Electronic";
import { Refused } from "#domain/Errors";
import { type AdminId, type CustomerId, RoleId } from "#domain/Ids";
import type { Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import type { AdminInput } from "#domain/Staff";
import { CountryCode, Email } from "#domain/Text";
import * as Accounts from "#server/Accounts";
import { Actor, type ActorKind, inPerson } from "#server/Actor";
import * as Blocks from "#server/Blocks";
import * as Credentials from "#server/Credentials";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import * as Departures from "#server/Departures";
import * as Entrance from "#server/Entrance";
import * as Erasure from "#server/Erasure";
import * as Installations from "#server/Installations";
import * as Logs from "#server/Logs";
import { inquiry, known, ofAccount, operation, present } from "#server/Operation";
import { Passwords } from "#server/security/Passwords";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";
import * as Standing from "#server/Standing";
import { Tallies } from "#server/Tallies";
import * as Users from "#server/Users";

import * as Desk from "../support/desk.ts";
import * as World from "../support/world.ts";

const here = "198.51.100.7";
const ada = Email.make("ada@example.com");
const password = Redacted.make("correct horse battery");
const other = Redacted.make("staple battery horse");

const as = (actor: ActorKind) => Effect.provideService(Actor, actor);
const fromHere = as({ _tag: "Guest", ip: here });

/** Has somebody sign up. Answers the token of their session. */
const register = (values: Partial<Registration> = {}, email = ada) =>
  Effect.map(World.signUp({ email, password }, values).pipe(fromHere), ({ token }) => token);

const signIn = (values: Partial<SignIn> = {}, ip = here) =>
  World.entered("customer", { email: ada, password, ...values }).pipe(as({ _tag: "Guest", ip }));

/** Why something was refused, or how else it ended. */
const answer = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.match(effect, {
    onFailure: (error): string => (Schema.is(Refused)(error) ? error.rule : error._tag),
    onSuccess: () => "done",
  });

const isSignedIn = (token: Redacted.Redacted) => Effect.map(Sessions.customerOf(token, ""), Option.isSome);

const customer = Database.use(({ read }) => Effect.flatMap(known(read.query.customers.findFirst()), present));
const person = Database.use(({ read }) => known(read.query.users.findFirst()));

/** Saves the profile with these values different from what is there. */
const changeProfile = (id: CustomerId, values: Partial<ProfileChange>) =>
  World.onAccount(
    id,
    Effect.flatMap(Accounts.view, (account) =>
      Accounts.changeProfile({
        ...Struct.pick(account, [...Struct.keys(Profile.to.fields), "receiving"]),
        ...values,
      }),
    ),
  );

const names = (search: string) =>
  Effect.map(inquiry(Accounts.list({ search })), ({ entries }) => Array.map(entries, ({ name }) => name));

/** The names of those who are offered where staff choose a customer. */
const offered = (search: string) =>
  Effect.map(inquiry(Accounts.cards(search)), (cards) => Array.map(cards, ({ name }) => name));

const owner = Effect.map(customer, ({ ownerId: id }): Person => ({ _tag: "User", id }));

/** An address of Ada at another provider. */
const at = (domain: string) => Email.make(`ada@${domain}`);
const gb = CountryCode.make("GB");

layer(World.layer, { buildPerTest: true })("Customers", (test) => {
  test.effect("register, sign out and sign in again", () =>
    Effect.gen(function* () {
      const token = yield* register();
      const session = yield* Sessions.customerOf(token, "");
      World.isWith(Option.getOrUndefined(session), {
        name: "Ada Lovelace",
        as: { _tag: "Owner", id: (yield* customer).ownerId, name: "Ada Lovelace" },
        region: "GB",
      });
      yield* operation(Sessions.end(token));
      assert.isFalse(yield* isSignedIn(token));
      assert.isTrue(yield* isSignedIn(yield* signIn()));
      assert.strictEqual(yield* answer(signIn({ password: other })), "credentials_wrong");
      assert.strictEqual(yield* answer(signIn({ email: Email.make("nobody@example.com") })), "credentials_wrong");
    }),
  );

  test.effect("sign in with a password that another system hashed, which is hashed anew then", () =>
    Effect.gen(function* () {
      const taken = Redacted.make("rasmuslerdorf");
      const hash = "$2y$10$.vGA1O9wmRjrwAVXD98HNOgsNpDczlqm3Jq7KnEd1rVAGv3Fykk1a";
      yield* operation(Users.add({ email: ada, language: "en", name: "Ada Lovelace", passwordHash: hash }));
      assert.strictEqual(yield* answer(signIn({ password: other })), "credentials_wrong");
      assert.strictEqual((yield* person).passwordHash, hash);
      assert.strictEqual(yield* answer(signIn({ password: taken })), "done");
      assert.match((yield* person).passwordHash ?? "", /^\$argon2id\$/);
      assert.strictEqual(yield* answer(signIn({ password: taken })), "done");
    }),
  );

  test.effect("cannot register where that is closed", () =>
    Effect.gen(function* () {
      yield* World.setRules({ registration: "closed" });
      assert.strictEqual(yield* answer(register()), "registration_closed");
    }),
  );

  test.effect("register only with something that they can order, where the operator wants that", () =>
    Effect.gen(function* () {
      yield* World.setRules({ registration: "order" });
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const cart = {
        products: [World.cartProduct(product)],
        domains: [],
        renewals: [],
        renewedServices: [],
        promotion: null,
      };
      // Whoever was refused goes on in the same browser, as they have shown already that the address is theirs.
      const token = yield* World.introduced(ada).pipe(fromHere);
      const orderWith = (values: Partial<Registration>) =>
        answer(Accounts.register(token, { ...World.newcomer, key: { password }, ...values }).pipe(fromHere));
      assert.strictEqual(yield* orderWith({}), "registration_with_order");
      const gone = { ...World.cartProduct(product), cycle: "annually" } as const;
      assert.strictEqual(yield* orderWith({ cart: { ...cart, products: [gone] } }), "cycle_not_offered");
      assert.strictEqual(yield* orderWith({ cart }), "done");
    }),
  );

  test.effect("say what the operator needs, and leave the change of what is locked to staff", () =>
    Effect.gen(function* () {
      yield* World.setRules({ requiredFields: ["address", "taxId"], lockedFields: ["name", "company"] });
      assert.strictEqual(yield* answer(register()), "profile_incomplete");
      assert.strictEqual(
        yield* answer(register({ taxId: "DE 1", address: { country: gb, area: "" } })),
        "profile_incomplete",
      );
      yield* register({ taxId: "DE 1" });
      const { id } = yield* customer;
      const change = (values: Partial<ProfileChange>) => answer(changeProfile(id, values));
      assert.strictEqual(yield* change({ taxId: "" }), "profile_incomplete");
      // What was not asked for when they came does not keep them from changing the rest.
      yield* World.setRules({ requiredFields: ["address", "taxId", "phone"], lockedFields: ["name", "company"] });
      assert.strictEqual(yield* change({ language: "de" }), "done");
      assert.strictEqual(yield* change({ taxId: "" }), "profile_incomplete");
      assert.strictEqual(yield* change({ name: "Ada King" }), "profile_locked");
      // What nobody has said yet can still be said, once.
      assert.strictEqual(yield* change({ company: "Engines Ltd" }), "done");
      assert.strictEqual(yield* change({ company: "Looms Ltd" }), "profile_locked");
      assert.deepStrictEqual((yield* inquiry(ofAccount(id)(Accounts.view))).locked, ["name", "company"]);
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffProfileChanged"), 1);
      // Nobody is told of a change that is none of those.
      assert.strictEqual(yield* change({ timeZone: "Europe/Paris" }), "done");
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("StaffProfileChanged"), 1);
    }),
  );

  test.effect("leave behind which parts of their profile they changed, and nothing when none is different", () =>
    Effect.gen(function* () {
      yield* register();
      const { id } = yield* customer;
      const logged = Database.use(({ read }) =>
        Effect.map(read.query.activities.findMany({ where: { customerId: id }, orderBy: { id: "asc" } }), (all) =>
          Array.flatMap(all, ({ activity }) =>
            activity._tag === "ProfileChanged" || activity._tag === "ReceivingChosen" ? [activity] : [],
          ),
        ),
      );
      yield* changeProfile(id, {});
      assert.isEmpty(yield* logged);
      yield* changeProfile(id, { company: "Engines Ltd", language: "de" });
      yield* changeProfile(id, { receiving: { ...receivesAsUsual, reference: "PO 7" } });
      assert.deepStrictEqual(yield* logged, [
        { _tag: "ProfileChanged", parts: ["company", "language"] },
        { _tag: "ReceivingChosen" },
      ]);
    }),
  );

  test.effect("leave behind when they wanted news and offers, and in which words they were asked", () =>
    Effect.gen(function* () {
      yield* World.setRules({ consentText: { en: "Send me one mail a month" } });
      yield* register({ marketing: "all" });
      const { id } = yield* customer;
      yield* World.onAccount(id, Accounts.chooseNews("none")).pipe(fromHere);
      yield* World.onAccount(id, Accounts.chooseNews("none")).pipe(fromHere);
      const [last, before, ...others] = yield* inquiry(Logs.consents(id));
      World.isWith(last, { activity: { _tag: "ConsentWithdrawn" }, ip: here });
      World.isWith(before, {
        activity: { _tag: "ConsentGiven", choice: "all", words: "Send me one mail a month" },
        actor: "customer",
        name: "Ada Lovelace",
        ip: here,
      });
      assert.isEmpty(others);
      // Whoever wants them again says so on the page with the news.
      yield* World.onAccount(id, Accounts.chooseNews("all")).pipe(fromHere);
      assert.strictEqual((yield* inquiry(ofAccount(id)(Accounts.view))).marketing, "all");
      const [again] = yield* inquiry(Logs.consents(id));
      World.isWith(again, { activity: { _tag: "ConsentGiven", choice: "all", words: "Send me one mail a month" } });
    }),
  );

  test.effect("cannot register with an address at a domain that the operator refuses, nor move there", () =>
    Effect.gen(function* () {
      yield* World.refuseMailsAt("throwaway.example");
      assert.strictEqual(yield* answer(register({}, at("throwaway.example"))), "email_domain_refused");
      assert.strictEqual(yield* answer(register({}, at("mail.throwaway.example"))), "email_domain_refused");
      assert.strictEqual(yield* answer(register({}, at("not-throwaway.example"))), "done");
      const { ownerId: id } = yield* customer;
      const move = Credentials.changeEmail(id, at("throwaway.example"));
      assert.strictEqual(yield* answer(move), "email_domain_refused");
      yield* Tallies.use(({ write }) => write);
      World.isWith((yield* inquiry(Blocks.list))[0], { hits: 3 });
    }),
  );

  test.effect("stay signed in as long as they come back, but not for ever", () =>
    Effect.gen(function* () {
      const token = yield* register();
      const idle = yield* signIn();
      yield* Effect.repeat(
        Effect.gen(function* () {
          yield* TestClock.adjust("10 days");
          assert.isTrue(yield* isSignedIn(token));
        }),
        { times: 7 },
      );
      assert.isFalse(yield* isSignedIn(idle));
      yield* TestClock.adjust("10 days");
      assert.isFalse(yield* isSignedIn(token));
    }),
  );

  test.effect("choose a new password through a link that works once", () =>
    Effect.gen(function* () {
      const { token } = yield* World.comeUnproven({ email: ada, password }).pipe(fromHere);
      const reset = (link: Redacted.Redacted) => World.resetPassword(link, other).pipe(fromHere);
      const send = Effect.flatMap(owner, (who) => operation(Credentials.sendReset(who)));
      yield* send;
      const old = yield* World.lastLink;
      yield* send;
      const link = yield* World.lastLink;
      World.isWith((yield* inquiry(Entrance.passwordLink(link))) ?? {}, { email: ada, devices: 1 });
      assert.isNull(yield* inquiry(Entrance.passwordLink(old)));
      assert.strictEqual(yield* World.mailsOf("ResetPassword"), 2);
      assert.strictEqual(yield* answer(reset(old)), "link_expired");
      World.isWith(yield* reset(link), { realm: "customer", answer: { _tag: "Entered" } });
      assert.strictEqual(yield* answer(reset(link)), "link_expired");
      assert.isFalse(yield* isSignedIn(token));
      assert.strictEqual(yield* answer(signIn()), "credentials_wrong");
      assert.strictEqual(yield* answer(signIn({ password: other })), "done");
      // Following the link has shown that the address is theirs.
      assert.isNotNull((yield* person).verifiedAt);

      yield* send;
      const late = yield* World.lastLink;
      yield* TestClock.adjust("61 minutes");
      assert.strictEqual(yield* answer(reset(late)), "link_expired");
    }),
  );

  test.effect("change the password and are signed out elsewhere", () =>
    Effect.gen(function* () {
      const token = yield* register();
      const elsewhere = yield* signIn();
      const ownself = yield* owner;
      yield* Credentials.changePassword(ownself, other, token).pipe(fromHere);
      assert.isTrue(yield* isSignedIn(token));
      assert.isFalse(yield* isSignedIn(elsewhere));
    }),
  );

  test.effect("choose passwords that are long enough, not known from a leak, and not their former ones", () =>
    Effect.gen(function* () {
      yield* World.setRules({ passwordLength: 16, passwordHistory: 1 });
      assert.strictEqual(
        yield* answer(register({ key: { password: Redacted.make("fifteen letters") } })),
        "password_short",
      );
      assert.strictEqual(
        yield* answer(register({ key: { password: Redacted.make("QwertyUiop1234567890") } })),
        "password_leaked",
      );
      const token = yield* register();
      const ownself = yield* owner;
      const change = (next: Redacted.Redacted) =>
        answer(Credentials.changePassword(ownself, next, token).pipe(fromHere));
      const third = Redacted.make("horse correct staple");
      assert.strictEqual(yield* change(password), "password_used");
      assert.strictEqual(yield* change(other), "done");
      assert.strictEqual(yield* change(password), "password_used");

      yield* operation(Credentials.sendReset(ownself));
      const link = yield* World.lastLink;
      const reset = (next: Redacted.Redacted) => answer(World.resetPassword(link, next).pipe(fromHere));
      // The link still works for whoever has to think of another one.
      assert.strictEqual(yield* reset(password), "password_used");
      assert.strictEqual(yield* reset(third), "done");
      // Only as many are kept as the rules of the operator say.
      assert.strictEqual(yield* Database.use(({ read }) => read.$count(tables.formerPasswords)), 1);
      assert.strictEqual(yield* change(password), "done");
    }),
  );

  test.effect("get no account of somebody else by signing up with an address that is not theirs", () =>
    Effect.gen(function* () {
      yield* World.comeUnproven({ email: ada, password }).pipe(fromHere);
      const { ownerId: id } = yield* customer;
      const made = operation(Accounts.create({ ...World.newcomer, email: ada, name: "Ada & Co." }));
      assert.strictEqual(yield* answer(made), "address_unproven");
      yield* operation(Credentials.sendReset({ _tag: "User", id }));
      yield* World.resetPassword(yield* World.lastLink, other).pipe(fromHere);
      assert.deepStrictEqual(yield* World.ownerOf(yield* made), { _tag: "User", id });
    }),
  );

  test.effect("come in with the address that staff correct, if they have never come before", () =>
    Effect.gen(function* () {
      const { id, ownerId } = yield* World.addCustomer("Bob");
      const correct = (email: Email) => World.onAccount(id, Accounts.correctAddress(email));
      const emails = Database.use(({ read }) =>
        read.query.users.findFirst({ where: { id: ownerId }, columns: { email: true } }),
      );
      yield* correct(at("example.net"));
      World.isWith(yield* emails, { email: at("example.net") });
      yield* World.work;
      assert.strictEqual(yield* World.mailsOf("Invitation"), 1);
      yield* operation(Credentials.sendReset({ _tag: "User", id: ownerId }));
      yield* World.resetPassword(yield* World.lastLink, other).pipe(fromHere);
      yield* signIn({ email: at("example.net"), password: other });
      yield* correct(at("example.org"));
      World.isWith(yield* emails, { email: at("example.net") });
      assert.strictEqual((yield* customer).email, at("example.org"));
    }),
  );

  test.effect("owe what is still to be paid for all their invoices", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const product = yield* World.addProduct({ prices: { monthly: 1000 } });
      const unpaid = Effect.map(inquiry(ofAccount(id)(Accounts.staffView)), ({ money }) => money?.unpaid.amount);
      assert.strictEqual(yield* unpaid, 0);
      const { invoice } = yield* World.order(id, { products: [World.cartProduct(product)] });
      yield* World.order(id, { products: [World.cartProduct(product)] });
      assert.strictEqual(yield* unpaid, 2000);
      yield* World.pay({ customerId: id, id: invoice.id }, "part", 300);
      assert.strictEqual(yield* unpaid, 1700);
      yield* World.pay({ customerId: id, id: invoice.id }, "rest", 700);
      assert.strictEqual(yield* unpaid, 1000);
    }),
  );

  test.effect("leave an account that is closed", () =>
    Effect.gen(function* () {
      const token = yield* register();
      const { id } = yield* customer;
      yield* World.onAccount(id, Erasure.close(Erasure.wished));
      assert.isFalse(yield* isSignedIn(token));
      // They are still someone who can sign in, but get into no account.
      assert.isFalse(yield* isSignedIn(yield* signIn()));
      yield* World.onAccount(id, Standing.mark("active"));
      assert.isTrue(yield* isSignedIn(yield* signIn()));
    }),
  );

  test.effect("are found by what staff know of them", () =>
    Effect.gen(function* () {
      yield* World.addCustomer("Ada Lovelace");
      yield* World.addCustomer("Grace Hopper", { company: "100% Navy" });
      assert.deepStrictEqual(yield* names(""), ["Grace Hopper", "Ada Lovelace"]);
      assert.deepStrictEqual(yield* names("LOVE"), ["Ada Lovelace"]);
      assert.deepStrictEqual(yield* names("0%"), ["Grace Hopper"]);
      assert.deepStrictEqual(yield* names("a%e"), []);
      assert.deepStrictEqual(yield* names("example.com"), ["Grace Hopper", "Ada Lovelace"]);
    }),
  );

  test.effect("are offered by name, company and address as long as their account is open", () =>
    Effect.gen(function* () {
      const lovelace = yield* World.addCustomer("Ada Lovelace");
      const hopper = yield* World.addCustomer("Grace Hopper", { company: "Navy" });
      assert.deepStrictEqual(yield* offered("navy"), ["Grace Hopper"]);
      assert.deepStrictEqual(yield* offered("example.com"), ["Grace Hopper", "Ada Lovelace"]);
      World.isWith(yield* inquiry(ofAccount(lovelace.id)(Accounts.card)), { name: "Ada Lovelace", company: "" });
      yield* World.onAccount(hopper.id, Erasure.close(Erasure.wished));
      assert.deepStrictEqual(yield* offered(""), ["Ada Lovelace"]);
    }),
  );
});

const install = Installations.install({
  companyName: "Analytical Hosting",
  companyTaxId: "",
  language: "ja",
  timeZone: "Asia/Tokyo",
  currency: World.usd,
  administrator: { name: "Root", email: Email.make("root@example.com"), language: "ja", password },
});

const nobody = { tickets: null, todos: null, projects: null, waiting: null };

const firstAdmin = Effect.gen(function* () {
  yield* install;
  const { read } = yield* Database;
  return yield* known(read.query.admins.findFirst({ with: { role: true } }));
});

const acting = (id: AdminId) => as(inPerson(id, here));

const leave = (id: AdminId) =>
  answer(
    operation(
      Writer.use((writer) => writer.update(tables.admins).set({ disabled: true }).where(eq(tables.admins.id, id))),
    ),
  );

/** Hires someone with these permissions, who has a password already. */
const hire = (name: string, permissions: ReadonlyArray<Permission>) =>
  Effect.gen(function* () {
    const passwordHash = yield* Passwords.use(({ hash }) => hash(password));
    const email = Email.make(`${String.toLowerCase(name)}@example.com`);
    const input: AdminInput = {
      name,
      email,
      language: "en",
      timeZone: null,
      roleId: yield* operation(Staff.addRole({ name, permissions, leavesOut: [] })),
      departments: [],
      notices: {},
    };
    const id = yield* World.invite(email, input.roleId);
    yield* operation(
      Writer.use((writer) =>
        writer
          .update(tables.admins)
          .set({ name, passwordHash, passwordSince: DateTime.makeUnsafe(0) })
          .where(eq(tables.admins.id, id)),
      ),
    );
    const signInAs = World.entered("staff", { email, password }).pipe(fromHere);
    return { id, input, signIn: signInAs };
  });

layer(World.layer, { buildPerTest: true })("Administrators", (test) => {
  test.effect("begin with one who may do everything", () =>
    Effect.gen(function* () {
      const root = yield* firstAdmin;
      assert.strictEqual(root.role.name, "フルアクセス");
      assert.isTrue(Option.isNone(yield* install));
      const token = yield* World.entered("staff", { email: root.email, password }).pipe(fromHere);
      World.isWith(Option.getOrUndefined(yield* Sessions.staffOf(token, "")), { name: "Root", permissions: ["all"] });
      // Being an administrator does not make anybody a customer.
      assert.isFalse(yield* isSignedIn(token));
      assert.strictEqual(yield* answer(signIn({ email: root.email })), "credentials_wrong");
    }),
  );

  test.effect("give out no more than they have", () =>
    Effect.gen(function* () {
      const root = yield* firstAdmin;
      const manager = yield* hire("Manager", ["admins", "support"]);
      const agent = yield* hire("Agent", ["support"]);
      const asManager = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
        answer(operation(effect).pipe(acting(manager.id)));
      assert.strictEqual(
        yield* asManager(Staff.addRole({ name: "Friend", permissions: ["billing"], leavesOut: [] })),
        "permission_not_yours",
      );
      assert.strictEqual(
        yield* asManager(Staff.editRole(root.roleId, { name: "Nothing", permissions: [], leavesOut: [] })),
        "permission_not_yours",
      );
      assert.strictEqual(
        yield* asManager(Staff.edit(agent.id, { ...agent.input, roleId: root.roleId })),
        "permission_not_yours",
      );
      assert.strictEqual(yield* asManager(Staff.removeSecondSteps(root.id)), "permission_not_yours");
      assert.strictEqual(yield* asManager(Staff.sendReset(root.id)), "permission_not_yours");
      assert.strictEqual(yield* asManager(Staff.sendReset(agent.id)), "done");
    }),
  );

  test.effect("are named by their role, with how many keys they have", () =>
    Effect.gen(function* () {
      const root = yield* firstAdmin;
      const agent = yield* hire("Agent", ["support"]);
      const { role } = yield* known(
        Database.use(({ read }) => read.query.admins.findFirst({ where: { id: agent.id }, with: { role: true } })),
      );
      const seen = inquiry(Staff.roleBy(role.id));
      World.isWith(yield* seen, { name: "Agent", admins: [{ id: agent.id, name: "Agent" }], keys: 0 });
      yield* operation(
        Staff.addKey(agent.id, { description: "Script", permissions: ["support"], networks: [], days: 30 }),
      ).pipe(acting(agent.id));
      World.isWith(yield* seen, { keys: 1 });
      // The list says the same of each.
      World.isWith(
        Array.findFirst(yield* inquiry(Staff.roleList), ({ id }) => id === root.roleId).pipe(Option.getOrUndefined),
        {
          admins: [{ id: root.id, name: "Root" }],
          keys: 0,
        },
      );
      yield* operation(
        Staff.removeRole(yield* operation(Staff.addRole({ name: "Nobody", permissions: [], leavesOut: [] }))),
      );
      World.isWith(yield* Effect.flip(inquiry(Staff.roleBy(RoleId.make("00000000-0000-7000-8000-000000000000")))), {
        _tag: "NotFound",
      });
    }),
  );

  test.effect("always keep one who may do everything", () =>
    Effect.gen(function* () {
      const root = yield* firstAdmin;
      const going = (when: DateTime.Utc | null) =>
        answer(
          operation(Departures.leave(root.id, { at: when, heirs: nobody, removesKeys: false })).pipe(acting(root.id)),
        );
      assert.strictEqual(yield* going(null), "admins_full_access");
      // Whoever is to leave soon is not the one who stays.
      const later = DateTime.add(yield* DateTime.now, { days: 1 });
      assert.strictEqual(yield* going(later), "admins_full_access");
      yield* hire("Second", ["all"]);
      assert.strictEqual(yield* going(later), "done");
    }),
  );

  test.effect("cannot shut each other out at the same time", () =>
    Effect.gen(function* () {
      const root = yield* firstAdmin;
      const second = yield* hire("Second", ["all"]);
      const both = yield* Effect.all([leave(root.id), leave(second.id)], { concurrency: 2 });
      assert.sameMembers(both, ["done", "admins_full_access"]);
    }),
  );

  test.effect("lose sessions and keys when they leave", () =>
    Effect.gen(function* () {
      yield* firstAdmin;
      const agent = yield* hire("Agent", ["customers"]);
      const token = yield* agent.signIn;
      const { key } = yield* operation(
        Staff.addKey(agent.id, {
          description: "Script",
          permissions: ["all"],
          networks: [IpNetwork.fromStringUnsafe("192.0.2.0/24")],
          days: null,
        }),
      );
      World.isWith((yield* Staff.ofKey(key, "192.0.2.9")).session, { id: agent.id });
      for (const elsewhere of ["198.51.100.9", "unknown"]) {
        World.isWith(yield* Effect.flip(Staff.ofKey(key, elsewhere)), { why: "network" });
      }
      yield* operation(Departures.leave(agent.id, { at: null, heirs: nobody, removesKeys: false }));
      assert.isTrue(Option.isNone(yield* Sessions.staffOf(token, "")));
      World.isWith(yield* Effect.flip(Staff.ofKey(key, "192.0.2.9")), { why: "unknown" });
      assert.strictEqual(yield* answer(agent.signIn), "account_closed");
      // The key only rests until they are back.
      yield* operation(Staff.comeBack(agent.id));
      World.isWith((yield* Staff.ofKey(key, "192.0.2.9")).session, { id: agent.id });
      yield* operation(Departures.leave(agent.id, { at: null, heirs: nobody, removesKeys: true }));
      yield* operation(Staff.comeBack(agent.id));
      World.isWith(yield* Effect.flip(Staff.ofKey(key, "192.0.2.9")), { why: "unknown" });
    }),
  );

  test.effect("give a program at most what they may do themselves, and the log names its key", () =>
    Effect.gen(function* () {
      yield* firstAdmin;
      const chief = yield* hire("Chief", ["admins.change", "customers"]);
      const { key } = yield* operation(
        Staff.addKey(chief.id, {
          description: "Directory",
          permissions: ["admins.change", "billing"],
          networks: [],
          days: null,
        }),
      );
      const { program, session } = yield* Staff.ofKey(key, here);
      assert.deepStrictEqual(session.permissions, ["admins", "admins.change"]);

      const byProgram = as({ ...inPerson(chief.id, here), program });
      yield* operation(Staff.addRole({ name: "Clerk", permissions: ["admins"], leavesOut: [] })).pipe(byProgram);
      // The administrator could give this away, but the key is not for that.
      const beyond = operation(Staff.addRole({ name: "Desk", permissions: ["customers"], leavesOut: [] }));
      assert.strictEqual(yield* answer(beyond.pipe(byProgram)), "permission_not_yours");
      assert.strictEqual(yield* answer(beyond.pipe(acting(chief.id))), "done");

      const { entries } = yield* inquiry(Logs.activities({ adminId: chief.id, program: "Directory" }));
      assert.deepStrictEqual(
        Array.map(entries, ({ activity, name, program: by }) => [name, by, activity._tag]),
        [["Chief", "Directory", "RecordSaved"]],
      );
    }),
  );

  test.effect("act for customers under their own name", () =>
    Effect.gen(function* () {
      yield* firstAdmin;
      const { id: customerId } = yield* World.addCustomer();
      const agent = yield* hire("Agent", ["customers.act"]);
      const own = yield* agent.signIn;
      const begin = (from: Redacted.Redacted) => Desk.goInto(customerId, agent.id, from).pipe(acting(agent.id));
      const token = yield* begin(own);
      const session = yield* Sessions.customerOf(token, "");
      const { as: seenAs, errand, id } = Option.getOrThrow(session);
      assert.strictEqual(id, customerId);
      assert.strictEqual(seenAs._tag, "Owner");
      World.isWith(errand ?? undefined, { staff: { id: agent.id, name: "Agent" }, mayChange: false });
      assert.isTrue(Option.isNone(yield* Sessions.staffOf(token, "")));
      yield* operation(Sessions.end(own));
      assert.isFalse(yield* isSignedIn(token));

      // What a program began with a key is over when the key is.
      const { id: keyId, key } = yield* operation(
        Staff.addKey(agent.id, { description: "Portal", permissions: ["customers.act"], networks: [], days: null }),
      );
      const { program } = yield* Staff.ofKey(key, here);
      const byProgram = as({ ...inPerson(agent.id, here), program });
      const begun = yield* Desk.goInto(customerId, agent.id, Redacted.make("")).pipe(byProgram);
      assert.isTrue(yield* isSignedIn(begun));
      // It is good where the key is, and as long as the key may do that.
      const changed = (values: Partial<typeof tables.apiKeys.$inferInsert>) =>
        operation(
          Writer.use((writer) => writer.update(tables.apiKeys).set(values).where(eq(tables.apiKeys.id, keyId))),
        );
      yield* changed({ networks: [IpNetwork.fromStringUnsafe("198.51.100.0/24")] });
      assert.isTrue(Option.isSome(yield* Sessions.customerOf(begun, here)));
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(begun, "203.0.113.9")));
      yield* changed({ networks: [], permissions: ["customers"] });
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(begun, here)));
      yield* changed({ permissions: ["customers.act"] });
      assert.isTrue(yield* isSignedIn(begun));
      yield* operation(Staff.removeKey(keyId));
      assert.isFalse(yield* isSignedIn(begun));

      const again = yield* begin(yield* agent.signIn);
      yield* operation(
        Writer.use((writer) =>
          writer.update(tables.roles).set({ permissions: [] }).where(eq(tables.roles.id, agent.input.roleId)),
        ),
      );
      assert.isFalse(yield* isSignedIn(again));

      yield* World.onAccount(customerId, Erasure.close(Erasure.wished));
      assert.strictEqual(yield* answer(begin(yield* agent.signIn)), "account_closed");
    }),
  );
});
