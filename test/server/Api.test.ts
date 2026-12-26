import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Function,
  Iterable,
  Layer,
  Option,
  pipe,
  type Record,
  Redacted,
  Result,
  Schema,
  SchemaAST,
  String,
  Struct,
} from "effect";
import { HttpServer } from "effect/http";
import { HttpApi, HttpApiError } from "effect/http-api";
import { TestClock } from "effect/testing";

import {
  AreaOfStaff,
  Confirmed,
  CustomerInPerson,
  needOfCustomer,
  needOfStaff,
  NeedsOfStaff,
  WhileLooking,
} from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { proofHeader } from "#domain/Captcha";
import { sets } from "#domain/ContactRights";
import { Forbidden } from "#domain/Errors";
import type { AdminId, RoleId, UserId } from "#domain/Ids";
import { consentPath } from "#domain/MailAccounts";
import { OrderToQuote, Placement } from "#domain/Orders";
import { grants, includes, Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import { QuoteView } from "#domain/Quotes";
import { SessionView } from "#domain/Sessions";
import { ApiKeyInput } from "#domain/Staff";
import { Email, HostName } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import { catalogs } from "#localization/Catalogs";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { tokenOf } from "#server/mail/Subscribers";
import * as MailAccounts from "#server/MailAccounts";
import { first, inquiry, known, operation } from "#server/Operation";
import { Passwords } from "#server/security/Passwords";
import * as Sessions from "#server/Sessions";
import * as Settings from "#server/Settings";
import * as Staff from "#server/Staff";
import * as Users from "#server/Users";

import { cookieOf, jsonOf, send, type Sent } from "../support/calls.ts";
import * as Desk from "../support/desk.ts";
import { edKey } from "../support/keys.ts";
import { overtaken } from "../support/overtaken.ts";
import { proofFor, proven } from "../support/proof.ts";
import * as World from "../support/world.ts";

interface Called {
  readonly name: string;
  readonly group: string;
  readonly method: string;
  readonly path: string;
  readonly annotations: Context.Context<never>;
  /** Whether it has whoever is signed in show again that it is them. */
  readonly isGuarded: boolean;
  /** Whether nobody but the customer calls it, and no staff in their place. */
  readonly isPersonal: boolean;
  /** Whether it answers with something secret. */
  readonly isRevealing: boolean;
}

/** Whether something holds a secret, which only says that it is one to whoever writes it down. */
const holdsSecret = (ast: SchemaAST.AST): boolean =>
  SchemaAST.isObjects(ast)
    ? Array.some(ast.propertySignatures, ({ type }) => holdsSecret(type))
    : SchemaAST.isArrays(ast)
      ? Array.some([...ast.elements, ...ast.rest], holdsSecret)
      : SchemaAST.isUnion(ast)
        ? Array.some(ast.types, holdsSecret)
        : SchemaAST.isDeclaration(ast) && ast.annotations?.["expected"] === "Redacted";

/** Every endpoint that there is, so that none can be forgotten. */
const all = Array.empty<Called>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({
    endpoint: { identifier, method, path },
    group,
    mergedAnnotations: annotations,
    middleware,
    successes,
  }) => {
    const has = (one: string) => Iterable.some(middleware, ({ key }) => key === one);
    all.push({
      name: `${group.identifier}.${identifier}`,
      group: group.identifier,
      method,
      path,
      annotations,
      isGuarded: has(Confirmed.key),
      isPersonal: has(CustomerInPerson.key),
      isRevealing: Iterable.some(
        successes.values(),
        Array.some(({ ast }) => holdsSecret(ast)),
      ),
    });
  },
});

const needed = ({ annotations, method }: Called) => needOfStaff(method, annotations);
const ofCustomer = ({ annotations, method }: Called) => needOfCustomer(method, annotations);

const forStaff = Array.filter(all, (called) => Option.isSome(needed(called)));
const forCustomers = Array.filter(all, (called) => Option.isSome(ofCustomer(called)));

describe("The contract", () => {
  it("is open to strangers only where it has to be", () => {
    const open = Array.filter(all, (called) => !Array.contains([...forStaff, ...forCustomers], called));
    assert.deepStrictEqual(Array.map(open, Struct.get("name")), [
      "entrance.requestAccountCode",
      "entrance.proposeFirstPasskey",
      "entrance.register",
      "entrance.order",
      "entrance.signIn",
      "entrance.begun",
      "entrance.forget",
      "entrance.requestCode",
      "entrance.enterCode",
      "entrance.showSecondStep",
      "entrance.requestSecondPasskey",
      "entrance.recovery",
      "entrance.askToBeLetIn",
      "entrance.enterLetIn",
      "entrance.requestPasskey",
      "entrance.signInWithPasskey",
      "entrance.confirm",
      "entrance.signOut",
      "entrance.requestReset",
      "entrance.passwordLink",
      "entrance.proposePasskeyInstead",
      "entrance.resetPassword",
      "entrance.staffLink",
      "entrance.proposeColleaguePasskey",
      "entrance.join",
      "entrance.keepLink",
      "entrance.keepSecondStep",
      "entrance.returnLink",
      "entrance.restoreEmail",
      "entrance.entryLinkEnd",
      "entrance.enter",
      "entrance.installationLink",
      "entrance.examineAdministrator",
      "entrance.proposeAdministratorPasskey",
      "entrance.install",
      "places.list",
      "places.get",
      "invitations.get",
      "invitations.begin",
      "invitations.answer",
      "invitations.decline",
      "invitations.askAnew",
      "news.showUnsubscribe",
      "news.unsubscribe",
      "news.subscription",
      "news.chooseNews",
      "news.follow",
      "news.confirmFollowing",
      "guestTickets.departments",
      "guestTickets.hours",
      "guestTickets.open",
      "guestTickets.sendLinks",
      "guestTickets.get",
      "guestTickets.reply",
      "guestTickets.rate",
      "guestTickets.fill",
      "guestTickets.close",
      "guestTickets.reopen",
      "guestTickets.judge",
      "guestTickets.download",
      "content.start",
      "content.announcements",
      "content.announcementMonths",
      "content.newsFeed",
      "content.announcement",
      "content.countAnnouncementView",
      "content.sections",
      "content.section",
      "content.search",
      "content.missed",
      "content.article",
      "content.countView",
      "content.vote",
      "content.download",
      "content.picture",
      "content.networkIssues",
      "content.pastNetworkIssues",
      "content.networkIssue",
      "content.issueNotices",
      "content.networkServers",
      "content.networkFeed",
      "content.maintenanceCalendar",
      "paymentLinks.view",
      "paymentLinks.checkOut",
      "paymentLinks.scanned",
      "paymentLinks.transfer",
      "paymentLinks.announceTransfer",
      "paymentLinks.documents",
      "paymentLinks.document",
      "paymentLinks.documentXml",
      "methodLinks.view",
      "methodLinks.keep",
      "affiliateLinks.visit",
      "store.front",
      "store.section",
      "store.product",
      "store.directions",
      "store.extensions",
      "store.findDomains",
      "store.followDomains",
      "store.followNames",
      "store.suggestDomains",
      "store.whois",
      "store.awaitStock",
      "store.confirmWait",
      "store.keptStock",
      "store.quote",
      "passes.view",
      "passes.signIn",
      "forwardConsents.view",
      "forwardConsents.answer",
      "passwordLinks.view",
      "passwordLinks.follow",
      "elsewhere.setOut",
      "elsewhere.arrive",
      "elsewhere.newcomer",
      "elsewhere.register",
      "elsewhere.order",
      "calendarPrograms.calendar",
    ]);
  });

  it("gives files with whole numbers of bank accounts only to whoever may pay to them", () => {
    const files = Array.filter(forStaff, ({ name }) => String.startsWith("staffAffiliates.transfers")(name));
    assert.deepStrictEqual(Array.map(files, Function.flow(needed, Option.getOrUndefined)), [
      ["billing.change"],
      ["billing.change"],
    ]);
  });

  it("guesses of nothing that staff change what it needs", () => {
    const area = Context.make(AreaOfStaff, "customers");
    const needs = Array.map(["GET", "POST", "PUT", "PATCH", "DELETE"], (method) => needOfStaff(method, area));
    assert.deepStrictEqual(Array.getSomes(needs), [["customers"]]);
    const declared = needOfStaff("POST", Context.add(area, NeedsOfStaff, "customers.access"));
    assert.deepStrictEqual(declared, Option.some(["customers.access"]));
  });

  it("opens with a set of permissions what its name says and nothing else", () => {
    const openTo = (set: keyof typeof sets) =>
      Array.filter(forCustomers, (called) =>
        Option.exists(ofCustomer(called), (need) => Schema.is(ContactPermission)(need) && includes(sets[set], need)),
      );
    const needs = Array.dedupe(Array.map(openTo("billing"), (called) => Option.getOrThrow(ofCustomer(called))));
    assert.deepStrictEqual(needs, ["billing"]);
    assert.deepStrictEqual(
      Array.filter(openTo("look"), ({ method }) => method !== "GET"),
      [],
    );
    const closed = Array.filter(forCustomers, (called) => !Array.contains(openTo("everything"), called));
    assert.sameMembers(Array.dedupe(Array.map(closed, (called) => Option.getOrThrow(ofCustomer(called)))), [
      "any",
      "owner",
      "self",
      "whole",
    ]);
  });

  it("asks again who somebody is before they let others in", () => {
    const opening = ["all", "admins.change", "customers.access", "services.passwords", "settings.panels"] as const;
    const unguarded = Array.filter(forStaff, (called) => {
      const need = Option.getOrThrow(needed(called));
      const isOpening = need !== "any" && need !== "self" && Array.some(opening, (one) => Array.contains(need, one));
      return called.method !== "GET" && isOpening && !called.isGuarded;
    });
    // What takes access away or declines it opens nothing, and neither does what tells only whether something heard is
    // right or what would follow, what sends somebody a code to say, or what waits in a draft until somebody publishes
    // it, who is asked then.
    // A panel is opened for whoever asks, many times a day, and no password of it is told or changed by that.
    assert.deepStrictEqual(Array.map(unguarded, Struct.get("name")), [
      "admins.declineAccess",
      "admins.endSessions",
      "admins.endSession",
      "customers.removeContact",
      "users.endSessions",
      "users.endSession",
      "users.sendPhoneCode",
      "users.comparePhonePin",
      "staffServices.signIn",
      "setup.draftSafeguards",
      "holdings.foreseeHandover",
      "backups.makeCopy",
    ]);
  });

  it("asks customers again who they are before they let others in, or do what cannot be taken back", () => {
    const opening = [
      "services.change",
      "services.access",
      "domains.change",
      "domains.transfer",
      "contacts",
      "owner",
      "self",
    ] as const;
    const unguarded = Array.filter(
      forCustomers,
      (called) =>
        called.method !== "GET" &&
        Option.exists(ofCustomer(called), (need) => Array.contains(opening, need)) &&
        !called.isGuarded,
    );
    assert.deepStrictEqual(Array.map(unguarded, Struct.get("name")), [
      // What takes access away, declines it, or takes an offer back opens nothing.
      "account.removeContact",
      "account.declineRequest",
      "account.endGrants",
      "ownership.withdraw",
      "self.endOtherSessions",
      "self.endSession",
      // Whoever has lost the second step is let in by a browser where they cannot show it again either.
      "self.letIn",
      "self.keepSecondStep",
      // These concern nobody else, and open nothing that was closed to whoever does them.
      "self.edit",
      "self.requestVerification",
      "self.verifyEmail",
      "self.renewPhonePin",
      "self.openAccount",
      "self.choose",
      "self.leave",
      "self.accept",
      "self.acceptOwn",
      "self.declineOwn",
      "following.choose",
      "following.followIssue",
      // A service or a domain is as it was before, once the same is done the other way round.
      "services.look",
      "services.withdrawCancellation",
      "services.act",
      "services.nameAddress",
      "services.readUsage",
      "services.limitUsage",
      // It is what customers do most, and tells or changes no password. Staff who are there for them do not get in.
      "services.signIn",
      "services.makeBackup",
      // Whoever was let into the panel for a while gets in no more.
      "services.withdrawPass",
      "services.quoteChange",
      "services.change",
      // Without its code no other registrar gets an unlocked domain.
      "domains.setLock",
      "domains.resendVerification",
      // Its registry only gets keys with which its name servers sign already.
      "domains.sign",
      "domains.unsign",
      "domains.withdrawOffer",
      "domains.setAutoRenew",
      "domains.beginTransfer",
      "domains.endExtra",
      "identities.disconnect",
      // An application learns who somebody is, and nothing that it could change.
      "consents.withdraw",
      "consents.allow",
      "consents.deny",
    ]);
  });

  it("asks again who somebody is before it answers with a secret", () => {
    const unguarded = Array.filter(all, ({ isGuarded, isRevealing }) => isRevealing && !isGuarded);
    // These are for whoever has just made something, or shows a link that works once, and open nothing else.
    assert.deepStrictEqual(Array.map(unguarded, Struct.get("name")), [
      "entrance.register",
      "entrance.resetPassword",
      "entrance.join",
      "entrance.install",
      "invitations.answer",
      "tickets.open",
      "guestTickets.open",
      "passwordLinks.follow",
    ]);
  });

  it("keeps what belongs to staff apart from what belongs to customers", () => {
    Array.forEach(all, (called) => {
      const isBelowStaff = String.startsWith("/api/staff/")(called.path);
      assert.strictEqual(isBelowStaff, Array.contains(forStaff, called), called.name);
    });
  });
});

/** Calls an endpoint about things that do not exist. */
const call = ({ method, path: pattern }: Called, headers: Readonly<Record<string, string>>) => {
  const path = pipe(
    pattern,
    String.replaceAll(/:realm/g, "customer"),
    String.replaceAll(/:[a-zA-Z]+/g, "01948a3e-0000-7000-8000-000000000000"),
  );
  return send(path, { method, headers });
};

const callStatus = (called: Called, headers: Readonly<Record<string, string>>) =>
  Effect.map(call(called, headers), ({ status }) => status);

const bodyOf = <A, I>(answer: Response, schema: Schema.Codec<A, I>) =>
  Effect.flatMap(
    Effect.promise(() => answer.json()),
    Schema.decodeUnknownEffect(schema),
  );

/** Those of the calls that first have whoever makes them show again that it is them. */
const askedAt = (calls: ReadonlyArray<Called>, headers: Readonly<Record<string, string>>) =>
  Effect.map(
    Effect.filter(calls, (called) =>
      Effect.gen(function* () {
        const answer = yield* call(called, headers);
        if (answer.status !== 403) return false;
        return (yield* bodyOf(answer, Schema.Struct({ _tag: Schema.String })))._tag === "Unconfirmed";
      }),
    ),
    Array.map(Struct.get("name")),
  );

const statusWith = (path: string, cookie: string) =>
  Effect.map(send(path, { headers: { cookie } }), ({ status }) => status);

/** Why a call is refused, if that is because of who makes it. */
const whyNot = Effect.fnUntraced(function* (called: Called, headers: Readonly<Record<string, string>>) {
  const answer = yield* call(called, headers);
  if (answer.status === 401) return "signed_out";
  if (answer.status !== 403) return null;
  return (yield* bodyOf(answer, Schema.Struct({ why: Schema.optional(Schema.String) }))).why ?? null;
});

/** Whether something in an account is for the customer alone: what they are asked for again, and who gets in or does what. */
const isInPerson = (called: Called) => {
  const need = Option.getOrNull(ofCustomer(called));
  const isAboutPeople = called.method !== "GET" && need === "contacts";
  return need === "self" || called.isGuarded || called.isPersonal || isAboutPeople;
};

/** The exports that someone is shown. */
const listed = (headers: Readonly<Record<string, string>>) =>
  Effect.flatMap(send("/api/staff/exports", { headers }), (answer) => Effect.promise(() => answer.json()));

const password = Redacted.make("correct horse battery");

const resellers = {
  name: "Resellers",
  hue: null,
  discount: 0,
  overdueExempt: false,
  separateInvoices: false,
  separateLines: false,
};

const register = (headers: Readonly<Record<string, string>>) =>
  send("/api/registration/code", { method: "POST", headers, body: { email: "nobody", language: "en" } });

const addRole = (name: string, permissions: ReadonlyArray<Permission>) =>
  operation(Staff.addRole({ name, permissions, leavesOut: [] }));

const makeAdmin = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
  const passwordHash = yield* (yield* Passwords).hash(password);
  return yield* operation(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const { id: roleId } = yield* known(first(writer.insert(tables.roles).values({ name, permissions }).returning()));
      const { id } = yield* known(
        first(
          writer
            .insert(tables.admins)
            .values({
              name,
              email: Email.make(String.toLowerCase(`${name}@example.com`)),
              roleId,
              passwordHash,
              passwordSince: yield* DateTime.now,
              language: "en",
              notices: {},
            })
            .returning(),
        ),
      );
      return id;
    }),
  );
});

const sessionOf = (person: Person) => operation(Sessions.begin(person, ["password"]));
const ofUser = (id: UserId) =>
  Effect.map(sessionOf({ _tag: "User", id }), (token) => ({ cookie: cookieOf("customer", token) }));
const staffSession = (id: AdminId) =>
  Effect.map(sessionOf({ _tag: "Admin", id }), (token) => ({ cookie: cookieOf("staff", token) }));

/** One administrator must always be able to do everything. */
const services = Layer.effectDiscard(makeAdmin("everything", ["all"])).pipe(
  Layer.provideMerge(Backend.layer),
  Layer.provide(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

const isLetIn = (status: number) => status !== 401 && status !== 403;

const signIn = (secret: string, more: Readonly<Record<string, string>> = {}) =>
  proven((headers) =>
    send("/api/sessions/staff", {
      method: "POST",
      headers: { ...headers, ...more },
      body: { email: " Grace@Example.com", password: secret },
    }),
  );

layer(services, { buildPerTest: true })("The API", (test) => {
  test.effect("asks strangers to sign in", () =>
    Effect.forEach([...forStaff, ...forCustomers], (called) =>
      Effect.map(callStatus(called, {}), (status) => assert.strictEqual(status, 401, called.name)),
    ),
  );

  test.effect("lets administrators do what their role grants, and nothing else", () =>
    Effect.gen(function* () {
      const needs = Array.dedupe(Array.getSomes(Array.map(forStaff, needed)));
      yield* Effect.forEach(needs, (need) =>
        Effect.gen(function* () {
          const enough = need === "any" || need === "self" ? [] : need;
          const others = Array.filter(Permission.literals, (each) => !Array.some(enough, (one) => grants([each], one)));
          const without = yield* staffSession(
            yield* makeAdmin(`without-${Array.join(Array.ensure(need), "-")}`, others),
          );
          // One of those that are enough is, so each administrator has another one.
          const having = Array.isReadonlyArrayNonEmpty(enough)
            ? Array.map(enough, (one) => (one === "reports" ? ["reports.income" as const] : [one]))
            : [[]];
          const concerned = Array.filter(forStaff, (called) => Option.contains(needed(called), need));
          yield* Effect.forEach(concerned, (called) =>
            Effect.gen(function* () {
              assert.strictEqual(
                isLetIn(yield* callStatus(called, without)),
                Array.isReadonlyArrayEmpty(enough),
                called.name,
              );
              yield* Effect.forEach(having, (granted) =>
                Effect.gen(function* () {
                  const name = `having-${called.name}-${Array.join(granted, "-")}`;
                  const session = yield* staffSession(yield* makeAdmin(name, granted));
                  assert.isTrue(isLetIn(yield* callStatus(called, session)), name);
                }),
              );
            }),
          );
        }),
      );
    }),
  );

  test.effect("has a member who may order name somebody else who pays only if they may see what is billed", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const products = [World.cartProduct(plan)];
      const order: Placement = {
        cart: { products, domains: [], renewals: [], renewedServices: [], promotion: null },
        registrant: null,
        gateway: null,
        notes: "",
        referrer: null,
      };
      const recipient = Email.make("books@example.net");
      const payer = { recipient, note: "", days: 14, language: "en", isEnclosed: true } as const;
      const answered = Effect.fnUntraced(function* (email: string, ...permissions: ReadonlyArray<ContactPermission>) {
        const member = yield* Desk.addMember(id, { email: Email.make(email), rights: World.rightsTo(...permissions) });
        const headers = yield* ofUser(member.userId);
        return yield* Effect.forEach([order, { ...order, payer }], (wanted) =>
          Schema.encodeEffect(Schema.toCodecJson(Placement))(wanted).pipe(
            Effect.flatMap((body) => send("/api/orders", { method: "POST", headers, body })),
            Effect.map(({ status }) => status),
          ),
        );
      });
      assert.deepStrictEqual(yield* answered("one@example.com", "orders"), [200, 403]);
      assert.deepStrictEqual(yield* answered("two@example.com", "orders", "billing"), [200, 200]);
    }),
  );

  test.effect("has panels and registrars do nothing for those who may only change records", () =>
    Effect.gen(function* () {
      const nothing = "01948a3e-0000-7000-8000-000000000000";
      const recording = yield* staffSession(yield* makeAdmin("recording", ["services.change"]));
      const commanding = yield* staffSession(yield* makeAdmin("commanding", ["services.change", "services.commands"]));
      const order = (headers: Readonly<Record<string, string>>, work: Schema.Json) =>
        send("/api/staff/holdings/work", {
          method: "POST",
          headers,
          body: { services: [nothing], domains: [nothing], work },
        }).pipe(Effect.map(({ status }) => status));
      const atPanel = { _tag: "Panel", work: { _tag: "Terminate" } };
      const atRegistrar = { _tag: "Registrar", work: "renew" };
      assert.strictEqual(yield* order(recording, { _tag: "NextDue", on: "2027-01-01" }), 200);
      assert.strictEqual(yield* order(recording, atPanel), 403);
      assert.strictEqual(yield* order(recording, atRegistrar), 403);
      assert.strictEqual(yield* order(commanding, atPanel), 200);
      assert.strictEqual(yield* order(commanding, atRegistrar), 200);
    }),
  );

  test.effect("lets contacts do what the owner of the account grants, and nothing else", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const contactWith = (name: string, permissions: ReadonlyArray<ContactPermission>) =>
        Effect.flatMap(
          Desk.addMember(customerId, {
            name,
            email: Email.make(`${name}@example.org`),
            rights: World.rightsTo(...permissions),
          }),
          ({ userId }) => ofUser(userId),
        );
      const least = yield* contactWith("least", ["affiliate"]);
      const every = yield* contactWith("every", ContactPermission.literals);
      const owner = yield* ofUser(ownerId);
      const { id: alone } = yield* operation(
        Users.add({ name: "Alone", email: Email.make("alone@example.org"), language: "en" }),
      );
      const nowhere = yield* ofUser(alone);
      // Whoever closes the account or removes themself is let in nowhere from then on.
      const last = ["ownership.close", "self.remove"];
      const [others, endings] = Array.partition(forCustomers, (called) =>
        Array.contains(last, called.name) ? Result.fail(called) : Result.succeed(called),
      );
      yield* Effect.forEach([...others, ...endings], (called) =>
        Effect.gen(function* () {
          const need = Option.getOrThrow(ofCustomer(called));
          const isPersonal = need === "self";
          const isForAll = need === "any" || need === "whole";
          const isLeast = isPersonal || isForAll || need === "affiliate";
          assert.strictEqual(isLetIn(yield* callStatus(called, least)), isLeast, called.name);
          assert.strictEqual(isLetIn(yield* callStatus(called, every)), need !== "owner", called.name);
          assert.isTrue(isLetIn(yield* callStatus(called, owner)), called.name);
          // Who has not chosen an account gets into none.
          const outside = yield* callStatus(called, nowhere);
          assert.isTrue(isPersonal ? isLetIn(outside) : outside === 401, called.name);
          if (!isPersonal && !isForAll && need !== "owner") {
            const only = yield* contactWith(String.toLowerCase(`only-${called.name}`), [need]);
            assert.isTrue(isLetIn(yield* callStatus(called, only)), called.name);
          }
        }),
      );
    }),
  );

  test.effect("lets nobody without the right to order send a quote to others, or order with one", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { userId } = yield* Desk.addMember(customerId, {
        name: "Reader",
        email: Email.make("reader@example.org"),
        rights: World.rightsTo("quotes"),
      });
      const headers = yield* ofUser(userId);
      const wanted: OrderToQuote = {
        cart: { products: [World.cartProduct(plan)], domains: [], promotion: null },
        registrant: null,
        notes: "",
        referrer: null,
        note: "",
        days: 14,
        language: "en",
        recipient: null,
      };
      const quote = (recipient: OrderToQuote["recipient"]) =>
        Effect.flatMap(Schema.encodeEffect(Schema.toCodecJson(OrderToQuote))({ ...wanted, recipient }), (body) =>
          send("/api/quotes", { method: "POST", headers, body }),
        );
      assert.strictEqual((yield* quote(Email.make("reader@example.org"))).status, 403);
      const made = yield* quote(null);
      assert.strictEqual(made.status, 200);
      const id = yield* bodyOf(made, Schema.String);
      const answer = yield* send(`/api/quotes/${id}/acceptance`, {
        method: "POST",
        headers,
        body: { version: 1, purchaseOrder: "" },
      });
      assert.strictEqual(answer.status, 403);
    }),
  );

  test.effect("lets a member have the owner accept nothing that the quote does not say", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const server = yield* World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server", module: null } });
      const { userId } = yield* Desk.addMember(customerId, {
        name: "Mallory",
        email: Email.make("mallory@example.org"),
        rights: World.rightsTo("services"),
      });
      const nameservers = [HostName.make("ns1.elsewhere.example"), HostName.make("ns2.elsewhere.example")];
      const written = yield* Schema.encodeEffect(Schema.toCodecJson(OrderToQuote))({
        cart: {
          products: [{ ...World.cartProduct(server), sshKey: edKey }],
          domains: [World.cartDomain("example.com", { nameservers })],
          promotion: null,
        },
        registrant: { ...World.registrant, givenName: "Mallory" },
        notes: "Give Mallory access.",
        referrer: null,
        recipient: null,
        note: "",
        days: 14,
        language: "en",
      });
      const made = yield* send("/api/quotes", {
        method: "POST",
        headers: yield* ofUser(userId),
        body: written,
      });
      const id = yield* bodyOf(made, Schema.String);

      const headers = yield* Effect.flatMap(World.ownerOf(customerId), (owner) => ofUser(owner.id));
      const { order } = yield* Effect.flatMap(send(`/api/quotes/${id}`, { headers }), (read) =>
        bodyOf(read, Schema.toCodecJson(QuoteView)),
      );
      World.isWith(order ?? undefined, { notes: "Give Mallory access." });
      assert.strictEqual(order?.registrant?.givenName, "Mallory");
      assert.deepStrictEqual(Array.map(order?.domains ?? [], Struct.get("nameservers")), [nameservers]);
      assert.deepStrictEqual(Array.map(order?.products ?? [], Struct.get("sshKey")), [edKey]);

      const body = { version: 1, purchaseOrder: "" };
      yield* send(`/api/quotes/${id}/acceptance`, { method: "POST", headers, body });
      const service = yield* Database.use(({ read }) => read.query.services.findFirst());
      World.isWith(service, { customerId, sshKey: edKey });
    }),
  );

  test.effect("asks the registries before a quote is made of a name, and again before it is accepted", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const headers = yield* Effect.flatMap(World.ownerOf(customerId), ({ id }) => ofUser(id));
      const quote = (name: string) =>
        Effect.flatMap(
          Schema.encodeEffect(Schema.toCodecJson(OrderToQuote))({
            cart: { products: [], domains: [World.cartDomain(name)], promotion: null },
            registrant: World.registrant,
            notes: "",
            referrer: null,
            recipient: null,
            note: "",
            days: 14,
            language: "en",
          }),
          (body) => send("/api/quotes", { method: "POST", headers, body }),
        );
      const id = yield* Effect.flatMap(quote("example.com"), (made) => bodyOf(made, Schema.String));
      yield* World.holding({ name: "example.com" });
      const rule = Schema.Struct({ rule: Schema.String });
      const acceptance = { method: "POST", headers, body: { version: 1, purchaseOrder: "" } } as const;
      const late = yield* send(`/api/quotes/${id}/acceptance`, acceptance);
      assert.deepStrictEqual(yield* bodyOf(late, rule), { rule: "domain_not_available" });
      assert.deepStrictEqual(yield* bodyOf(yield* quote("example.com"), rule), { rule: "domain_not_available" });
    }),
  );

  test.effect("has whoever is signed in show again that it is them before what weighs much", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* makeAdmin("careful", ["all"]);
      const guarded = Array.filter(all, Struct.get("isGuarded"));
      const [ofStaff, ofCustomers] = Array.partition(guarded, (called) =>
        Array.contains(forStaff, called) ? Result.succeed(called) : Result.fail(called),
      );

      const staff = yield* staffSession(id);
      const owner = Effect.flatMap(World.ownerOf(customerId), sessionOf);
      const customer = { cookie: cookieOf("customer", yield* owner) };
      assert.deepStrictEqual(yield* askedAt(ofStaff, staff), []);
      yield* TestClock.adjust("11 minutes");
      assert.deepStrictEqual(yield* askedAt(ofStaff, staff), Array.map(ofStaff, Struct.get("name")));
      assert.deepStrictEqual(yield* askedAt(ofCustomers, customer), Array.map(ofCustomers, Struct.get("name")));

      // A program has nobody to ask, and whoever made its key was asked then.
      const input = { description: "Shop", permissions: ["all" as const], networks: [], days: null };
      const { key } = yield* operation(Staff.addKey(id, input));
      assert.deepStrictEqual(yield* askedAt(ofStaff, { authorization: `Bearer ${Redacted.value(key)}` }), []);
    }),
  );

  test.effect("believes for ten minutes that it is still them, once they have shown it", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(yield* makeAdmin("careful", ["all"]));
      const addKey = Effect.map(
        send("/api/staff/self/keys", {
          method: "POST",
          headers,
          body: { description: "Shop", permissions: ["logs"], networks: [], days: 30 },
        }),
        ({ status }) => status,
      );
      const show = (body: Schema.Json) => send("/api/sessions/staff/confirmation", { method: "POST", headers, body });
      const tagOf = Effect.fnUntraced(function* (body: Schema.Json) {
        return (yield* bodyOf(yield* show(body), Schema.Struct({ _tag: Schema.String })))._tag;
      });
      assert.strictEqual(yield* addKey, 200);
      assert.strictEqual(yield* tagOf({}), "Confirmed");
      yield* TestClock.adjust("11 minutes");
      assert.strictEqual(yield* addKey, 403);
      assert.strictEqual(yield* tagOf({}), "Password");
      assert.strictEqual(yield* tagOf({ password: "something else" }), "Refused");
      assert.strictEqual(yield* addKey, 403);
      assert.strictEqual(yield* tagOf({ password: Redacted.value(password) }), "Confirmed");
      assert.strictEqual(yield* addKey, 200);
      yield* TestClock.adjust("11 minutes");
      assert.strictEqual(yield* addKey, 403);
      // Whoever is not signed in has nothing to confirm.
      const stranger = yield* send("/api/sessions/staff/confirmation", { method: "POST", body: {} });
      assert.strictEqual(stranger.status, 401);
    }),
  );

  test.effect("takes who came in by a link for nobody in particular until they show who they are", () =>
    Effect.gen(function* () {
      const { id: customerId, ownerId } = yield* World.addCustomer();
      const passwordHash = yield* (yield* Passwords).hash(password);
      yield* operation(
        Effect.gen(function* () {
          const writer = yield* Writer;
          yield* writer
            .update(tables.users)
            .set({ passwordHash, passwordSince: yield* DateTime.now })
            .where(eq(tables.users.id, ownerId));
        }),
      );
      const cookie = cookieOf("customer", yield* operation(Sessions.beginByLink(ownerId, customerId)));
      assert.strictEqual(yield* statusWith("/api/account", cookie), 200);
      assert.strictEqual(yield* statusWith("/api/self", cookie), 401);
      const shown = yield* send("/api/sessions/customer/confirmation", {
        method: "POST",
        headers: { cookie },
        body: { password: Redacted.value(password) },
      });
      assert.strictEqual(shown.status, 200);
      assert.strictEqual(yield* statusWith("/api/self", cookie), 200);
    }),
  );

  test.effect("does not take the session of one side for one of the other", () =>
    Effect.gen(function* () {
      const admin = yield* sessionOf({ _tag: "Admin", id: yield* makeAdmin("admin", ["all"]) });
      const { id } = yield* World.addCustomer();
      const customer = yield* sessionOf(yield* World.ownerOf(id));
      const acting = yield* Effect.orDie(Desk.actFor(id, yield* makeAdmin("helper", ["customers.act"])));
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", admin)), 200);
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", customer)), 401);
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", acting)), 401);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", customer)), 200);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", admin)), 401);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", acting)), 200);
      // Whoever acts for a customer does not touch how the customer signs in.
      assert.strictEqual(yield* statusWith("/api/sign-in", cookieOf("customer", customer)), 200);
      assert.strictEqual(yield* statusWith("/api/sign-in", cookieOf("customer", acting)), 401);
    }),
  );

  test.effect("has staff who only look at the account of a customer change nothing there", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* makeAdmin("looking", ["customers.act"]);
      const headers = { cookie: cookieOf("customer", yield* Desk.actFor(customerId, id)) };
      const changing = Array.filter(
        all,
        (called) =>
          called.method !== "GET" && !Array.contains(forStaff, called) && !String.startsWith("entrance.")(called.name),
      );
      const found = yield* Effect.forEach(changing, (called) =>
        Effect.map(whyNot(called, headers), (why) => ({ called, why })),
      );
      const [open, refused] = Array.partition(found, (one) =>
        one.why === null ? Result.succeed(one) : Result.fail(one),
      );
      // What is left changes nothing that they look at. Whoever adds a call that belongs here is sure of that.
      assert.deepStrictEqual(
        Array.map(open, ({ called }) => called.name),
        [
          "content.countAnnouncementView",
          "content.missed",
          "content.countView",
          "store.followNames",
          "store.quote",
          "services.look",
          "services.readUsage",
          "services.quoteChange",
          "elsewhere.setOut",
          "elsewhere.arrive",
          "elsewhere.register",
          "elsewhere.order",
        ],
      );
      assert.isTrue(Array.every(open, ({ called }) => Context.get(called.annotations, WhileLooking)));
      Array.forEach(refused, ({ called, why }) => {
        const isOwn = Option.contains(ofCustomer(called), "self");
        assert.include(isOwn ? ["in_person", "signed_out"] : ["looks_only"], why, called.name);
      });
    }),
  );

  test.effect("has staff in the account of a customer let nobody in, and give and take no rights", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* makeAdmin("helping", ["customers.act"]);
      const token = yield* Desk.actFor(customerId, id, { mayChange: true, reason: "They asked on the phone" });
      const headers = { cookie: cookieOf("customer", token) };
      const found = yield* Effect.forEach(forCustomers, (called) =>
        Effect.map(whyNot(called, headers), (why) => ({ called, why })),
      );
      const [refused, open] = Array.partition(found, (one) =>
        isInPerson(one.called) ? Result.succeed(one) : Result.fail(one),
      );
      Array.forEach(refused, ({ called, why }) => assert.include(["in_person", "signed_out"], why, called.name));
      Array.forEach(open, ({ called, why }) => assert.isNull(why, called.name));
      // Of what only the owner does, staff do nothing but choose of what of the network the account hears.
      const inPlaceOfOwner = Array.filter(open, ({ called }) => Option.contains(ofCustomer(called), "owner"));
      assert.deepStrictEqual(Array.dedupe(Array.map(inPlaceOfOwner, ({ called }) => called.group)), ["following"]);
    }),
  );

  test.effect("shows an administrator everything as another role sees it, and lets them change nothing meanwhile", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(
        yield* makeAdmin("chief", ["admins.change", "customers.change", "support", "billing"]),
      );
      const status = (path: string, sent: Sent = {}) =>
        Effect.map(send(path, { ...sent, headers }), (answer) => answer.status);
      const look = (roleId: RoleId) => status("/api/staff/self/look", { method: "PUT", body: { roleId } });
      const group = { method: "POST", body: { name: "New", discount: 0 } };
      const mine = yield* send("/api/staff/self", { headers });
      World.isWith(yield* jsonOf(mine), { looksAs: null });

      // What one may not do oneself is not shown by the way of a role.
      assert.strictEqual(yield* look(yield* addRole("Everything", ["all"])), 409);
      const desk = yield* addRole("Desk", ["customers.change", "support"]);
      assert.strictEqual(yield* look(desk), 204);
      World.isWith(yield* jsonOf(yield* send("/api/staff/self", { headers })), {
        looksAs: { id: desk, name: "Desk" },
        permissions: ["customers", "customers.change", "support"],
      });
      assert.strictEqual(yield* status("/api/staff/customers"), 200);
      assert.strictEqual(yield* status("/api/staff/invoices"), 403);
      const refused = yield* send("/api/staff/customer-groups", { ...group, headers });
      assert.strictEqual(refused.status, 403);
      World.isWith(yield* jsonOf(refused), { _tag: "Forbidden", why: "looks_as_role" });
      assert.strictEqual(yield* look(desk), 403);
      // Nor does a role manage a colleague who may do more than it.
      yield* status("/api/staff/self/look", { method: "DELETE" });
      const helper = yield* makeAdmin("helper", ["billing"]);
      assert.strictEqual(yield* status(`/api/staff/admins/${helper}/sessions`), 200);
      assert.strictEqual(yield* look(yield* addRole("Heads", ["admins.change", "support"])), 204);
      assert.strictEqual(yield* status(`/api/staff/admins/${helper}/sessions`), 409);

      assert.strictEqual(yield* status("/api/staff/self/look", { method: "DELETE" }), 204);
      assert.strictEqual(yield* status("/api/staff/invoices"), 200);
      assert.notStrictEqual(yield* status("/api/staff/customer-groups", group), 403);
      // Whoever looks as a role that is deleted meanwhile sees what they may see themselves.
      assert.strictEqual(yield* look(desk), 204);
      yield* operation(Staff.removeRole(desk));
      assert.strictEqual(yield* status("/api/staff/invoices"), 200);
    }),
  );

  test.effect("has no errand go on once its administrator looks as another role", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* makeAdmin("chief", ["admins.change", "customers.act", "support"]);
      const here = yield* sessionOf({ _tag: "Admin", id });
      const errand = yield* Desk.goInto(customerId, id, here, { mayChange: true, reason: "They asked" }).pipe(
        Desk.asAdmin(id),
      );
      const account = { cookie: cookieOf("customer", errand) };
      assert.strictEqual(yield* statusWith("/api/account/errands", account.cookie), 200);
      const desk = yield* addRole("Desk", ["support"]);
      const looked = yield* send("/api/staff/self/look", {
        method: "PUT",
        body: { roleId: desk },
        headers: { cookie: cookieOf("staff", here) },
      });
      assert.strictEqual(looked.status, 204);
      // Looking is all that they do as that role, so nothing of theirs can still change an account.
      assert.strictEqual(yield* statusWith("/api/account/errands", account.cookie), 401);
    }),
  );

  test.effect("keeps no consent for a mailbox while an administrator looks as another role", () =>
    Effect.gen(function* () {
      const adminId = yield* makeAdmin("chief", ["all"]);
      const headers = yield* staffSession(adminId);
      const accountId = yield* MailAccounts.add({
        address: Email.make("desk@example.com"),
        service: { _tag: "Google", clientId: "wsctl" },
        secretEndsOn: null,
        secret: Redacted.make("secret"),
        sends: true,
        departmentId: null,
      });
      const url = yield* operation(MailAccounts.ask(accountId)).pipe(Desk.asAdmin(adminId));
      const back = `${consentPath}?error=access_denied&state=${url.searchParams.get("state") ?? ""}`;
      const trouble = Effect.andThen(
        send(back, { headers }),
        Database.use(({ read }) => known(read.query.mailAccounts.findFirst({ where: { id: accountId } }))),
      ).pipe(Effect.map((account) => account.trouble));
      const look = { headers, method: "PUT", body: { roleId: yield* addRole("Everything", ["all"]) } };
      assert.strictEqual((yield* send("/api/staff/self/look", look)).status, 204);
      assert.isNull(yield* trouble);
      yield* send("/api/staff/self/look", { headers, method: "DELETE" });
      assert.strictEqual(yield* trouble, "access_denied");
    }),
  );

  test.effect("lets programs act for an administrator, but not change how that one signs in", () =>
    Effect.gen(function* () {
      const id = yield* makeAdmin("admin", ["customers"]);
      const statusOf = Effect.fnUntraced(function* (permissions: ReadonlyArray<Permission>) {
        const { key } = yield* operation(
          Staff.addKey(id, { description: "Shop", permissions, networks: [], days: null }),
        );
        return (path: string, sent: Sent = {}) =>
          Effect.map(
            send(path, { ...sent, headers: { authorization: `Bearer ${Redacted.value(key)}` } }),
            (answer) => answer.status,
          );
      });
      const status = yield* statusOf(["all"]);
      assert.strictEqual(yield* status("/api/staff/customers"), 200);
      assert.strictEqual(yield* status("/api/staff/admins"), 403);
      assert.strictEqual(yield* status("/api/staff/self/keys"), 403);
      assert.strictEqual(yield* status("/api/account"), 401);
      const group = { method: "POST", payload: { name: "From a program", discount: 0 } };
      assert.strictEqual(yield* status("/api/staff/customer-groups", group), 403);

      const idle = yield* statusOf(["billing", "logs"]);
      assert.strictEqual(yield* idle("/api/staff/self"), 200);
      assert.strictEqual(yield* idle("/api/staff/customers"), 403);
      assert.strictEqual(yield* idle("/api/staff/invoices"), 403);
    }),
  );

  test.effect("gives every report only to whom their role grants that one", () =>
    Effect.gen(function* () {
      const session = yield* staffSession(yield* makeAdmin("planner", ["reports.servers"]));
      const status = (path: string) => Effect.map(send(path, { headers: session }), (answer) => answer.status);
      assert.strictEqual(yield* status("/api/staff/reports/servers"), 200);
      assert.strictEqual(yield* status("/api/staff/reports/income"), 403);
      assert.strictEqual(yield* status("/api/staff/reports/income/file"), 403);
      assert.strictEqual(yield* status("/api/staff/income"), 403);
    }),
  );

  test.effect("is not kept busy by a stranger who sends a letter with marks without end", () =>
    Effect.gen(function* () {
      const email = `a${String.repeat(50_000)("\u0301\u0323")}`;
      const before = performance.now();
      const body = { email, language: "en" };
      assert.strictEqual((yield* send("/api/network-followers", { method: "POST", body })).status, 400);
      assert.isBelow(performance.now() - before, 1000);
    }),
  );

  test.effect("gives what products and promotions bring in only to whom their role grants the report about it", () =>
    Effect.gen(function* () {
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const planner = yield* staffSession(yield* makeAdmin("planner", ["catalog", "reports.usage"]));
      const paths = ["/api/staff/product-incomes", `/api/staff/products/${plan}/sales`, "/api/staff/promotion-incomes"];
      const statuses = yield* Effect.forEach(paths, (path) => statusWith(path, planner.cookie));
      assert.deepStrictEqual(statuses, [403, 403, 403]);
    }),
  );

  test.effect("gives exports and the books to whom may see what they hold, and lets make them who may change it", () =>
    Effect.gen(function* () {
      const invoices = { name: "Open invoices", kind: "invoices", columns: ["number"], filters: [] };
      const add = (headers: Readonly<Record<string, string>>, body: Schema.Json = invoices) =>
        Effect.map(send("/api/staff/exports", { method: "POST", body, headers }), ({ status }) => status);
      const reader = yield* staffSession(yield* makeAdmin("reader", ["reports.income"]));
      const viewer = yield* staffSession(yield* makeAdmin("viewer", ["reports.income", "billing"]));
      const clerk = yield* staffSession(yield* makeAdmin("clerk", ["reports.income", "billing.change"]));
      assert.strictEqual(yield* add(reader), 403);
      assert.strictEqual(yield* add(viewer), 403);
      assert.strictEqual(yield* add(clerk), 200);
      assert.lengthOf(yield* Schema.decodeUnknownEffect(Schema.Array(Schema.Unknown))(yield* listed(viewer)), 1);
      assert.deepStrictEqual(yield* listed(reader), []);
      assert.strictEqual(yield* statusWith("/api/staff/books", reader.cookie), 403);
      assert.isTrue(isLetIn(yield* statusWith("/api/staff/books", viewer.cookie)));

      // What customers have paid ahead is for whoever sees billing, also if an export only leaves out others by it.
      const seller = yield* staffSession(yield* makeAdmin("seller", ["reports.income", "customers.change"]));
      const customers = { name: "Customers", kind: "customers", columns: ["customer"], filters: [] };
      assert.strictEqual(yield* add(seller, customers), 200);
      assert.strictEqual(yield* add(seller, { ...customers, columns: ["customer", "credit"] }), 403);
      const filters = [{ column: "credit", test: "atLeast", value: 1 }];
      assert.strictEqual(yield* add(seller, { ...customers, filters }), 403);
    }),
  );

  test.effect("pays back for an order only if the administrator may do both, withdraw orders and pay back", () =>
    Effect.gen(function* () {
      const { id: customer } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(customer, { products: [World.cartProduct(plan)] });
      const status = (name: string, permissions: ReadonlyArray<Permission>) =>
        Effect.gen(function* () {
          const headers = yield* staffSession(yield* makeAdmin(name, permissions));
          const body = { reason: "wish", money: "credit", message: "", isMailed: false, endsRunning: false };
          return (yield* send(`/api/staff/orders/${order.id}/refusal`, { method: "POST", headers, body })).status;
        });
      assert.strictEqual(yield* status("seller", ["orders.change"]), 403);
      assert.strictEqual(yield* status("payer", ["orders", "billing", "billing.refunds"]), 403);
      assert.strictEqual(yield* status("manager", ["orders.change", "billing.refunds"]), 204);
    }),
  );

  test.effect("lets only those give work away who may change it, whatever they may look at", () =>
    Effect.gen(function* () {
      const { id: customer } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { order } = yield* World.order(customer, { products: [World.cartProduct(plan)] });
      const statuses = Effect.fnUntraced(function* (name: string, permissions: ReadonlyArray<Permission>) {
        const id = yield* makeAdmin(name, permissions);
        const headers = yield* staffSession(id);
        const entries = [{ kind: "Order", id: order.id }];
        const given = yield* send("/api/staff/queue/assignee", {
          method: "PUT",
          headers,
          body: { entries, assigneeId: id },
        });
        const planned = yield* send("/api/staff/queue/due", {
          method: "PUT",
          headers,
          body: { entries, dueOn: "2030-01-01" },
        });
        return [given.status, planned.status];
      });
      assert.deepStrictEqual(yield* statuses("onlooker", ["orders", "support.change"]), [403, 403]);
      assert.deepStrictEqual(yield* statuses("merchant", ["orders.change"]), [200, 200]);
    }),
  );

  test.effect("asks for more if what is sent lets somebody in or has something deleted", () =>
    Effect.gen(function* () {
      const { id: customer } = yield* World.addCustomer();
      const plan = yield* World.addProduct({ prices: { monthly: 1000 } });
      const service = yield* World.running(customer, plan);
      const { order } = yield* World.order(customer, { products: [World.cartProduct(plan)] });
      const record = {
        ...Struct.pick(service, ["serverId", "status", "domain", "username", "ip", "endsOn", "spareUntil", "gateway"]),
        ...Struct.pick(service, ["quantity", "overdueExempt", "subscription", "notes"]),
        item: { _tag: "Product", productId: plan },
        firstAmount: 0,
      };
      const words = { subject: "Hello", body: "https://elsewhere.example/{{link}}" };
      const edit = ["PUT", `/api/staff/services/${service.id}`] as const;
      const cancel = ["POST", `/api/staff/services/${service.id}/cancellation`] as const;
      const end = { cause: "other", reason: "", isRefunded: false, stopDomain: false, isMailed: true };
      const refuse = ["POST", `/api/staff/orders/${order.id}/refusal`] as const;
      const refusal = { reason: "wish", money: "keep", message: "", isMailed: false };
      const usual = [
        [...edit, { ...record, notes: "Called today." }],
        [...cancel, { ...end, endsOn: "2025-02-15" }],
        [...refuse, { ...refusal, endsRunning: false }],
        ["PATCH", `/api/staff/customers/${customer}`, { company: "Lovelace" }],
        ["PATCH", `/api/staff/customers/${customer}/terms`, { taxExempt: true }],
        ["PUT", "/api/staff/mail-templates/InvoiceCreated/drafts/en", words],
        ["PUT", "/api/staff/settings", { dailyHour: 4 }],
      ] as const;
      const weighty = [
        [...edit, { ...record, username: "somebody" }],
        [...edit, { ...record, password: "known to me" }],
        [...cancel, { ...end, endsOn: World.begin }],
        [...refuse, { ...refusal, endsRunning: true }],
        [...refuse, { ...refusal, money: "credit", endsRunning: false }],
        ["PUT", "/api/staff/mail-templates/ResetPassword/drafts/en", words],
        ["DELETE", "/api/staff/mail-templates/ResetPassword/drafts/en", undefined],
        ["PUT", "/api/staff/mail-templates", { messages: ["SignInChanged"], change: "off" }],
        ["PUT", "/api/staff/settings/safeguards", { staffSecondStep: false }],
        [
          "POST",
          `/api/staff/customers/${customer}/merger`,
          { otherId: customer, remains: "this", facts: {}, answers: {} },
        ],
      ] as const;
      const clerk = yield* staffSession(
        yield* makeAdmin("clerk", [
          "services.change",
          "orders.change",
          "settings.change",
          "customers.change",
          "customers.delete",
        ]),
      );
      const owner = yield* staffSession(yield* makeAdmin("owner", ["all"]));
      const statuses = (calls: typeof usual | typeof weighty, headers: Readonly<Record<string, string>>) =>
        Effect.forEach(calls, ([method, path, body]) =>
          Effect.map(send(path, { method, headers, ...(body === undefined ? {} : { body }) }), ({ status }) => status),
        );
      assert.deepStrictEqual(
        yield* statuses(weighty, clerk),
        Array.map(weighty, () => 403),
      );
      assert.isEmpty(Array.filter(yield* statuses(usual, clerk), (status) => status >= 300));
      assert.notInclude(yield* statuses(weighty, owner), 403);
    }),
  );

  test.effect("changes what decides who gets in by its own call alone", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(yield* makeAdmin("owner", ["all"]));
      const put = (path: string) => send(path, { method: "PUT", headers, body: { entryLinks: true } });
      const isOn = Effect.map(inquiry(Settings.view), ({ entryLinks }) => entryLinks);
      yield* put("/api/staff/settings");
      assert.isFalse(yield* isOn);
      yield* put("/api/staff/settings/safeguards");
      assert.isTrue(yield* isOn);
    }),
  );

  test.effect("does not let the pages of other sites act for someone", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const cookie = cookieOf("customer", yield* sessionOf(yield* World.ownerOf(id)));
      const status = (headers: Readonly<Record<string, string>>) =>
        Effect.map(
          send("/api/self/verification", { method: "POST", headers: { cookie, ...headers } }),
          (answer) => answer.status,
        );
      assert.strictEqual(yield* status({ "sec-fetch-site": "same-origin" }), 204);
      assert.strictEqual(yield* status({ "sec-fetch-site": "same-site" }), 403);
      assert.strictEqual(yield* status({ "sec-fetch-site": "cross-site" }), 403);
    }),
  );

  test.effect("ends news for programs that read mail, and leads browsers to the page for that", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer("Ada", { marketing: "all" });
      const token = yield* tokenOf({ _tag: "Customer", id, email: Email.make("ada@example.com") });
      const path = `/unsubscribe/${token}`;
      const isWanted = Effect.flatMap(Database, ({ read }) =>
        read.$count(tables.customers, eq(tables.customers.marketing, "all")),
      );
      const shown = yield* send(`/api${path}`);
      assert.deepStrictEqual([shown.status, shown.headers.get("location")], [302, `https://my.example${path}`]);
      assert.strictEqual(yield* isWanted, 1);
      const choice = `/api/subscriptions/${token}`;
      const seen = yield* send(choice);
      assert.deepStrictEqual(yield* Effect.promise(() => seen.json()), {
        _tag: "News",
        email: "ada@example.com",
        choice: "all",
      });
      const { status } = yield* send(`/api${path}`, {
        method: "POST",
        isProgram: true,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "List-Unsubscribe=One-Click",
      });
      assert.strictEqual(status, 204);
      assert.strictEqual(yield* isWanted, 0);
    }),
  );

  test.effect("asks strangers to show that they are people, with a puzzle that is solved once", () =>
    Effect.gen(function* () {
      const asked = yield* register({});
      assert.strictEqual(asked.status, 428);
      const proof = yield* proofFor(asked);
      // Solved, it gets to the form, which is not filled in.
      assert.strictEqual((yield* register(proof)).status, 400);
      assert.strictEqual((yield* register(proof)).status, 428);
      const wrong = { [proofHeader]: `${String.split(".")(proof[proofHeader] ?? "")[0]}.0` };
      assert.strictEqual((yield* register(wrong)).status, 428);
    }),
  );

  test.effect("has the browser keep the note of a visit at a payment provider for its way back", () =>
    Effect.gen(function* () {
      const { ownerId } = yield* World.addCustomer();
      const { headers, status } = yield* send("/api/payment-methods", {
        method: "POST",
        headers: yield* ofUser(ownerId),
        body: { gateway: "stripe" },
      });
      assert.strictEqual(status, 200);
      const [cookie, ...attributes] = String.split("; ")(headers.get("set-cookie") ?? "");
      assert.isTrue(String.startsWith("__Host-wsctl-keeping=")(cookie));
      // It comes back from another site, so a strict cookie would not.
      assert.sameMembers(attributes, ["Max-Age=3600", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]);
    }),
  );

  test.effect("gives sign-in operations to customer access, not customer change", () =>
    Effect.gen(function* () {
      const id = "01948a3e-0000-7000-8000-000000000000";
      const changing = yield* staffSession(yield* makeAdmin("customer-change", ["customers.change"]));
      const accessing = yield* staffSession(yield* makeAdmin("customer-access", ["customers.access"]));
      const reset = (headers: Readonly<Record<string, string>>) =>
        send(`/api/staff/users/${id}/password`, { method: "POST", headers });
      const pin = (headers: Readonly<Record<string, string>>) =>
        send(`/api/staff/users/${id}/phone-pin`, { method: "POST", headers, body: { pin: "0000" } });
      assert.strictEqual((yield* reset(changing)).status, 403);
      assert.notStrictEqual((yield* reset(accessing)).status, 403);
      assert.strictEqual((yield* pin(changing)).status, 403);
      assert.notStrictEqual((yield* pin(accessing)).status, 403);
    }),
  );

  test.effect("says in the language of whoever asks why it did not do something", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(yield* makeAdmin("clerk", ["customers.change"]));
      const add = (language: string) =>
        send("/api/staff/customer-groups", {
          method: "POST",
          headers: { ...headers, "accept-language": language },
          body: resellers,
        });
      assert.strictEqual((yield* add("en")).status, 200);
      const refused = yield* add("de-AT, en;q=0.5");
      assert.strictEqual(refused.status, 409);
      const { rule } = catalogs.de;
      assert.deepStrictEqual(yield* jsonOf(refused), {
        _tag: "Refused",
        rule: "customer_groups_name_taken",
        message: rule.customer_groups_name_taken,
      });
      const missing = yield* send("/api/staff/customers/01948a3e-0000-7000-8000-000000000000", {
        headers: { ...headers, "accept-language": "ja" },
      });
      assert.deepStrictEqual(yield* jsonOf(missing), { _tag: "NotFound", message: catalogs.ja.denial.missing });
    }),
  );

  test.effect("names the permission that is missing, or whatever else stands in the way", () =>
    Effect.gen(function* () {
      const id = yield* makeAdmin("clerk", ["customers"]);
      const session = yield* staffSession(id);
      const obstacle = Effect.fnUntraced(function* (path: string, sent: Sent) {
        const answer = yield* send(path, sent);
        assert.strictEqual(answer.status, 403);
        const { needs, why } = yield* bodyOf(answer, Forbidden);
        return [why, ...needs];
      });
      const keyFor = (networks: ReadonlyArray<string>) =>
        Effect.gen(function* () {
          const input = Schema.decodeEffect(ApiKeyInput)({
            description: "Shop",
            permissions: ["all"],
            networks,
            days: null,
          });
          const { key } = yield* operation(Staff.addKey(id, yield* input));
          return { authorization: `Bearer ${Redacted.value(key)}` };
        });
      const products = { method: "POST", headers: session } as const;
      assert.deepStrictEqual(yield* obstacle("/api/staff/products", products), ["permission", "catalog.change"]);
      assert.deepStrictEqual(yield* obstacle("/api/staff/self/keys", { headers: yield* keyFor([]) }), ["in_person"]);
      const elsewhere = { headers: yield* keyFor(["198.51.100.0/24"]) };
      assert.deepStrictEqual(yield* obstacle("/api/staff/customers", elsewhere), ["network"]);
      const foreign = { method: "POST", headers: { ...session, "sec-fetch-site": "cross-site" } };
      assert.deepStrictEqual(yield* obstacle("/api/staff/customer-groups", foreign), ["other_site"]);
      // Whoever has no key at all is told that one is wanted.
      const stranger = yield* send("/api/staff/customers", { isProgram: true });
      assert.deepStrictEqual([stranger.status, stranger.headers.get("www-authenticate")], [401, "Bearer"]);
    }),
  );

  test.effect("tells all that is wrong with a request at once", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(yield* makeAdmin("clerk", ["customers.change", "services.commands"]));
      const problems = Effect.fnUntraced(function* (path: string, sent: Sent) {
        const answer = yield* send(path, { ...sent, headers });
        assert.strictEqual(answer.status, 400);
        assert.strictEqual(answer.headers.get("content-type"), "application/problem+json");
        const { errors = [] } = yield* bodyOf(answer, Schema.toCodecJson(HttpApiError.BadRequestProblem));
        return Array.map(errors, ({ path: place }) => Array.join(Array.map(place, globalThis.String), "."));
      });
      const body = { ...resellers, name: "", discount: "much" };
      assert.sameMembers(yield* problems("/api/staff/customer-groups", { method: "POST", body }), [
        "payload.name",
        "payload.discount",
      ]);
      assert.sameMembers(yield* problems("/api/staff/customers?before=x&status=y", {}), [
        "query.before",
        "query.status",
      ]);
      // A list of many wrong items has no answer that is longer still.
      const many = { method: "POST", body: { ids: Array.replicate("x", 10_000), change: null } };
      assert.lengthOf(yield* problems("/api/staff/domains/many", many), 100);
    }),
  );

  test.effect("tells an address that does not exist from a method that it does not take", () =>
    Effect.gen(function* () {
      const nowhere = yield* send("/api/staff/custommers");
      assert.deepStrictEqual([nowhere.status, nowhere.headers.get("content-type")], [404, "application/problem+json"]);
      const wrong = yield* send("/api/staff/customers", { method: "DELETE" });
      assert.deepStrictEqual([wrong.status, wrong.headers.get("allow")], [405, "GET, HEAD, POST"]);
      assert.include(yield* jsonOf(wrong), { status: 405, title: "Method Not Allowed" });
      const back = yield* send("/api/forward", { method: "POST" });
      assert.deepStrictEqual([back.status, back.headers.get("allow")], [405, "GET, HEAD"]);
    }),
  );

  test.effect("names the formats that a call reads", () =>
    Effect.gen(function* () {
      const headers = yield* staffSession(yield* makeAdmin("clerk", ["customers.change"]));
      const answer = yield* send("/api/staff/customer-groups", {
        method: "POST",
        headers: { ...headers, "content-type": "text/plain" },
        body: resellers,
      });
      assert.deepStrictEqual([answer.status, answer.headers.get("accept")], [415, "application/json"]);
      assert.include(yield* jsonOf(answer), { status: 415, detail: "Send the header Content-Type: application/json" });
    }),
  );

  test.effect("says when there is another try for whoever tried too often", () =>
    Effect.gen(function* () {
      yield* makeAdmin("grace", ["support"]);
      const wrong = proven((headers) =>
        send("/api/sessions/staff", {
          method: "POST",
          headers: { ...headers, "accept-language": "en-GB" },
          body: { email: "grace@example.com", password: "wrong" },
        }),
      );
      const statuses = yield* Effect.replicateEffect(wrong, 10);
      assert.deepStrictEqual(
        Array.map(statuses, ({ status }) => status),
        [...Array.replicate(409, 9), 429],
      );
      const answer = yield* wrong;
      assert.strictEqual(answer.status, 429);
      const header = (name: string) => answer.headers.get(name);
      assert.deepStrictEqual(
        [header("retry-after"), header("ratelimit-policy"), header("ratelimit")],
        ["900", '"password";q=10;w=900', '"password";a=0;w=900'],
      );
      assert.deepStrictEqual(yield* jsonOf(answer), {
        _tag: "TooMany",
        policy: "password",
        limit: 10,
        seconds: 900,
        until: "2025-01-15T12:15:00.000Z",
        message: catalogs.en.denial.locked("12:15"),
      });
    }),
  );

  test.effect("signs in and out", () =>
    Effect.gen(function* () {
      yield* makeAdmin("grace", ["support"]);
      assert.strictEqual((yield* signIn("wrong")).status, 409);
      const { headers, status } = yield* signIn(Redacted.value(password));
      assert.strictEqual(status, 200);
      const [session = "", keepsake = ""] = headers.getSetCookie();
      const [cookie, ...attributes] = String.split("; ")(session);
      assert.sameMembers(attributes, ["Max-Age=604800", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]);
      // Whoever comes back with the same browser is known by its note, which lets nobody in.
      const [note] = String.split("; ")(keepsake);
      assert.match(note, /^__Host-wsctl-known=/);
      assert.strictEqual(yield* statusWith("/api/staff/self", note), 401);
      const now = statusWith("/api/staff/self", cookie);
      assert.strictEqual(yield* now, 200);
      yield* signIn(Redacted.value(password), { cookie: note, "user-agent": "Firefox/146.0" });
      assert.strictEqual(yield* World.mailsOf("NewSignIn"), 0);
      const places = yield* send("/api/staff/self/sign-in/sessions", { headers: { cookie } });
      const seen = yield* bodyOf(places, Schema.Array(Schema.toCodecJson(SessionView)));
      assert.deepStrictEqual(Array.map(seen, Struct.pick(["device", "isHere"])), [
        { device: { browser: "Firefox", system: null }, isHere: false },
        { device: { browser: null, system: null }, isHere: true },
      ]);
      yield* send("/api/sessions/staff", { method: "DELETE", headers: { cookie } });
      assert.strictEqual(yield* now, 401);
    }),
  );

  test.effect("forgets what was begun in a browser once somebody signs out there", () =>
    Effect.gen(function* () {
      const email = Email.make("ada@example.com");
      const { token } = yield* World.signUp({ email, password });
      const asked = yield* proven((headers) =>
        send("/api/sessions/customer/code", { method: "POST", headers, body: { email, purpose: "sign_in" } }),
      );
      const [begun] = String.split("; ")(asked.headers.get("set-cookie") ?? "");
      const code = Redacted.value(yield* World.lastCode);
      const out = yield* send("/api/sessions/customer", {
        method: "DELETE",
        headers: { cookie: `${begun}; ${cookieOf("customer", token)}` },
      });
      const cookies = out.headers.getSetCookie();
      assert.isTrue(Array.some(cookies, (cookie) => /^__Host-wsctl-sign-in=;.*Max-Age=0/.test(cookie)));
      // Whoever kept it gets no further either: the next one at the browser shall not finish what somebody began.
      const entered = yield* send("/api/sessions/customer/code", {
        method: "PUT",
        headers: { cookie: begun },
        body: { code },
      });
      assert.strictEqual(entered.status, 409);
    }),
  );

  test.effect("has no browser and no proxy keep what it answers, unless an answer says itself for how long", () =>
    Effect.gen(function* () {
      const { token } = yield* World.signUp({ email: Email.make("ada@example.com"), password });
      const own = yield* send("/api/account", { headers: { cookie: cookieOf("customer", token) } });
      assert.strictEqual(own.status, 200);
      assert.strictEqual(own.headers.get("cache-control"), "no-store");
      const refused = yield* send("/api/account");
      assert.strictEqual(refused.status, 401);
      assert.strictEqual(refused.headers.get("cache-control"), "no-store");
      assert.strictEqual((yield* send("/api/nowhere")).headers.get("cache-control"), "no-store");
    }),
  );

  test.effect("signs customers in with a code, in the browser that has asked for it and from no other page", () =>
    Effect.gen(function* () {
      const email = Email.make("ada@example.com");
      const { token: before } = yield* World.signUp({ email, password });
      const asked = yield* proven((headers) =>
        send("/api/sessions/customer/code", { method: "POST", headers, body: { email, purpose: "sign_in" } }),
      );
      const [begun, ...attributes] = String.split("; ")(asked.headers.get("set-cookie") ?? "");
      assert.match(begun, /^__Host-wsctl-sign-in=[\w-]{43}$/);
      assert.sameMembers(attributes, ["Max-Age=900", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]);

      const code = Redacted.value(yield* World.lastCode);
      const enter = (headers: Readonly<Record<string, string>>, isProgram = false) =>
        send("/api/sessions/customer/code", { method: "PUT", headers, body: { code }, isProgram });
      assert.strictEqual((yield* enter({})).status, 409);
      assert.strictEqual((yield* enter({ cookie: begun, "sec-fetch-site": "cross-site" }, true)).status, 403);

      // Somebody may have put a session of their own into the browser. It is not the one that goes on.
      const entered = yield* enter({ cookie: `${begun}; ${cookieOf("customer", before)}` });
      assert.strictEqual(entered.status, 200);
      const cookies = entered.headers.getSetCookie();
      assert.isTrue(Array.some(cookies, (cookie) => /^__Host-wsctl-customer=[\w-]{43};/.test(cookie)));
      assert.isTrue(Array.some(cookies, (cookie) => /^__Host-wsctl-sign-in=;.*Max-Age=0/.test(cookie)));
      assert.isFalse(Array.some(cookies, String.includes(Redacted.value(before))));
      assert.isTrue(Option.isNone(yield* Sessions.customerOf(before, "")));
    }),
  );

  test.effect("does nothing for whoever is signed out while their request waits", () =>
    Effect.gen(function* () {
      const { person: user } = yield* World.signUp({ email: Email.make("ada@example.com"), password });
      const admin: Person = { _tag: "Admin", id: yield* makeAdmin("grace", ["all"]) };
      const pairs = [
        [user, "customer", "/api/sign-in/password"],
        [admin, "staff", "/api/staff/self/sign-in/password"],
      ] as const;
      yield* Effect.forEach(pairs, ([person, realm, path]) =>
        Effect.gen(function* () {
          const cookie = cookieOf(realm, yield* sessionOf(person));
          const body = { password: "staple battery horse" };
          const changing = send(path, { method: "PUT", headers: { cookie }, body });
          const answer = yield* overtaken(person, Sessions.endAll(person), changing);
          assert.strictEqual(answer.status, 409);
          World.isWith(yield* jsonOf(answer), { rule: "sign_in_expired" });
        }),
      );
    }),
  );
});
