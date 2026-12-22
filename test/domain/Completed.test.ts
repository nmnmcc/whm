import { assert, describe, it } from "@effect/vitest";
import { Effect, Redacted, Schema } from "effect";

import { gathered } from "#domain/Completed";
import { Secret } from "#domain/Modules";
import * as Problem from "#domain/Problem";
import { Line } from "#domain/Text";

const about = { name: Line, addresses: Schema.Array(Line).check(Schema.isMinLength(1)) };
const Server = Schema.Struct({ ...about, secret: Secret });
const NewServer = gathered(Schema.Struct({ ...about, secret: Schema.optionalKey(Secret) }), Server);

describe("Something new of which a part is still missing", () => {
  it.effect("tells all that is wrong with it at once", () =>
    Effect.gen(function* () {
      const { issue } = yield* Effect.flip(
        Schema.decodeEffect(NewServer, { errors: "all" })({ name: "", addresses: [] }),
      );
      assert.sameMembers([...Problem.ofIssue(issue).keys()], ["name", "addresses", "secret"]);
    }),
  );

  it.effect("is what it is for once nothing is missing", () =>
    Effect.gen(function* () {
      const server = { name: "Tokyo 1", addresses: ["192.0.2.1"], secret: Redacted.make("abc") };
      assert.deepStrictEqual(yield* Schema.decodeEffect(NewServer)(server), server);
    }),
  );
});
