import { assert, layer } from "@effect/vitest";
import { bodiesOf, database, json, problemsOf, Registrars, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect } from "effect";

import plugin, { registrar } from "../src/index.ts";

const { name, play, registration, valuesOf } = Registrars;

const held = { status: "active", expiresOn: "2027-03-01", nameservers: ["ns1.example.net"], locked: true };
const unknown = { status: 404, body: "Acme has no such domain." };

const open = (answers: Readonly<Record<string, Reply>>) =>
  play(
    {
      kind: registrar,
      settings: { apiKey: "secret", sandbox: true },
      commandOf: ({ method, url }) => `${method} ${url.pathname}`,
      usual: [],
    },
    answers,
  );

layer(database())("Acme", (it) => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("registers a domain once, with what the registry asks", () =>
    Effect.gen(function* () {
      const order = { [`POST /v1/domains/${name}/registration`]: json({ ...held, status: "pending" }) };
      const fresh = yield* open({ ...order, [`GET /v1/domains/${name}`]: unknown });
      const asked = { ...registration, fields: valuesOf({ membership: "4711" }) };
      assert.strictEqual(yield* fresh.registrar.register(asked), "pending_registration");
      const [ordered] = yield* bodiesOf(Array.filter(yield* fresh.received, ({ method }) => method === "POST"));
      assert.deepInclude(ordered, { years: registration.years, membership: "4711" });

      const again = yield* open({ ...order, [`GET /v1/domains/${name}`]: json(held) });
      assert.strictEqual(yield* again.registrar.register(registration), "active");
      assert.isFalse(Array.some(yield* again.received, ({ method }) => method === "POST"));
    }),
  );

  it.effect("adds no years that an earlier attempt has added", () =>
    Effect.gen(function* () {
      const renewal = { name, years: 1, premium: null };
      const answers = { [`GET /v1/domains/${name}`]: json(held), [`PATCH /v1/domains/${name}`]: json(held) };
      const { calls, registrar: opened } = yield* open(answers);
      yield* opened.renew({ ...renewal, expiresOn: Registrars.expiresOn });
      assert.strictEqual((yield* calls).length, 2);
      const renewed = yield* open({
        ...answers,
        [`GET /v1/domains/${name}`]: json({ ...held, expiresOn: "2028-03-01" }),
      });
      yield* renewed.registrar.renew({ ...renewal, expiresOn: Registrars.expiresOn });
      assert.strictEqual((yield* renewed.calls).length, 1);
    }),
  );
});
