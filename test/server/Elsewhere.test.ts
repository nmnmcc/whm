import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Logger } from "effect";

import { summarized } from "#server/http/Elsewhere";
import { refused } from "#server/modules/ModuleError";

describe("What another system says", () => {
  it.effect("is kept from customers, and stands in the log instead", () =>
    Effect.gen(function* () {
      const logged: Array<unknown> = [];
      const detail = "No such package: gold";
      const services = yield* Layer.build(Logger.layer([Logger.make(({ message }) => logged.push(message))]));
      const told = yield* Effect.flip(summarized(refused(detail))).pipe(Effect.provideContext(services));
      assert.deepStrictEqual([told.rule, told.detail], ["module_refused", undefined]);
      assert.deepStrictEqual(logged, [
        ["Another system did not do what a customer wanted", { reason: "Refused", detail }],
      ]);
    }),
  );
});
