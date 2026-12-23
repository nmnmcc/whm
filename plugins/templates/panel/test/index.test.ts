import { assert, layer } from "@effect/vitest";
import { bodiesOf, database, failureOf, json, Panels, problemsOf } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, type Schema } from "effect";

import plugin, { panel } from "../src/index.ts";

const { account, givePassword, play, server } = Panels;

const site = {
  username: account.username,
  domain: account.domain,
  reference: account.id,
  usedMegabytes: 12.5,
  diskMegabytes: 1024,
};
const taken = { status: 409, body: "There is an account of this name." };

layer(database())("Acme", (it) => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("makes an account for a service, with what its customer chose", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* play(panel, () => json(site));
      const opened = yield* driver.open(server, { plan: "basic" });
      const { username } = yield* opened.create({ ...account, options: { disk: "5" } });
      assert.strictEqual(username, account.username);
      const requests = yield* received;
      assert.deepStrictEqual(
        Array.map(requests, ({ method, url }) => `${method} ${url.href}`),
        ["POST https://panel.example.net:8443/v1/accounts"],
      );
      const [asked] = yield* bodiesOf(requests);
      assert.deepInclude(asked, { username, plan: "basic", diskMegabytes: 5120, reference: account.id });
    }),
  );

  it.effect("finds what an earlier attempt has made, and nothing of somebody else", () =>
    Effect.gen(function* () {
      const having = (found: Schema.JsonObject) =>
        Effect.flatMap(
          play(panel, ({ method }) => (method === "POST" ? taken : json(found))),
          ({ driver }) => driver.open(server, { plan: "basic" }),
        );
      const again = yield* having(site);
      assert.strictEqual((yield* again.create(account)).username, account.username);
      assert.isTrue(Option.isSome(yield* again.earlier(account)));

      const other = yield* having({ ...site, reference: "another" });
      assert.deepStrictEqual(yield* failureOf(other.create(account)), { reason: "Refused", detail: taken.body });
      assert.isTrue(Option.isNone(yield* other.earlier(account)));
    }),
  );

  it.effect("gives an account a new password, and deletes one that is gone already", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(panel, ({ method }) =>
        method === "DELETE" ? { status: 404, body: "" } : json(site),
      );
      const opened = yield* driver.open(server, { plan: "basic" });
      yield* givePassword(opened, account);
      yield* opened.terminate(account);
      assert.strictEqual((yield* calls).length, 2);
    }),
  );
});
