import { assert, layer } from "@effect/vitest";
import { Array, DateTime, Effect, Layer, Redacted, Struct } from "effect";
import { KeyValueStore } from "effect/persistence";
import { TestClock } from "effect/testing";

import { Change, type Contents, empty, Keep, type NewItem } from "#customer/Basket";
import type { CartDomain, KeptDomain } from "#domain/Cart";
import { ProductId } from "#domain/Ids";
import { PromotionCode } from "#domain/Promotions";
import { HostName, Line, Slug } from "#domain/Text";

/** A plan, as the browser keeps it. */
const encoded = `{
  "id": "one",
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
const plan: NewItem = {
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

const both = Change.cases.Added.make({ items: [plan], domains: [domain("ada.com")] });

/** Does it with what the browser keeps, and says what is in the basket then. */
const keep = (change: Change | null, known = empty) => Keep.make({ change, known }).effect;

/** What there is of products, whatever the basket calls each. */
const productsIn = ({ items }: Contents): ReadonlyArray<NewItem> => Array.map(items, Struct.omit(["id"]));

layer(Keep.layer.pipe(Layer.provideMerge(KeyValueStore.layerMemory)), { buildPerTest: true })("The basket", (test) => {
  test.effect("is there again when someone comes back", () =>
    Effect.gen(function* () {
      const filled = yield* keep(both);
      assert.deepStrictEqual(yield* keep(null), filled);
      assert.deepStrictEqual(productsIn(filled), [plan]);
      assert.deepStrictEqual(filled.domains, [domain("ada.com")]);
    }),
  );

  test.effect("has one of each domain, as it was last chosen", () =>
    Effect.gen(function* () {
      yield* keep(both);
      const next = Change.cases.Added.make({ items: [], domains: [domain("bob.com"), domain("ada.com", 2)] });
      const { domains } = yield* keep(next);
      assert.deepStrictEqual(domains, [domain("ada.com", 2), domain("bob.com")]);
    }),
  );

  test.effect("loses one thing at a time, which can come back as it was", () =>
    Effect.gen(function* () {
      yield* keep(both);
      const { items } = yield* keep(both);
      assert.lengthOf(items, 2);
      const [first, second] = items;
      assert(first !== undefined && second !== undefined);
      const once = yield* keep(Change.cases.ItemRemoved.make({ id: first.id }));
      assert.deepStrictEqual(once.items, [second]);
      const less = { ...second, product: { ...second.product, quantity: 2 } };
      const changed = yield* keep(Change.cases.Put.make({ items: [less, first], domains: [] }));
      assert.deepStrictEqual(changed.items, [less, first]);
      const none = yield* keep(Change.cases.DomainRemoved.make({ name: HostName.make("ada.com") }));
      assert.deepStrictEqual(none.domains, []);
    }),
  );

  test.effect("takes another domain in the place of one, also for the product that is set up with it", () =>
    Effect.gen(function* () {
      const [old, next] = [domain("ada.com"), domain("ada.org")];
      const hosted: NewItem = { ...plan, product: { ...plan.product, domain: old.name } };
      yield* keep(Change.cases.Added.make({ items: [hosted, plan], domains: [old, domain("bob.com")] }));
      const swapped = yield* keep(Change.cases.Replaced.make({ name: old.name, by: next }));
      assert.deepStrictEqual(swapped.domains, [next, domain("bob.com")]);
      assert.deepStrictEqual(
        Array.map(swapped.items, ({ product }) => product.domain),
        [next.name, null],
      );
      // One that is in the basket already is there once.
      const { domains } = yield* keep(Change.cases.Replaced.make({ name: next.name, by: domain("bob.com", 2) }));
      assert.deepStrictEqual(domains, [domain("bob.com", 2)]);
    }),
  );

  test.effect("never leaves with the browser what a registry was told of someone", () =>
    Effect.gen(function* () {
      const told: CartDomain = { ...domain("ada.us"), answers: { us_nexus: Redacted.make("C11") } };
      yield* keep(Change.cases.Added.make({ items: [], domains: [told] }));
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
      assert.deepStrictEqual(yield* keep(null), { ...empty, items: [{ id: "one", ...plan }] });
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
      assert.deepStrictEqual(productsIn(filled), [plan]);
      assert.deepStrictEqual(yield* keep(null, filled), filled);
    }),
  );
});
