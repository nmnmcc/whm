/** In which account somebody is who has several open beside each other. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Layer, Redacted, Schema, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";

import { accountHeader, customerCookie } from "#domain/api/Access";
import type { CustomerId } from "#domain/Ids";
import { asThemselves } from "#server/Actor";
import { Changes } from "#server/database/Changes";
import { Database } from "#server/database/Database";
import * as Answers from "#server/http/Answers";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Sessions from "#server/Sessions";
import * as Users from "#server/Users";

import { actFor, addAdmin, addMember } from "../support/desk.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.mergeAll(
  Backend.layer,
  Changes.layer,
  Layer.succeed(Assets, { vite: null, build: null, tags: () => "" }),
).pipe(Layer.provideMerge(HttpServer.layerServices), Layer.provideMerge(World.layer));

const site = "https://my.example";
const Account = Schema.Struct({ name: Schema.String });

interface Asked {
  readonly path?: string;
  /** What the page says of itself. */
  readonly named?: string;
  /** The page on which the link stands. */
  readonly from?: string;
  /** From where the browser says that it comes, which is the site itself unless something else is said. */
  readonly comes?: "cross-site" | "none" | "same-origin" | "same-site";
}

/** What the holder of a session is told who asks for the account: its name, or how they are refused. */
const asking = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const answer = yield* HttpRouter.toHttpEffect(Answers.layer);
  return ({ comes = "same-origin", from, named, path = "/api/account" }: Asked = {}) => {
    const headers = {
      cookie: `${customerCookie.key}=${Redacted.value(token)}`,
      "sec-fetch-site": comes,
      ...(named === undefined ? {} : { [accountHeader]: named }),
      ...(from === undefined ? {} : { referer: from }),
    };
    const request = HttpServerRequest.fromWeb(new Request(`${site}${path}`, { headers }));
    return Effect.gen(function* () {
      const response = yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, request);
      if (response.status !== 200 || !String.startsWith("/api/")(path)) return response.status;
      const body = yield* Effect.promise(() => HttpServerResponse.toWeb(response).json());
      return (yield* Schema.decodeUnknownEffect(Account)(body)).name;
    });
  };
});

/** Somebody who owns two accounts and is signed in, not yet in either of them. */
const owner = Effect.gen(function* () {
  const { id: first } = yield* World.addCustomer("First");
  const person = yield* World.ownerOf(first);
  const { id: second } = yield* World.addCustomer("Second", { ownerId: person.id });
  const token = yield* operation(Sessions.begin(person, ["password"]));
  const choose = (id: CustomerId) => operation(Sessions.choose(person.id, token, id)).pipe(asThemselves(person, ""));
  return { person, first, second, token, choose, ask: yield* asking(token) };
});

const entriesInto = (id: CustomerId) =>
  Database.use(({ read }) =>
    read.query.activities.findMany({ where: { customerId: id }, columns: { activity: true } }),
  ).pipe(Effect.map(Array.countBy(({ activity }) => activity._tag === "AccountEntered")));

layer(services, { buildPerTest: true })("A page about one of several accounts", (test) => {
  test.effect("stays in it when another one is chosen in the next tab", () =>
    Effect.gen(function* () {
      const { ask, choose, first, second } = yield* owner;
      yield* choose(first);
      assert.strictEqual(yield* ask({ named: first }), "First");
      yield* choose(second);
      // What is kept of one is not given to the other.
      assert.strictEqual(yield* ask({ named: second }), "Second");
      assert.strictEqual(yield* ask({ named: first }), "First");
      assert.strictEqual(yield* ask({ named: second }), "Second");
      // What says nothing of it is in the one that was chosen last.
      assert.strictEqual(yield* ask(), "Second");
    }).pipe(Effect.scoped),
  );

  test.effect("is the one that a page without an account goes on in, once it was loaded", () =>
    Effect.gen(function* () {
      const { ask, choose, first, second } = yield* owner;
      yield* choose(first);
      yield* choose(second);
      // What a page asks for changes nothing, or two tabs would take it from each other all the time.
      assert.strictEqual(yield* ask({ named: first }), "First");
      assert.strictEqual(yield* ask(), "Second");
      yield* ask({ path: `/invoices?account=${first}` });
      assert.strictEqual(yield* ask(), "First");
      yield* ask({ path: "/invoices?account=nonsense" });
      assert.strictEqual(yield* ask(), "First");
    }).pipe(Effect.scoped),
  );

  test.effect("is not the one that the next page goes on in because another site has sent the browser there", () =>
    Effect.gen(function* () {
      const { ask, choose, first, second } = yield* owner;
      yield* choose(first);
      yield* choose(second);
      const page = `/invoices?account=${first}`;
      // The page is of that account, as a link in a mail on the web leads there as well. But what somebody chose is theirs.
      yield* ask({ path: page, comes: "cross-site" });
      assert.strictEqual(yield* ask(), "Second");
      yield* ask({ path: page, comes: "same-site" });
      assert.strictEqual(yield* ask(), "Second");
      // Whoever opens it themselves, from a bookmark or from a mail outside of the browser, has chosen it.
      yield* ask({ path: page, comes: "none" });
      assert.strictEqual(yield* ask(), "First");
    }).pipe(Effect.scoped),
  );

  test.effect("has its links, pictures and files from the same account", () =>
    Effect.gen(function* () {
      const { ask, choose, first, second } = yield* owner;
      yield* choose(first);
      yield* choose(second);
      const page = `${site}/invoices?account=${first}`;
      assert.strictEqual(yield* ask({ from: page }), "First");
      assert.strictEqual(yield* ask({ path: `/api/account?account=${first}` }), "First");
      // What is said nearer to the question counts more.
      assert.strictEqual(yield* ask({ path: `/api/account?account=${second}`, from: page }), "Second");
      assert.strictEqual(yield* ask({ named: second, path: `/api/account?account=${first}`, from: page }), "Second");
      // Nobody else says in which account somebody is.
      assert.strictEqual(yield* ask({ from: `https://elsewhere.example/?account=${first}` }), "Second");
      assert.strictEqual(yield* ask({ from: `${site}.elsewhere.example/?account=${first}` }), "Second");
      assert.strictEqual(yield* ask({ from: "nonsense" }), "Second");
    }).pipe(Effect.scoped),
  );

  test.effect("is of no other account than it says, whatever that is", () =>
    Effect.gen(function* () {
      const { ask, choose, first, second } = yield* owner;
      yield* choose(first);
      // They could come into it, but have not: its log would not know that they are there.
      assert.strictEqual(yield* ask({ named: second }), 401);
      assert.strictEqual(yield* entriesInto(second), 0);
      yield* choose(second);
      assert.strictEqual(yield* entriesInto(second), 1);
      assert.strictEqual(yield* ask({ named: second }), "Second");
      const { id: stranger } = yield* World.addCustomer("Mallory");
      yield* Effect.forEach([stranger, `${first}0`, "", "nonsense", `${first}, ${second}`], (named) =>
        Effect.map(ask({ named }), (told) => assert.strictEqual(told, 401, named)),
      );
      assert.strictEqual(yield* ask({ path: "/api/account?account=nonsense" }), 401);
    }).pipe(Effect.scoped),
  );

  test.effect("is over once they are let out of it, and those about the others are not", () =>
    Effect.gen(function* () {
      const { id: host } = yield* World.addCustomer("Host");
      const { userId } = yield* addMember(host, { rights: World.rightsTo("profile") });
      const { id: own } = yield* World.addCustomer("Own", { ownerId: userId });
      const person = { _tag: "User", id: userId } as const;
      const token = yield* operation(Sessions.begin(person, ["password"]));
      const ask = yield* asking(token);
      yield* Effect.forEach([own, host], (id) =>
        operation(Sessions.choose(userId, token, id)).pipe(asThemselves(person, "")),
      );
      assert.strictEqual(yield* ask({ named: host }), "Host");
      yield* operation(Users.leave(userId, host)).pipe(asThemselves(person, ""));
      assert.strictEqual(yield* ask({ named: host }), 401);
      assert.strictEqual(yield* ask(), 401);
      assert.strictEqual(yield* ask({ named: own }), "Own");
    }).pipe(Effect.scoped),
  );

  test.effect("is of one account only for who came by a link, and for staff who act for a customer", () =>
    Effect.gen(function* () {
      const { choose, first, person, second } = yield* owner;
      yield* choose(first);
      yield* choose(second);
      const byLink = yield* asking(yield* operation(Sessions.beginByLink(person.id, first)));
      assert.strictEqual(yield* byLink({ named: first }), "First");
      assert.strictEqual(yield* byLink({ named: second }), 401);
      const id = yield* addAdmin("Grace");
      const acting = yield* asking(yield* actFor(first, id));
      assert.strictEqual(yield* acting(), "First");
      assert.strictEqual(yield* acting({ named: second }), 401);
    }).pipe(Effect.scoped),
  );
});
