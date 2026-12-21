import { assert, describe, it, layer } from "@effect/vitest";
import { DateTime, Effect, Layer, Redacted } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";

import { changed, Change, empty, type Item, Keep } from "#customer/Basket";
import type { CartDomain, KeptDomain } from "#domain/Cart";
import { ProductId } from "#domain/Ids";
import { PromotionCode } from "#domain/Promotions";
import { HostName, Line, Slug } from "#domain/Text";

/** A plan, as the browser keeps it. */
const encoded = `{
  "product": {
    "productId": "0198f000-0000-7000-8000-000000000001",
    "parentId": null,
    "quantity": 1,
    "cycle": "monthly",
    "domain": null,
    "choices": [],
    "addons": []
  },
  "shelf": { "group": "hosting", "product": "starter" },
  "name": { "text": "Starter", "language": "en" }
}`;
const plan: Item = {
  product: {
    productId: ProductId.make("0198f000-0000-7000-8000-000000000001"),
    parentId: null,
    quantity: 1,
    cycle: "monthly",
    domain: null,
    choices: [],
    addons: [],
  },
  shelf: { group: Slug.make("hosting"), product: Slug.make("starter") },
  name: { text: "Starter", language: "en" },
};

const domain = (name: string, years = 1): KeptDomain => ({
  name: HostName.make(name),
  kind: "register",
  years,
  authCode: null,
  extras: [],
  nameservers: [],
  language: null,
});

const both = Change.cases.Added.make({ items: [plan], domains: [domain("ada.com")], renewals: [] });

describe("What is in the basket", () => {
  it("is one of each domain, as it was last chosen", () => {
    const { domains } = changed(
      changed(empty, both),
      Change.cases.Added.make({ items: [], domains: [domain("bob.com"), domain("ada.com", 2)], renewals: [] }),
    );
    assert.deepStrictEqual(domains, [domain("ada.com", 2), domain("bob.com")]);
  });

  it("goes one by one", () => {
    const twice = changed(changed(empty, both), both);
    const once = changed(twice, Change.cases.ItemRemoved.make({ item: plan }));
    assert.deepStrictEqual(once.items, [plan]);
    const none = changed(once, Change.cases.DomainRemoved.make({ name: HostName.make("ada.com") }));
    assert.deepStrictEqual(none.domains, []);
  });
});

/** Does it with what the browser keeps, and says what is in the basket then. */
const keep = (change: Change | null, known = empty) => Keep.make({ change, known }).effect;

layer(Keep.layer.pipe(Layer.provideMerge(KeyValueStore.layerMemory)), { buildPerTest: true })("The basket", (test) => {
  test.effect("is there again when someone comes back", () =>
    Effect.gen(function* () {
      const filled = yield* keep(both);
      assert.deepStrictEqual(yield* keep(null), filled);
      assert.deepStrictEqual(filled, { ...empty, items: [plan], domains: [domain("ada.com")] });
    }),
  );

  test.effect("never leaves with the browser what a registry was told of someone", () =>
    Effect.gen(function* () {
      const told: CartDomain = { ...domain("ada.us"), answers: { us_nexus: Redacted.make("C11") } };
      yield* keep(Change.cases.Added.make({ items: [], domains: [told], renewals: [] }));
      assert.deepStrictEqual((yield* keep(null)).domains, [domain("ada.us")]);
      const { get } = yield* KeyValueStore.KeyValueStore;
      assert.notInclude(yield* get("wsctl-cart"), "C11");
    }),
  );

  test.effect("drops what does not fit any more and keeps the rest", () =>
    Effect.gen(function* () {
      const storage = yield* KeyValueStore.KeyValueStore;
      yield* storage.set(
        "wsctl-cart",
        `{
          "items": [{ "product": "of an earlier version" }, ${encoded}],
          "domains": [7],
          "promotion": "not a code!",
          "referral": { "code": "ada" }
        }`,
      );
      assert.deepStrictEqual(yield* keep(null), { ...empty, items: [plan] });
      yield* storage.set("wsctl-cart", "nothing that anyone can read");
      assert.deepStrictEqual(yield* keep(null), empty);
    }),
  );

  test.effect("remembers who brought someone for a while, also after they have ordered", () =>
    Effect.gen(function* () {
      const until = DateTime.add(yield* DateTime.now, { days: 90 });
      const referral = { code: Line.make("ada"), until };
      yield* keep(both);
      yield* keep(Change.cases.PromotionChosen.make({ promotion: PromotionCode.make("WELCOME") }));
      yield* keep(Change.cases.Referred.make({ referral }));
      assert.deepStrictEqual(yield* keep(Change.cases.Ordered.make({})), { ...empty, referral });
      yield* TestClock.adjust("89 days");
      assert.deepStrictEqual((yield* keep(null)).referral, referral);
      yield* TestClock.adjust("1 day");
      assert.strictEqual((yield* keep(null)).referral, null);
    }),
  );
});

const full = new KeyValueStore.KeyValueStoreError({ message: "The browser keeps nothing", method: "set" });
const refusing = Layer.succeed(
  KeyValueStore.KeyValueStore,
  KeyValueStore.makeStringOnly({
    get: () => Effect.fail(full),
    set: () => Effect.fail(full),
    remove: () => Effect.fail(full),
    clear: Effect.fail(full),
    keys: Effect.fail(full),
    size: Effect.fail(full),
  }),
);

layer(Keep.layer.pipe(Layer.provide(refusing)))("A browser that keeps nothing", (test) => {
  test.effect("still has a basket as long as the page is open", () =>
    Effect.gen(function* () {
      const filled = yield* keep(both);
      assert.deepStrictEqual(filled.items, [plan]);
      assert.deepStrictEqual(yield* keep(null, filled), filled);
    }),
  );
});
