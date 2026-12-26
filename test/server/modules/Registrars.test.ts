/** What the drivers of registrars have in common. */
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Struct } from "effect";

import { HostName } from "#domain/Text";
import { everyPage } from "#server/modules/registrars/Common";

const names = Array.map(["one.example", "two.example", "three.example"], (name) => HostName.make(name));
const holdings = Array.map(names, (name) => ({ name, expiresOn: null, isLocked: null }));

const byTwo = (page: number) => Array.take(Array.drop(holdings, (page - 1) * 2), 2);

describe("What a registrar has on several pages", () => {
  const told = Effect.fnUntraced(function* (total: number | undefined, pageOf: (page: number) => typeof holdings) {
    const asked: Array<number> = [];
    const found = yield* everyPage((page) => {
      asked.push(page);
      return Effect.succeed({ some: pageOf(page), total });
    });
    return [Array.map(found, Struct.get("name")), asked] as const;
  });

  it.effect("is asked for until everything is there", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* told(3, byTwo), [names, [1, 2]]);
      assert.deepStrictEqual(yield* told(0, () => []), [[], [1]]);
    }),
  );

  it.effect("ends with a page that brings nothing new, whatever is said of their number", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* told(undefined, byTwo), [names, [1, 2, 3]]);
      // One that knows no pages gives the first one again and again.
      assert.deepStrictEqual(yield* told(9, () => holdings), [names, [1, 2]]);
    }),
  );
});
