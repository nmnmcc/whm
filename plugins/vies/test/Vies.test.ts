import { assert, layer } from "@effect/vitest";
import {
  bodiesOf,
  database,
  json as ok,
  open,
  problemsOf,
  type Reply,
  vatNumber as number,
} from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Struct } from "effect";

import plugin from "../src/index.ts";
import { vies } from "../src/Vies.ts";

const german = number("DE123456789");
const own = number("ATU12345678");

const found = {
  countryCode: "DE",
  vatNumber: "123456789",
  requestDate: "2026-01-15T10:00:00.000Z",
  valid: true,
  requestIdentifier: "WAPIAAAAZ1",
  name: "Ada GmbH",
  address: "Hauptstr. 1\n10115 Berlin",
};

/** The question of an operator who wants a proof. */
const proven = {
  countryCode: "DE",
  vatNumber: "123456789",
  requesterMemberStateCode: "AT",
  requesterNumber: "U12345678",
};

const problem = (error: string): Reply => ok({ actionSucceed: false, errorWrappers: [{ error }] });

const asked = Effect.fnUntraced(function* (...answers: ReadonlyArray<Reply>) {
  const left = [...answers];
  const { opened: authority, received } = yield* open(vies, {}, () => left.shift() ?? problem("NOTHING_LEFT"));
  return { answer: yield* Effect.result(authority.check(german, own)), received: yield* received };
});

const answerTo = (...answers: ReadonlyArray<Reply>) => Effect.map(asked(...answers), Struct.get("answer"));

layer(database())("VIES", (it) => {
  it("loads, with its words in every language", () => {
    assert.deepStrictEqual(problemsOf(plugin), []);
  });

  it.effect("says whose number it is, and gives a proof of the question", () =>
    Effect.gen(function* () {
      const { answer, received } = yield* asked(ok(found));
      assert.deepNestedInclude(answer, {
        success: {
          isValid: true,
          name: "Ada GmbH",
          address: "Hauptstr. 1\n10115 Berlin",
          reference: "WAPIAAAAZ1",
        },
      });
      assert.deepStrictEqual(
        Array.map(received, ({ method, url }) => `${method} ${url.href}`),
        ["POST https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number"],
      );
      assert.deepStrictEqual(yield* bodiesOf(received), [proven]);
    }),
  );

  it.effect("leaves out what a state does not tell", () =>
    Effect.gen(function* () {
      assert.deepNestedInclude(yield* answerTo(ok({ ...found, name: "---", address: "---" })), {
        success: { isValid: true, name: "", address: "", reference: "WAPIAAAAZ1" },
      });
    }),
  );

  it.effect("does not know a number that is not valid or cannot be one", () =>
    Effect.gen(function* () {
      const unknown = { ...found, valid: false, name: "---", address: "---" };
      assert.deepNestedInclude(yield* answerTo(ok(unknown)), { "success.isValid": false });
      assert.deepNestedInclude(yield* answerTo(problem("INVALID_INPUT")), { "success.isValid": false });
    }),
  );

  it.effect("is asked without the operator's number if that is the wrong one", () =>
    Effect.gen(function* () {
      const { answer, received } = yield* asked(
        problem("INVALID_REQUESTER_INFO"),
        ok({ ...found, requestIdentifier: "" }),
      );
      assert.deepNestedInclude(answer, { "success.isValid": true, "success.reference": "" });
      assert.deepStrictEqual(yield* bodiesOf(received), [proven, { countryCode: "DE", vatNumber: "123456789" }]);
    }),
  );

  it.effect("says nothing about a number while the state is away", () =>
    Effect.gen(function* () {
      for (const answer of [
        problem("MS_UNAVAILABLE"),
        problem("MS_MAX_CONCURRENT_REQ"),
        { status: 502, body: "<html>Bad gateway</html>" },
      ]) {
        assert.deepNestedInclude(yield* answerTo(answer), { "failure.reason": "Unreachable" });
      }
    }),
  );
});
