/** How a new installation is set up in a browser, by whoever reads what the server writes. */
import { assert, layer } from "@effect/vitest";
import { Array, Effect, Fiber, Layer, Option, Predicate, Redacted, Schema, String } from "effect";
import { HttpRouter, HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http";
import { TestClock, TestConsole } from "effect/testing";

import { staffCookie } from "#domain/api/Access";
import { Company } from "#domain/Installation";
import type { PasskeyCreated } from "#domain/Passkeys";
import { Email } from "#domain/Text";
import { Actor } from "#server/Actor";
import { Database } from "#server/database/Database";
import * as Entrance from "#server/Entrance";
import { Assets } from "#server/http/Assets";
import { Backend } from "#server/http/Backend";
import * as Pages from "#server/http/Pages";
import * as Installations from "#server/Installations";
import { inquiry, Office } from "#server/Operation";
import * as Sessions from "#server/Sessions";

import { jsonOf, origin, send } from "../support/calls.ts";
import * as Device from "../support/device.ts";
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
const company = {
  companyName: "葵ホスティング",
  companyAddress: home,
  companyTaxId: "T1234567890123",
  language: "ja",
  timeZone: "Asia/Tokyo",
  currency: "JPY",
  vatRate: 10_000,
};
const decodeCompany = Schema.decodeUnknownEffect(Company);
const ada = { name: "Ada", email: "ada@example.com", language: "en" };
const password = "correct horse battery staple";
const given = { company, administrator: { ...ada, key: { password } } };
const post = (path: string, body: Readonly<Record<string, Schema.Json>>) =>
  send(`/api/installation${path}`, { method: "POST", body });
const follow = (token: string, installation: Readonly<Record<string, Schema.Json>> = given) =>
  post("", { ...installation, token });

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
const linkOf = (token: string) => Effect.flatMap(send(`/api/installation?token=${token}`), jsonOf);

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
      World.isWith(yield* linkOf(token), { _tag: "Open" });

      const wrong = yield* follow(token, {
        ...given,
        company: { ...company, companyAddress: { ...home, area: "Berlin" } },
      });
      World.isWith(yield* jsonOf(wrong), { _tag: "Refused", rule: "address_area_unknown" });
      const answers = yield* Effect.all([follow(token), follow(token)], { concurrency: 2 });
      assert.sameMembers(
        Array.map(answers, ({ status }) => status),
        [200, 409],
      );
      const cookies = Array.flatMap(answers, ({ headers }) => headers.getSetCookie());
      const cookie = only(Array.filter(cookies, String.startsWith(`${staffCookie.key}=`)));
      const [session] = String.split(";")(cookie);
      assert.strictEqual((yield* page("/admin/first-steps", session)).status, 200);
      const { settings } = yield* inquiry(Office);
      World.isWith(settings, {
        companyName: "葵ホスティング",
        companyTaxId: "T1234567890123",
        language: "ja",
        taxes: true,
      });
      assert.strictEqual(settings.companyAddress?.country, "JP");
      const { read } = yield* Database;
      World.isWith(only(yield* read.query.admins.findMany()), { email: "ada@example.com", language: "en" });
      World.isWith(only(yield* read.query.taxRules.findMany()), { country: "JP", area: null, level: 1, rate: 10_000 });

      assert.deepStrictEqual(yield* linkOf(token), { _tag: "Done" });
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
      World.isWith(yield* linkOf(first), { _tag: "Open", until: "2025-01-15T13:00:00.000Z" });
      yield* TestClock.adjust("1 minute");
      while ((yield* tokens).length < 2) yield* TestClock.withLive(Effect.sleep("5 millis"));
      assert.deepStrictEqual(yield* linkOf(first), { _tag: "Over", since: "2025-01-15T13:00:00.000Z" });
      World.isWith(yield* jsonOf(yield* follow(first)), { _tag: "Refused", rule: "link_expired" });
      const [, second = ""] = yield* tokens;
      World.isWith(yield* linkOf(second), { _tag: "Open" });
    }),
  );

  test.effect("is set up by nobody who makes a link up", () =>
    Effect.gen(function* () {
      yield* inviting;
      const [until, mark = ""] = String.split(".")(only(yield* tokens));
      const later = `${Number(until) + 1}.${mark}`;
      for (const token of [later, `${until}.`, `${until}.${String.slice(1)(mark)}`, until, ".", "x", "%2E"]) {
        assert.deepStrictEqual(yield* Installations.linkOf(Redacted.make(token)), { _tag: "Over", since: null }, token);
      }
      World.isWith(yield* Installations.linkOf(Redacted.make(`${until}.${mark}`)), { _tag: "Open" });
      const said = yield* Effect.all([
        follow(later),
        post("/administrator", { token: later, administrator: { ...ada, password } }),
        post("/passkey", { token: later, name: ada.name, email: ada.email }),
      ]);
      assert.deepStrictEqual(
        Array.map(said, ({ status }) => status),
        [409, 409, 409],
      );
      const { read } = yield* Database;
      assert.isTrue(Option.isNone(Option.fromUndefinedOr(yield* read.query.admins.findFirst())));
    }),
  );

  test.effect("says of a bad password before it asks for the company", () =>
    Effect.gen(function* () {
      yield* inviting;
      const token = only(yield* tokens);
      const examined = (chosen: string | null) =>
        post("/administrator", { token, administrator: { ...ada, password: chosen } });
      World.isWith(yield* jsonOf(yield* examined("QwertyUiop1234567890")), { rule: "password_leaked" });
      assert.strictEqual((yield* examined(password)).status, 204);
      assert.strictEqual((yield* examined(null)).status, 204);
      const { read } = yield* Database;
      assert.isTrue(Option.isNone(Option.fromUndefinedOr(yield* read.query.admins.findFirst())));
    }),
  );

  test.effect("gives its first administrator recovery codes for the passkey that they choose", () =>
    Effect.gen(function* () {
      yield* inviting;
      const token = Redacted.make(only(yield* tokens));
      const whose = { token, name: ada.name, email: Email.make(ada.email) };
      const device = Device.make("laptop");
      const other = Device.make("tablet");
      const installed = Effect.fnUntraced(function* (passkey: PasskeyCreated) {
        const input = yield* decodeCompany(company);
        const administrator = { ...ada, email: whose.email, language: "en", key: { passkey } } as const;
        return yield* Installations.follow({ token, company: input, administrator }).pipe(Effect.result);
      });
      const refused = yield* installed(
        other.create({ ...(yield* Installations.proposePasskey(whose)), challenge: "bWFkZSB1cA" }),
      );
      World.isWith(yield* Effect.flip(Effect.fromResult(refused)), { rule: "passkey_refused" });
      const { codes, token: session } = yield* Effect.fromResult(
        yield* installed(device.create(yield* Installations.proposePasskey(whose))),
      );
      assert.lengthOf(codes, 10);
      World.isWith(Option.getOrUndefined(yield* Sessions.staffOf(session, "")), { name: "Ada", permissions: ["all"] });
      const { read } = yield* Database;
      const boss = only(yield* read.query.admins.findMany({ with: { passkeys: true } }));
      assert.isNull(boss.passwordHash);
      assert.lengthOf(boss.passkeys, 1);
      const shown = device.show(yield* Entrance.requestPasskey("staff"));
      yield* Entrance.signInWithPasskey("staff", shown);
    }).pipe(Effect.provideService(Actor, { _tag: "Guest", ip: "198.51.100.7" })),
  );
});
