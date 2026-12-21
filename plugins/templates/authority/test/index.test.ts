import { assert, layer } from "@effect/vitest";
import { database, failureOf, json, open, problemsOf, type Reply, vatNumber } from "@nmnmcc/wsctl/plugin/testing";
import { Effect } from "effect";

import plugin, { authority } from "../src/index.ts";

const asked = Effect.fnUntraced(function* (answer: Reply) {
  const { opened } = yield* open(authority, { apiKey: "secret" }, () => answer);
  return yield* opened.check(vatNumber("GB123456789"), null);
});

layer(database())("Acme", (it) => {
  it("loads", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("says whose number it is", () =>
    Effect.gen(function* () {
      const company = { name: "Ada Ltd", address: "1 Main Street, London" };
      assert.deepStrictEqual(yield* asked(json(company)), { isValid: true, reference: "", ...company });
    }),
  );

  it.effect("tells a number that nobody has from an authority that is away", () =>
    Effect.gen(function* () {
      assert.isFalse((yield* asked({ status: 404, body: null })).isValid);
      const { reason } = yield* failureOf(asked({ status: 503, body: "Back soon." }));
      assert.strictEqual(reason, "Unreachable");
    }),
  );
});
