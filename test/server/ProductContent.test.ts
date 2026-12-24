import { assert, layer } from "@effect/vitest";
import { Array, Effect, Record, Struct } from "effect";
import { TestClock } from "effect/testing";

import { Price, zero } from "#domain/Amount";
import type { ProductId } from "#domain/Ids";
import type { Language } from "#domain/Language";
import { inquiry, operation } from "#server/Operation";
import * as ProductPreview from "#server/ProductPreview";
import * as Products from "#server/Products";
import * as ProductTranslations from "#server/ProductTranslations";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const translations = (id: ProductId) =>
  Effect.map(inquiry(ProductTranslations.list(id)), (all) =>
    Record.fromEntries(Array.map(all, (one) => [one.language, one])),
  );
const seen = (id: ProductId, language: Language) => inquiry(ProductPreview.view(id, { language }));
const publish = (id: ProductId) => operation(Products.publish(id, { parts: ["name", "description"], at: null }));

layer(World.layer, { buildPerTest: true })("The texts of a product", (test) => {
  test.effect("are compared with the original, whether they are published or wait", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { en, de } = yield* translations(id);
      assert.deepStrictEqual([en?.state, en?.changedAt, de?.state], ["original", null, "missing"]);

      const ada = yield* addAdmin("Ada");
      const draft = { name: { en: "Large", de: "Groß" }, description: { en: "For many sites" } };
      yield* operation(Products.draft(id, draft)).pipe(asAdmin(ada));
      const waiting = yield* translations(id);
      assert.deepStrictEqual([waiting["de"]?.state, waiting["de"]?.admin], ["incomplete", "Ada"]);
      yield* publish(id);
      assert.strictEqual((yield* translations(id))["de"]?.state, "incomplete");

      yield* TestClock.adjust("1 hour");
      yield* operation(Products.draft(id, { name: { en: "Huge", de: "Groß" }, description: { en: "For many sites" } }));
      assert.strictEqual((yield* translations(id))["de"]?.state, "outdated");
      yield* TestClock.adjust("1 hour");
      yield* operation(
        Products.draft(id, { name: { en: "Huge", de: "Riesig" }, description: { en: "For many sites" } }),
      );
      assert.strictEqual((yield* translations(id))["de"]?.state, "incomplete");
    }),
  );
});

layer(World.layer, { buildPerTest: true })("The preview of a product", (test) => {
  test.effect("shows it as the store will, in the language of a visitor", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const { payment } = yield* inquiry(Products.view(id));
      assert(payment._tag === "Recurring");
      yield* operation(
        Products.draft(id, {
          name: { en: "Large", de: "Groß" },
          payment: {
            ...payment,
            prices: [{ currency: World.usd, cycle: "monthly", price: Price.make(1200), setupFee: zero }],
          },
        }),
      );
      const { currency, group } = yield* seen(id, "de");
      assert.strictEqual(currency.code, World.usd);
      const [product, ...others] = group.products;
      assert.isEmpty(others);
      assert.deepStrictEqual(product?.name, { text: "Groß", language: "de" });
      assert.deepStrictEqual(Array.map(product?.offers ?? [], Struct.get("cycle")), ["monthly"]);
      assert.strictEqual(product?.offers[0]?.price, 1200);
    }),
  );

  test.effect("needs a place in the store", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 }, values: { groupId: null, slug: null } });
      assert.strictEqual((yield* Effect.flip(seen(id, "en")))._tag, "NotFound");
    }),
  );
});
