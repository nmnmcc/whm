import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import {
  Array,
  Context,
  Effect,
  Function,
  Iterable,
  Layer,
  Option,
  pipe,
  Record,
  Redacted,
  Result,
  Schema,
  SchemaAST,
  String,
  Struct,
} from "effect";
import { Base64Url } from "effect/encoding";
import { HttpEffect, HttpServer } from "effect/http";
import { HttpApi } from "effect/http-api";
import { TestClock } from "effect/testing";

import type { Realm } from "#domain/Access";
import {
  AreaOfStaff,
  Confirmed,
  customerCookie,
  needOfCustomer,
  needOfStaff,
  NeedsOfStaff,
  staffCookie,
} from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { openapiPath } from "#domain/api/StaffSide";
import { proofHeader } from "#domain/Captcha";
import { sets } from "#domain/ContactRights";
import type { AdminId, UserId } from "#domain/Ids";
import { grants, includes, Permission } from "#domain/Permission";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import { ContactPermission } from "#domain/Vocabulary";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { first, inquiry, known, operation } from "#server/Operation";
import { Passwords } from "#server/security/Passwords";
import { Vault } from "#server/security/Vault";
import * as Sessions from "#server/Sessions";
import * as Settings from "#server/Settings";
import * as Staff from "#server/Staff";
import * as Users from "#server/Users";

import * as Desk from "../support/desk.ts";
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
    const isGuarded = Iterable.some(middleware, ({ key }) => key === Confirmed.key);
    all.push({
      name: `${group.identifier}.${identifier}`,
      group: group.identifier,
      method,
      path,
      annotations,
      isGuarded,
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
      "entrance.register",
      "entrance.signIn",
      "entrance.requestPasskey",
      "entrance.signInWithPasskey",
      "entrance.confirm",
      "entrance.signOut",
      "entrance.requestReset",
      "entrance.resetPassword",
      "entrance.enter",
      "places.list",
      "places.get",
      "invitations.get",
      "invitations.answer",
      "news.showUnsubscribe",
      "news.unsubscribe",
      "guestTickets.departments",
      "guestTickets.open",
      "guestTickets.get",
      "guestTickets.reply",
      "guestTickets.rate",
      "guestTickets.fill",
      "guestTickets.close",
      "guestTickets.judge",
      "guestTickets.download",
      "content.start",
      "content.announcements",
      "content.announcementMonths",
      "content.newsFeed",
      "content.announcement",
      "content.sections",
      "content.section",
      "content.search",
      "content.tags",
      "content.article",
      "content.countView",
      "content.vote",
      "content.download",
      "content.picture",
      "content.networkIssues",
      "content.issueNotices",
      "content.networkServers",
      "content.networkFeed",
      "gateways.list",
      "affiliateLinks.visit",
      "store.front",
      "store.section",
      "store.product",
      "store.extensions",
      "store.findDomains",
      "store.suggestDomains",
      "store.whois",
      "store.quote",
      "elsewhere.setOut",
      "elsewhere.arrive",
      "elsewhere.prove",
      "elsewhere.newcomer",
      "elsewhere.register",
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
    ]);
  });

  it("asks again who somebody is before they let others in", () => {
    const opening = ["all", "admins.change", "customers.access", "settings.panels"] as const;
    const unguarded = Array.filter(forStaff, (called) => {
      const need = Option.getOrThrow(needed(called));
      const isOpening = need !== "any" && need !== "self" && Array.some(opening, (one) => Array.contains(need, one));
      return called.method !== "GET" && isOpening && !called.isGuarded;
    });
    // What takes access away opens nothing, and neither does what tells only whether something heard is right.
    assert.deepStrictEqual(Array.map(unguarded, Struct.get("name")), [
      "customers.removeContact",
      "users.comparePhonePin",
      "backups.makeCopy",
    ]);
  });

  it("asks again who somebody is before it answers with a secret", () => {
    const unguarded = Array.filter(all, ({ isGuarded, isRevealing }) => isRevealing && !isGuarded);
    // These are for whoever has just made something, and open nothing else.
    assert.deepStrictEqual(Array.map(unguarded, Struct.get("name")), [
      "tickets.open",
      "guestTickets.open",
      "services.newPassword",
    ]);
  });

  it("keeps what belongs to staff apart from what belongs to customers", () => {
    Array.forEach(all, (called) => {
      const isBelowStaff = String.startsWith("/api/staff/")(called.path);
      assert.strictEqual(isBelowStaff, Array.contains(forStaff, called), called.name);
    });
  });
});

const origin = "https://my.example.com";
const cookieNames = { customer: customerCookie.key, staff: staffCookie.key };
const cookieOf = (realm: Realm, token: Redacted.Redacted) => `${cookieNames[realm]}=${Redacted.value(token)}`;

interface Sent {
  readonly method?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Schema.Json;
  /** Browsers say from which site a request comes, and programs do not. */
  readonly isProgram?: boolean;
}

/** Sends a request, like a page of this site does unless a program is to be the sender. */
const send = Effect.fnUntraced(function* (
  path: string,
  { body, headers = {}, isProgram = false, method = "GET" }: Sent = {},
) {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const content =
    body === undefined ? {} : { body: yield* Schema.encodeEffect(Schema.fromJsonString(Schema.Json))(body) };
  return yield* Effect.promise(() =>
    handle(
      new Request(new URL(path, origin), {
        method,
        ...content,
        headers: {
          ...(isProgram ? {} : { "sec-fetch-site": "same-origin" }),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          ...headers,
        },
      }),
      context,
    ),
  );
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

/** The exports that someone is shown. */
const listed = (headers: Readonly<Record<string, string>>) =>
  Effect.flatMap(send("/api/staff/exports", { headers }), (answer) => Effect.promise(() => answer.json()));

const password = Redacted.make("correct horse battery");

const register = (headers: Readonly<Record<string, string>>) =>
  send("/api/registration", { method: "POST", headers, body: { email: "nobody" } });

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
              language: "en",
              notices: [],
            })
            .returning(),
        ),
      );
      return id;
    }),
  );
});

const sessionOf = (person: Person) => operation(Sessions.begin(person));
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

layer(services, { buildPerTest: true })("The API", (test) => {
  test.effect("describes itself to programs", () =>
    Effect.gen(function* () {
      const response = yield* send(openapiPath, { isProgram: true });
      assert.strictEqual(response.status, 200);
      const { paths } = yield* Effect.flatMap(
        Effect.promise(() => response.text()),
        Schema.decodeEffect(Schema.fromJsonString(Schema.Struct({ paths: Schema.Record(Schema.String, Schema.Json) }))),
      );
      const described = Array.map(Record.keys(paths), String.replaceAll(/\{(\w+)\}/g, ":$1"));
      assert.sameMembers(described, Array.dedupe(Array.map(all, ({ path }) => path)));
    }),
  );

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

  test.effect("has panels and registrars do nothing for those who may only change records", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const nothing = "01948a3e-0000-7000-8000-000000000000";
      const recording = yield* staffSession(yield* makeAdmin("recording", ["services.change"]));
      const commanding = yield* staffSession(yield* makeAdmin("commanding", ["services.change", "services.commands"]));
      const order = (headers: Readonly<Record<string, string>>, work: Schema.Json) =>
        send(`/api/staff/customers/${customerId}/holdings/work`, {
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
          Desk.addMember(customerId, { name, email: Email.make(`${name}@example.org`), permissions }),
          ({ userId }) => ofUser(userId),
        );
      const least = yield* contactWith("least", ["affiliate"]);
      const every = yield* contactWith("every", ContactPermission.literals);
      const owner = yield* ofUser(ownerId);
      const { id: alone } = yield* operation(
        Users.add({ name: "Alone", email: Email.make("alone@example.org"), language: "en" }),
      );
      const nowhere = yield* ofUser(alone);
      // Whoever removes themself is let in nowhere from then on.
      const [others, removal] = Array.partition(forCustomers, (called) =>
        called.name === "self.remove" ? Result.fail(called) : Result.succeed(called),
      );
      yield* Effect.forEach([...others, ...removal], (called) =>
        Effect.gen(function* () {
          const need = Option.getOrThrow(ofCustomer(called));
          const isPersonal = need === "self";
          const isLeast = isPersonal || need === "any" || need === "affiliate";
          assert.strictEqual(isLetIn(yield* callStatus(called, least)), isLeast, called.name);
          assert.strictEqual(isLetIn(yield* callStatus(called, every)), need !== "owner", called.name);
          assert.isTrue(isLetIn(yield* callStatus(called, owner)), called.name);
          // Who has not chosen an account gets into none.
          const outside = yield* callStatus(called, nowhere);
          assert.isTrue(isPersonal ? isLetIn(outside) : outside === 401, called.name);
          if (!isPersonal && need !== "any" && need !== "owner") {
            const only = yield* contactWith(String.toLowerCase(`only-${called.name}`), [need]);
            assert.isTrue(isLetIn(yield* callStatus(called, only)), called.name);
          }
        }),
      );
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
      const input = { description: "Shop", permissions: ["all" as const], networks: [] };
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
          body: { description: "Shop", permissions: ["logs"], networks: [] },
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
          yield* writer.update(tables.users).set({ passwordHash }).where(eq(tables.users.id, ownerId));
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
      const acting = yield* World.onAccount(
        id,
        Sessions.act({ id: yield* makeAdmin("helper", ["customers.act"]) }).pipe(Effect.orDie),
      );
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

  test.effect("lets programs act for an administrator, but not change how that one signs in", () =>
    Effect.gen(function* () {
      const id = yield* makeAdmin("admin", ["customers"]);
      const statusOf = Effect.fnUntraced(function* (permissions: ReadonlyArray<Permission>) {
        const { key } = yield* operation(Staff.addKey(id, { description: "Shop", permissions, networks: [] }));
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

  test.effect("gives exports and the books to whom may see what they hold, and lets make them who may change it", () =>
    Effect.gen(function* () {
      const invoices = { name: "Open invoices", kind: "invoices", columns: ["number"], filters: [] };
      const add = (headers: Readonly<Record<string, string>>) =>
        Effect.map(send("/api/staff/exports", { method: "POST", body: invoices, headers }), ({ status }) => status);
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
          const body = { as: "cancelled", endsRunning: false, way: "credit" };
          return (yield* send(`/api/staff/orders/${order.id}/refund`, { method: "POST", headers, body })).status;
        });
      assert.strictEqual(yield* status("seller", ["orders.change"]), 403);
      assert.strictEqual(yield* status("payer", ["orders", "billing", "billing.refunds"]), 403);
      assert.strictEqual(yield* status("manager", ["orders.change", "billing.refunds"]), 409, "nothing was paid");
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
      const withdraw = ["POST", `/api/staff/orders/${order.id}/withdrawal`] as const;
      const usual = [
        [...edit, { ...record, notes: "Called today." }],
        [...cancel, { kind: "end_of_period", reason: "", stopDomain: false }],
        [...withdraw, { as: "cancelled", endsRunning: false }],
        ["PUT", "/api/staff/mail-templates/InvoiceCreated/drafts/en", words],
        ["PUT", "/api/staff/settings", { dailyHour: 4 }],
      ] as const;
      const weighty = [
        [...edit, { ...record, username: "somebody" }],
        [...edit, { ...record, password: "known to me" }],
        [...cancel, { kind: "immediate", reason: "", stopDomain: false }],
        [...withdraw, { as: "cancelled", endsRunning: true }],
        ["PUT", "/api/staff/mail-templates/ResetPassword/drafts/en", words],
        ["DELETE", "/api/staff/mail-templates/ResetPassword/drafts/en", undefined],
        ["PUT", "/api/staff/mail-templates/SignInChanged", { disabled: true }],
        ["PUT", "/api/staff/settings/safeguards", { staffSecondStep: false }],
        ["POST", `/api/staff/customers/${customer}/merger`, { otherId: customer, remains: "this" }],
      ] as const;
      const clerk = yield* staffSession(
        yield* makeAdmin("clerk", ["services.change", "orders.change", "settings.change", "customers.delete"]),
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
      assert.deepStrictEqual(
        yield* statuses(usual, clerk),
        Array.map(usual, () => 204),
      );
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
      const { id } = yield* World.addCustomer("Ada", { marketing: true });
      const sealed = yield* (yield* Vault).seal("unsubscribe", Redacted.make(id));
      const path = `/unsubscribe/${Base64Url.encode(sealed)}`;
      const isWanted = Effect.flatMap(Database, ({ read }) =>
        read.$count(tables.customers, eq(tables.customers.marketing, true)),
      );
      const shown = yield* send(`/api${path}`);
      assert.deepStrictEqual([shown.status, shown.headers.get("location")], [302, `https://my.example${path}`]);
      assert.strictEqual(yield* isWanted, 1);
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

  test.effect("signs in and out", () =>
    Effect.gen(function* () {
      yield* makeAdmin("grace", ["support"]);
      const signIn = (secret: string) =>
        proven((headers) =>
          send("/api/sessions/staff", {
            method: "POST",
            headers,
            body: { email: " Grace@Example.com", password: secret, code: null },
          }),
        );
      assert.strictEqual((yield* signIn("wrong")).status, 409);
      const { headers, status } = yield* signIn(Redacted.value(password));
      assert.strictEqual(status, 200);
      const [cookie, ...attributes] = String.split("; ")(headers.get("set-cookie") ?? "");
      assert.sameMembers(attributes, ["Max-Age=604800", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]);
      const now = statusWith("/api/staff/self", cookie);
      assert.strictEqual(yield* now, 200);
      yield* send("/api/sessions/staff", { method: "DELETE", headers: { cookie } });
      assert.strictEqual(yield* now, 401);
    }),
  );
});
