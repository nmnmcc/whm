/** How a new installation is set up in a browser, by whoever reads what the server writes. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Fiber, Layer, Option, Predicate, Redacted, type Schema, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock, TestConsole } from "effect/testing";

import { staffCookie } from "#domain/api/Access";
import { Database } from "#server/database/Database";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Pages from "#server/http/Pages";
import * as Installations from "#server/Installations";
import { inquiry, Office } from "#server/Operation";

import { jsonOf, origin, send } from "../support/calls.ts";
import { only } from "../support/program.ts";
import * as World from "../support/world.ts";

/** Nothing is built here, and no browser asks for scripts. */
const services = Layer.merge(Backend.layer, Layer.succeed(Assets, { vite: null, build: null, tags: () => "" })).pipe(
  Layer.provideMerge(HttpServer.layerServices),
  Layer.provideMerge(World.layer),
);

const home = {
  country: "JP",
  area: "13",
  locality: "千代田区",
  district: "",
  postcode: "100-0001",
  sortingCode: "",
  lines: ["千代田1-1"],
};
const given = {
  companyName: "葵ホスティング",
  companyAddress: home,
  language: "ja",
  timeZone: "Asia/Tokyo",
  currency: "JPY",
  admin: { name: "Ada", email: "ada@example.com", password: "correct horse battery staple" },
};
const follow = (token: string, company: Readonly<Record<string, Schema.Json>> = given) =>
  send("/api/installation", { method: "POST", body: { ...company, token } });

/** What ends the links that the server has given out so far. */
const tokens = Effect.map(
  TestConsole.logLines,
  Array.map((line) => {
    const says = "wsctl is not set up yet. Do that within an hour at https://my.example/admin/installation/";
    assert(Predicate.isString(line) && String.startsWith(line, says));
    return String.slice(says.length)(line);
  }),
);
const inviting = Effect.gen(function* () {
  const running = yield* Effect.forkScoped(Installations.invite);
  while (Array.isReadonlyArrayEmpty(yield* tokens)) yield* TestClock.withLive(Effect.sleep("5 millis"));
  return running;
});
const isOpen = (token: string) =>
  Effect.flatMap(send(`/api/installation?token=${token}`), (answer) => Effect.promise(() => answer.json()));

/** A page as a browser gets it. */
const page = Effect.fnUntraced(function* (path: string, cookie = "") {
  const answer = yield* HttpRouter.toHttpEffect(Pages.layer);
  const asked = HttpServerRequest.fromWeb(
    new Request(new URL(path, origin), { headers: { "accept-language": "en", cookie } }),
  );
  return HttpServerResponse.toWeb(yield* Effect.provideService(answer, HttpServerRequest.HttpServerRequest, asked));
});
const textOf = (response: Response) => Effect.promise(() => response.text());

layer(services, { buildPerTest: true })("A new installation", (test) => {
  test.effect("is set up once by whoever has the link, who is signed in then", () =>
    Effect.gen(function* () {
      const running = yield* inviting;
      const token = only(yield* tokens);
      const before = yield* page("/");
      assert.strictEqual(before.status, 503);
      assert.include(yield* textOf(before), "wsctl is not set up yet");
      assert.isTrue(yield* isOpen(token));

      const wrong = yield* follow(token, { ...given, companyAddress: { ...home, area: "Berlin" } });
      World.isWith(yield* jsonOf(wrong), { _tag: "Refused", rule: "address_area_unknown" });
      const answers = yield* Effect.all([follow(token), follow(token)], { concurrency: 2 });
      assert.sameMembers(
        Array.map(answers, ({ status }) => status),
        [204, 409],
      );
      const cookies = Array.flatMap(answers, ({ headers }) => headers.getSetCookie());
      const cookie = only(Array.filter(cookies, String.startsWith(`${staffCookie.key}=`)));
      const [session] = String.split(";")(cookie);
      assert.strictEqual((yield* page("/admin/first-steps", session)).status, 200);
      const { settings } = yield* inquiry(Office);
      World.isWith(settings, { companyName: "葵ホスティング", language: "ja" });
      assert.strictEqual(settings.companyAddress?.country, "JP");
      const { read } = yield* Database;
      assert.strictEqual(only(yield* read.query.admins.findMany()).email, "ada@example.com");

      assert.isFalse(yield* isOpen(token));
      World.isWith(yield* jsonOf(yield* follow(token)), { _tag: "Refused", rule: "link_expired" });
      assert.strictEqual((yield* page("/")).status, 200);
      yield* TestClock.adjust("1 hour");
      yield* Fiber.join(running);
      assert.lengthOf(yield* tokens, 1);
    }),
  );

  test.effect("gives out another link when an hour is over, and the one before works no more", () =>
    Effect.gen(function* () {
      yield* inviting;
      const [first = ""] = yield* tokens;
      yield* TestClock.adjust("59 minutes");
      assert.isTrue(yield* isOpen(first));
      yield* TestClock.adjust("1 minute");
      while ((yield* tokens).length < 2) yield* TestClock.withLive(Effect.sleep("5 millis"));
      assert.isFalse(yield* isOpen(first));
      World.isWith(yield* jsonOf(yield* follow(first)), { _tag: "Refused", rule: "link_expired" });
      const [, second = ""] = yield* tokens;
      assert.isTrue(yield* isOpen(second));
    }),
  );

  test.effect("is set up by nobody who makes a link up", () =>
    Effect.gen(function* () {
      yield* inviting;
      const [until, mark = ""] = String.split(".")(only(yield* tokens));
      const later = `${Number(until) + 1}.${mark}`;
      for (const token of [later, `${until}.`, `${until}.${String.slice(1)(mark)}`, until, ".", "x", "%2E"]) {
        assert.isFalse(yield* Installations.isOpenTo(Redacted.make(token)), token);
      }
      assert.isTrue(yield* Installations.isOpenTo(Redacted.make(`${until}.${mark}`)));
      assert.strictEqual((yield* follow(later)).status, 409);
      const { read } = yield* Database;
      assert.isTrue(Option.isNone(Option.fromUndefinedOr(yield* read.query.admins.findFirst())));
    }),
  );
});
