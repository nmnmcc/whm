import { assert, describe, it, layer } from "@effect/vitest";
import { eq } from "drizzle-orm";
import {
  Array,
  Context,
  Effect,
  Function,
  Layer,
  Option,
  pipe,
  Predicate,
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import { Base64Url } from "effect/encoding";
import { HttpEffect, HttpServer } from "effect/http";
import { HttpApi } from "effect/http-api";

import type { Realm } from "#domain/Access";
import { customerCookie, NeedsOfCustomer, NeedsOfStaff, staffCookie } from "#domain/api/Access";
import { Api } from "#domain/api/Api";
import { openapiPath } from "#domain/api/StaffSide";
import type { AdminId } from "#domain/Ids";
import type { Person } from "#domain/Person";
import { Email } from "#domain/Text";
import { ContactPermission, Permission } from "#domain/Vocabulary";
import * as Accounts from "#server/Accounts";
import { Database, Writer } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { first, known, operation } from "#server/Operation";
import { Passwords } from "#server/security/Passwords";
import { Vault } from "#server/security/Vault";
import * as Sessions from "#server/Sessions";
import * as Staff from "#server/Staff";

import * as World from "../support/world.ts";

interface Called {
  readonly name: string;
  readonly group: string;
  readonly method: string;
  readonly path: string;
  readonly annotations: Context.Context<never>;
}

/** Every endpoint that there is, so that none can be forgotten. */
const all = Array.empty<Called>();
HttpApi.reflect(Api, {
  onGroup: Function.constVoid,
  onEndpoint: ({ endpoint: { identifier, method, path }, group, mergedAnnotations: annotations }) => {
    all.push({ name: `${group.identifier}.${identifier}`, group: group.identifier, method, path, annotations });
  },
});

const needOf = <I, S>(need: Context.Key<I, S>, { annotations }: Called) => Context.getOption(annotations, need);

const forStaff = Array.filter(all, (called) => Option.isSome(needOf(NeedsOfStaff, called)));
const forCustomers = Array.filter(all, (called) => Option.isSome(needOf(NeedsOfCustomer, called)));

describe("The contract", () => {
  it("is open to strangers only where it has to be", () => {
    const open = Array.filter(all, (called) => !Array.contains([...forStaff, ...forCustomers], called));
    assert.deepStrictEqual(Array.map(open, Struct.get("name")), [
      "entrance.register",
      "entrance.signIn",
      "entrance.signOut",
      "entrance.requestReset",
      "entrance.resetPassword",
      "entrance.verifyEmail",
      "places.list",
      "places.get",
      "news.showUnsubscribe",
      "news.unsubscribe",
      "guestTickets.departments",
      "guestTickets.open",
      "guestTickets.get",
      "guestTickets.reply",
      "guestTickets.rate",
      "guestTickets.close",
      "guestTickets.download",
      "content.announcements",
      "content.announcement",
      "content.sections",
      "content.search",
      "content.article",
      "content.countView",
      "content.countUseful",
      "content.networkIssues",
      "gateways.list",
      "affiliateLinks.visit",
      "store.front",
      "store.section",
      "store.product",
      "store.extensions",
      "store.findDomains",
      "store.quote",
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
  return Effect.map(send(path, { method, headers }), ({ status }) => status);
};

const statusWith = (path: string, cookie: string) =>
  Effect.map(send(path, { headers: { cookie } }), ({ status }) => status);

const password = Redacted.make("correct horse battery");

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
      Effect.map(call(called, {}), (status) => assert.strictEqual(status, 401, called.name)),
    ),
  );

  test.effect("lets administrators do what their role grants, and nothing else", () =>
    Effect.gen(function* () {
      const needs = Array.dedupe(Array.getSomes(Array.map(forStaff, (called) => needOf(NeedsOfStaff, called))));
      yield* Effect.forEach(needs, (need) =>
        Effect.gen(function* () {
          const enough = need === "any" ? [] : Predicate.isString(need) ? [need] : need.oneOf;
          const others = Array.filter(Permission.literals, (each) => each !== "all" && !Array.contains(enough, each));
          const without = yield* staffSession(yield* makeAdmin(`without-${Array.join(enough, "-")}`, others));
          // One of those that are enough is, so each administrator has another one.
          const grants = Array.isReadonlyArrayNonEmpty(enough) ? Array.map(enough, Array.of) : [[]];
          const concerned = Array.filter(forStaff, (called) => Option.contains(needOf(NeedsOfStaff, called), need));
          yield* Effect.forEach(concerned, (called) =>
            Effect.gen(function* () {
              assert.strictEqual(isLetIn(yield* call(called, without)), need === "any", called.name);
              yield* Effect.forEach(grants, (granted) =>
                Effect.gen(function* () {
                  const name = `having-${called.name}-${Array.join(granted, "-")}`;
                  const having = yield* staffSession(yield* makeAdmin(name, granted));
                  assert.isTrue(isLetIn(yield* call(called, having)), name);
                }),
              );
            }),
          );
        }),
      );
    }),
  );

  test.effect("lets contacts do what the owner of the account grants, and nothing else", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const owner = { cookie: cookieOf("customer", yield* sessionOf({ _tag: "Customer", id: customerId })) };
      const contactWith = (name: string, permissions: ReadonlyArray<ContactPermission>) =>
        Effect.gen(function* () {
          const id = yield* World.onAccount(
            customerId,
            Accounts.addContact({
              name,
              email: Email.make(`${name}@example.org`),
              phone: null,
              language: "en",
              canSignIn: true,
              permissions,
              copies: [],
            }),
          );
          return { cookie: cookieOf("customer", yield* sessionOf({ _tag: "Contact", id, customerId })) };
        });
      const none = yield* contactWith("none", []);
      const every = yield* contactWith("every", ContactPermission.literals);
      yield* Effect.forEach(forCustomers, (called) =>
        Effect.gen(function* () {
          const need = Option.getOrThrow(needOf(NeedsOfCustomer, called));
          const isOfSession = called.group === "customerSignIn";
          assert.strictEqual(isLetIn(yield* call(called, none)), need === "any", called.name);
          assert.strictEqual(isLetIn(yield* call(called, every)), need !== "owner", called.name);
          // Changing how one signs in is not tried, as it may sign the owner out.
          if (!isOfSession) assert.isTrue(isLetIn(yield* call(called, owner)), called.name);
        }),
      );
    }),
  );

  test.effect("does not take the session of one side for one of the other", () =>
    Effect.gen(function* () {
      const admin = yield* sessionOf({ _tag: "Admin", id: yield* makeAdmin("admin", ["all"]) });
      const { id } = yield* World.addCustomer();
      const customer = yield* sessionOf({ _tag: "Customer", id });
      const acting = yield* World.onAccount(
        id,
        Sessions.act({ id: yield* makeAdmin("helper", ["customers"]) }).pipe(Effect.orDie),
      );
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", admin)), 200);
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", customer)), 401);
      assert.strictEqual(yield* statusWith("/api/staff/self", cookieOf("staff", acting)), 401);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", customer)), 200);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", admin)), 401);
      assert.strictEqual(yield* statusWith("/api/account", cookieOf("customer", acting)), 200);
      // Whoever acts for a customer does not touch how the customer signs in.
      assert.strictEqual(yield* statusWith("/api/sign-in", cookieOf("customer", customer)), 200);
      assert.strictEqual(yield* statusWith("/api/sign-in", cookieOf("customer", acting)), 403);
    }),
  );

  test.effect("lets programs act for an administrator, but not change how that one signs in", () =>
    Effect.gen(function* () {
      const id = yield* makeAdmin("admin", ["customers"]);
      const { key } = yield* operation(Staff.addKey(id, { description: "Shop", networks: [] }));
      const status = (path: string, sent: Sent = {}) =>
        Effect.map(
          send(path, { ...sent, headers: { authorization: `Bearer ${Redacted.value(key)}` } }),
          (answer) => answer.status,
        );
      assert.strictEqual(yield* status("/api/staff/customers"), 200);
      assert.strictEqual(yield* status("/api/staff/admins"), 403);
      assert.strictEqual(yield* status("/api/staff/self/keys"), 403);
      assert.strictEqual(yield* status("/api/account"), 401);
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
      assert.strictEqual(yield* status("seller", ["orders"]), 403);
      assert.strictEqual(yield* status("payer", ["billing", "billing.refunds"]), 403);
      assert.strictEqual(yield* status("manager", ["orders", "billing.refunds"]), 409, "nothing was paid");
    }),
  );

  test.effect("does not let the pages of other sites act for someone", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const cookie = cookieOf("customer", yield* sessionOf({ _tag: "Customer", id }));
      const status = (headers: Readonly<Record<string, string>>) =>
        Effect.map(
          send("/api/account/verification", { method: "POST", headers: { cookie, ...headers } }),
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

  test.effect("signs in and out", () =>
    Effect.gen(function* () {
      yield* makeAdmin("grace", ["support"]);
      const signIn = (secret: string) =>
        send("/api/sessions/staff", {
          method: "POST",
          body: { email: " Grace@Example.com", password: secret, code: null },
        });
      assert.strictEqual((yield* signIn("wrong")).status, 409);
      const { headers, status } = yield* signIn(Redacted.value(password));
      assert.strictEqual(status, 204);
      const [cookie, ...attributes] = String.split("; ")(headers.get("set-cookie") ?? "");
      assert.sameMembers(attributes, ["Max-Age=604800", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]);
      const now = statusWith("/api/staff/self", cookie);
      assert.strictEqual(yield* now, 200);
      yield* send("/api/sessions/staff", { method: "DELETE", headers: { cookie } });
      assert.strictEqual(yield* now, 401);
    }),
  );
});
