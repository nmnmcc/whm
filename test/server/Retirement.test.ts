import { assert, layer } from "@effect/vitest";
import { Effect, Option } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import type { ProductId } from "#domain/Ids";
import type { Retirement } from "#domain/Products";
import { Slug } from "#domain/Text";
import { inquiry, operation } from "#server/Operation";
import * as Products from "#server/Products";
import * as Store from "#server/Store";

import * as World from "../support/world.ts";

/** Ends the sale of a product so many days after the test begins. */
const retire = (id: ProductId, days: number, replacementId: Retirement["replacementId"] = null) =>
  operation(Products.retire(id, { on: CalendarDate.addDays(World.begin, days), replacementId }));

/** The product that visitors see at an address. */
const at = (slug: string) =>
  Effect.map(
    Effect.option(inquiry(Store.product(Slug.make(slug), { customerId: null, language: "en" }))),
    Option.match({ onNone: () => null, onSome: ({ id }) => id }),
  );

const plan = World.addProduct({ prices: { monthly: 1000 } });

layer(World.layer, { buildPerTest: true })("The end of the sale of a product", (test) => {
  test.effect("comes on its day, and its address then leads to what stands in for it", () =>
    Effect.gen(function* () {
      const old = yield* plan;
      const next = yield* plan;
      yield* retire(old, 1, next);
      yield* Products.retireDue;
      World.isWith(yield* inquiry(Products.view(old)), { status: "listed" });
      assert.strictEqual(yield* at("plan-1"), old);

      yield* World.setDay("2025-01-16");
      yield* Products.retireDue;
      World.isWith(yield* inquiry(Products.view(old)), { status: "retired" });
      assert.strictEqual(yield* at("plan-1"), next);
      assert.strictEqual(yield* at("plan-2"), next);
    }),
  );

  test.effect("is taken back until then, and afterwards by putting the product on sale", () =>
    Effect.gen(function* () {
      const id = yield* plan;
      yield* retire(id, 1);
      yield* operation(Products.keep(id));
      World.isWith(yield* inquiry(Products.view(id)), { status: "listed", retirement: null });

      yield* retire(id, 1);
      yield* operation(Products.setStatus(id, "unlisted"));
      assert.isNotNull((yield* inquiry(Products.view(id))).retirement, "hiding it says nothing of its end");

      yield* retire(id, 0);
      assert.isNull(yield* at("plan-1"));
      yield* operation(Products.keep(id));
      assert.isNull(yield* at("plan-1"));
      yield* operation(Products.setStatus(id, "listed"));
      World.isWith(yield* inquiry(Products.view(id)), { status: "listed", retirement: null });
    }),
  );

  test.effect("leads on to the last one that is sold, and nowhere if none is", () =>
    Effect.gen(function* () {
      const first = yield* plan;
      const second = yield* plan;
      const third = yield* plan;
      yield* retire(first, 0, second);
      yield* retire(second, 0, third);
      assert.strictEqual(yield* at("plan-1"), third);

      yield* retire(third, 0, first);
      assert.isNull(yield* at("plan-1"));
      yield* operation(Products.setStatus(first, "listed"));
      assert.strictEqual(yield* at("plan-2"), first);

      yield* retire(first, 0, first);
      assert.deepStrictEqual((yield* inquiry(Products.view(first))).retirement, {
        on: World.begin,
        replacementId: null,
      });
    }),
  );
});
