import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Record, Struct } from "effect";

import { Price, zero } from "#domain/Amount";
import type { ProductId } from "#domain/Ids";
import type { ProductChange } from "#domain/Products";
import { Slug } from "#domain/Text";
import { inquiry, Office, operation } from "#server/Operation";
import * as ProductDrafts from "#server/ProductDrafts";
import * as ProductGroups from "#server/ProductGroups";
import * as Products from "#server/Products";
import * as ProductVersions from "#server/ProductVersions";
import * as Selling from "#server/Selling";
import * as Store from "#server/Store";

import { addAdmin, asAdmin } from "../support/desk.ts";
import * as World from "../support/world.ts";

const monthly = (price: number) =>
  ({
    _tag: "Recurring",
    prices: [{ currency: World.usd, cycle: "monthly", price: Price.make(price), setupFee: zero }],
    billingDay: null,
    chargeNextDays: 0,
    periods: null,
    renewAhead: null,
  }) as const satisfies ProductChange["payment"];

const viewed = (id: ProductId) => inquiry(Products.view(id));
/** The parts that wait, by their names. */
const waiting = (id: ProductId) =>
  Effect.map(inquiry(ProductDrafts.view(id)), ({ changes }) => Array.map(changes, Struct.get("part")));
/** Ends its sale today. */
const retired = (id: ProductId) => Office.use(({ today }) => Products.retire(id, { on: today, replacementId: null }));
const publish = (id: ProductId, ...parts: Parameters<typeof Products.publish>[1]["parts"]) =>
  operation(Products.publish(id, { parts, at: null }));
const soon = DateTime.makeUnsafe("2025-01-20T12:00:00Z");
const schedule = (
  id: ProductId,
  ...parts: Parameters<typeof publish> extends [unknown, ...infer Parts] ? Parts : never
) => operation(Products.publish(id, { parts, at: soon }));
/** What each part waits for, by its name. */
const times = (id: ProductId) =>
  Effect.map(inquiry(ProductDrafts.view(id)), ({ changes }) =>
    Record.fromEntries(Array.map(changes, ({ part, publishAt }) => [part, publishAt])),
  );
/** Each version with what is told of it, the newest first. */
const history = (id: ProductId) =>
  Effect.map(
    inquiry(ProductVersions.list(id)),
    Array.map(({ number, parts, price, status }) => [number, status, parts, price?.amount.amount ?? null]),
  );

layer(World.layer, { buildPerTest: true })("Changes of a product", (test) => {
  test.effect("wait until somebody publishes them, each by itself", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const before = yield* viewed(id);
      yield* operation(Products.draft(id, { name: { en: "Large" }, payment: monthly(1200), taxable: before.taxable }));
      assert.deepStrictEqual(yield* viewed(id), before);
      assert.sameMembers(yield* waiting(id), ["name", "payment"]);

      yield* publish(id, "name");
      assert.deepStrictEqual(yield* viewed(id), { ...before, name: { en: "Large" } });
      assert.deepStrictEqual(yield* waiting(id), ["payment"]);
      yield* publish(id, "payment");
      assert.isEmpty(yield* waiting(id));
      assert.deepStrictEqual(yield* history(id), [
        [2, "listed", ["payment"], 1200],
        [1, "listed", ["name"], 1000],
      ]);
    }),
  );

  test.effect("do not wait any more once the product is as they say", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000, annually: 10_000 } });
      const now = yield* viewed(id);
      assert(now.payment._tag === "Recurring");
      // The order of prices means nothing.
      yield* operation(
        Products.draft(id, { payment: { ...now.payment, prices: Array.reverse(now.payment.prices) }, name: now.name }),
      );
      assert.isEmpty(yield* waiting(id));

      yield* operation(Products.draft(id, { name: { en: "Large" }, taxable: false }));
      yield* operation(Products.draft(id, { name: now.name }));
      assert.deepStrictEqual(yield* waiting(id), ["taxable"]);
      yield* operation(Products.edit(id, { ...now, taxable: false }));
      assert.isEmpty(yield* waiting(id));

      yield* operation(Products.draft(id, { name: { en: "Large" }, taxable: true }));
      yield* operation(ProductDrafts.undo(id, "name"));
      assert.deepStrictEqual(yield* waiting(id), ["taxable"]);
      yield* operation(ProductDrafts.undo(id, null));
      assert.isEmpty(yield* waiting(id));
    }),
  );

  test.effect("are refused if they need what is gone", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const groupId = yield* operation(ProductGroups.addNamed({ en: "Servers" }));
      yield* operation(Products.draft(id, { place: { groupId, slug: Slug.make("large") } }));
      yield* operation(ProductGroups.remove(groupId));
      assert.strictEqual((yield* Effect.flip(publish(id, "place")))._tag, "Refused");
      assert.deepStrictEqual(yield* waiting(id), ["place"]);
    }),
  );
});

layer(World.layer, { buildPerTest: true })("Changes of a product with a time", (test) => {
  test.effect("are published then, for whoever wanted that", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const ada = yield* addAdmin("Ada");
      yield* operation(Products.draft(id, { name: { en: "Large" }, taxable: false, quantities: "several" }));
      yield* schedule(id, "name", "taxable").pipe(asAdmin(ada));
      assert.deepStrictEqual(yield* times(id), { name: soon, taxable: soon, quantities: null });

      yield* Products.orderPublications;
      assert.isEmpty(yield* World.waiting);
      yield* World.setDay("2025-01-21");
      yield* Products.orderPublications;
      // It is ordered once, however long that takes.
      yield* Products.orderPublications;
      assert.deepStrictEqual(yield* World.waiting, ["publish"]);
      yield* World.work;
      World.isWith(yield* viewed(id), { name: { en: "Large" }, taxable: false, quantities: "one" });
      assert.deepStrictEqual(yield* times(id), { quantities: null });
      const [version] = yield* inquiry(ProductVersions.list(id));
      World.isWith(version, { admin: "Ada", parts: ["name", "taxable"] });
    }),
  );

  test.effect("lose it once somebody changes them again, or takes it back", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      yield* operation(Products.draft(id, { name: { en: "Large" }, taxable: false, quantities: "several" }));
      yield* schedule(id, "name", "taxable", "quantities");
      yield* operation(Products.postpone(id, "taxable"));
      yield* operation(Products.draft(id, { name: { en: "Huge" }, quantities: "several" }));
      assert.deepStrictEqual(yield* times(id), { name: null, taxable: null, quantities: soon });

      yield* World.setDay("2025-01-21");
      yield* Products.orderPublications;
      // The worker comes to it only after this.
      yield* World.setDay("2025-01-22");
      yield* operation(Products.draft(id, { quantities: "one" }));
      yield* operation(Products.draft(id, { quantities: "several" }));
      yield* World.work;
      assert.sameMembers(yield* waiting(id), ["name", "taxable", "quantities"]);
    }),
  );

  test.effect("are told to staff if they need what is gone by then", () =>
    Effect.gen(function* () {
      const id = yield* World.addProduct({ prices: { monthly: 1000 } });
      const groupId = yield* operation(ProductGroups.addNamed({ en: "Servers" }));
      yield* operation(Products.draft(id, { place: { groupId, slug: Slug.make("large") } }));
      yield* schedule(id, "place");
      yield* operation(ProductGroups.remove(groupId));
      yield* World.setDay("2025-01-21");
      yield* Products.orderPublications;
      yield* World.work;
      const [failure, ...others] = yield* World.failures;
      assert.isEmpty(others);
      World.isWith(failure, { task: "publish", trouble: { _tag: "Rule", rule: "reference_missing", detail: null } });
      assert.deepStrictEqual(yield* times(id), { place: null });
    }),
  );
});

layer(World.layer, { buildPerTest: true })("A product that was never published", (test) => {
  test.effect("is seen by staff only, changed at once, and published by what its status says", () =>
    Effect.gen(function* () {
      const { id: customerId } = yield* World.addCustomer();
      const id = yield* operation(
        Products.start({
          name: { en: "Starter" },
          place: { _tag: "NewGroup", name: { en: "Web hosting" } },
          kind: "hosting",
          plan: null,
          price: Price.make(500),
          cycle: "monthly",
          status: "draft",
        }),
      );
      const slug = Slug.make("starter");
      const inStore = inquiry(Store.product(slug, { customerId: null, language: "en" }));
      const sold = Effect.map(World.onAccount(customerId, Selling.assortment), ({ products }) =>
        Array.some(products, (product) => product.id === id),
      );
      yield* operation(Products.draft(id, { description: { en: "Much space" } }));
      World.isWith(yield* viewed(id), { status: "draft", description: { en: "Much space" } });
      assert.isEmpty(yield* waiting(id));
      assert.isEmpty(yield* history(id));
      assert.strictEqual((yield* Effect.flip(inStore))._tag, "NotFound");
      assert.isFalse(yield* sold);

      yield* operation(Products.setStatus(id, "unlisted"));
      assert.strictEqual((yield* inStore).name.text, "Starter");
      assert.isTrue(yield* sold);
      yield* operation(retired(id));
      assert.strictEqual((yield* Effect.flip(inStore))._tag, "NotFound");
      assert.isFalse(yield* sold);
      yield* operation(retired(id));
      assert.deepStrictEqual(yield* history(id), [
        [2, "retired", [], 500],
        [1, "unlisted", [], 500],
      ]);
    }),
  );
});
