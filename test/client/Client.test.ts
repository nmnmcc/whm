/** The client of the API for other programs, with wsctl at the other end. */
import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Layer, Redacted, Result, Schema } from "effect";
import { FetchHttpClient, HttpEffect, HttpServer } from "effect/http";

import * as Client from "#client/Client";
import { NewCustomer, Registration } from "#domain/Accounts";
import { TooMany } from "#domain/Errors";
import { Database } from "#server/database/Database";
import * as tables from "#server/database/schema/index";
import { Backend } from "#server/http/Backend";
import { operation } from "#server/Operation";
import * as Staff from "#server/Staff";

import { inVain, origin, patiently } from "../support/calls.ts";
import { addAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const services = Backend.layer.pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(World.layer));

const about = {
  name: "Kim Lee",
  company: "",
  email: "kim@example.com",
  address: null,
  phone: null,
  taxId: "",
  language: "en",
  timeZone: null,
  currency: "USD",
  marketing: false,
};
const newCustomer = Schema.decodeEffect(Schema.toCodecJson(NewCustomer))(about);
const registration = Schema.decodeEffect(Schema.toCodecJson(Registration))({
  ...about,
  address: {
    lines: ["Hauptstraße 1"],
    postcode: "10115",
    locality: "Berlin",
    district: "",
    area: "",
    sortingCode: "",
    country: "DE",
  },
  password: "correct horse battery staple",
});

const customers = Database.use(({ read }) => read.$count(tables.customers));

type Fetch = typeof globalThis.fetch;

/** The network to wsctl. What it does with the requests is up to the test. */
const network = Effect.gen(function* () {
  const { answer } = yield* Backend;
  const handle = HttpEffect.toWebHandler(answer);
  const context = yield* Effect.context();
  const fetch: Fetch = (input, init) => handle(new Request(input, init), context);
  return fetch;
});

/** Brings each request to wsctl, and loses the first `lost` answers. */
const losing = (reach: Fetch, lost: number) => {
  const sent = Array.empty<string | null>();
  const fetch: Fetch = (input, init) => {
    sent.push(new Headers(init?.headers).get("idempotency-key"));
    return reach(input, init).then((answer) =>
      sent.length > lost ? answer : Promise.reject(new TypeError("The connection is gone")),
    );
  };
  return { fetch, sent };
};

const withFetch = (fetch: Fetch) => Effect.provideService(FetchHttpClient.Fetch, fetch);

const addKey = Effect.gen(function* () {
  const { key } = yield* operation(
    Staff.addKey(yield* addAdmin("Ada"), { description: "Shop", permissions: ["all"], networks: [], days: null }),
  );
  return key;
});

layer(services, { buildPerTest: true })("The client", (test) => {
  test.effect("calls as whoever has the key, and as a stranger without one", () =>
    Effect.gen(function* () {
      const wsctl = yield* Client.make({ url: origin, key: yield* addKey });
      const stranger = yield* Client.make({ url: new URL(origin) });
      const { mine, refused } = yield* Effect.all({
        mine: wsctl.staffSelf.get(),
        refused: Effect.flip(stranger.staffSelf.get()),
      }).pipe(withFetch(yield* network));
      assert.strictEqual(mine.name, "Ada");
      assert.strictEqual(refused._tag, "Unauthorized");
    }),
  );

  test.effect("sends again what got no answer, and it is done once", () =>
    Effect.gen(function* () {
      const wsctl = yield* Client.make({ url: origin, key: yield* addKey });
      const { fetch, sent } = losing(yield* network, 2);
      yield* patiently(wsctl.customers.add({ payload: yield* newCustomer }).pipe(withFetch(fetch)));
      assert.strictEqual(yield* customers, 1);
      assert.lengthOf(sent, 3);
      assert.lengthOf(new Set(sent), 1);
    }),
  );

  test.effect("takes a key of the program, with which it can begin from the start", () =>
    Effect.gen(function* () {
      const key = yield* addKey;
      const payload = yield* newCustomer;
      const run = Effect.flatMap(Client.make({ url: origin, key }), (wsctl) => wsctl.customers.add({ payload })).pipe(
        Client.once("kim"),
        withFetch(yield* network),
      );
      assert.strictEqual(yield* run, yield* run);
      assert.strictEqual(yield* customers, 1);
    }),
  );

  test.effect("solves the puzzle, and does not send again what a stranger may have done", () =>
    Effect.gen(function* () {
      const stranger = yield* Client.make({ url: origin });
      const register = stranger.entrance.register({ payload: yield* registration });
      const reach = yield* network;
      const nothing = losing(reach, Infinity);
      assert.isTrue(Result.isFailure(yield* Effect.result(register.pipe(withFetch(nothing.fetch)))));
      assert.lengthOf(nothing.sent, 1);
      yield* register.pipe(withFetch(reach));
      assert.strictEqual(yield* customers, 1);
    }),
  );

  test.effect("waits as long as a limit says, but not for longer than a minute", () =>
    Effect.gen(function* () {
      const wsctl = yield* Client.make({ url: origin, key: Redacted.make("a key") });
      const tooMany = yield* Schema.encodeEffect(Schema.fromJsonString(Schema.toCodecJson(TooMany)))(
        new TooMany({ policy: "order", limit: 1, seconds: 60, until: yield* DateTime.now }),
      );
      const limited = (seconds: number) => {
        let asked = 0;
        const fetch: Fetch = () => {
          asked += 1;
          return Promise.resolve(
            new Response(tooMany, {
              status: 429,
              headers: { "content-type": "application/json", "retry-after": `${seconds}` },
            }),
          );
        };
        return Effect.map(inVain(Effect.flip(wsctl.staffHosted.lookAgain().pipe(withFetch(fetch)))), ({ _tag }) => ({
          _tag,
          asked,
        }));
      };
      assert.deepStrictEqual(yield* limited(30), { _tag: "TooMany", asked: 5 });
      assert.deepStrictEqual(yield* limited(900), { _tag: "TooMany", asked: 1 });
    }),
  );
});
