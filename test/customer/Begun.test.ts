/** What of an order goes on after somebody has signed in, and what does not. */
import { assert, it, layer } from "@effect/vitest";
import { Effect, Layer, Redacted } from "effect";
import { KeyValueStore } from "effect/persistence";

import { blankAddress } from "#components/Address";
import { begunOf, goingOn, PassOn, TakeOver } from "#customer/pages/store/Begun";
import type { OrderWritten } from "#customer/pages/store/Ordering";
import { FieldKey } from "#domain/CustomFields";
import { registrantAt } from "#domain/Registrant";

const blank: OrderWritten = {
  way: "banktransfer",
  notes: "",
  purchaseOrder: "",
  isAgreed: false,
  products: {
    hosting: {
      questions: [
        {
          _tag: "Text",
          key: FieldKey.make("passport"),
          required: "always",
          shape: { _tag: "Line", most: 80, pattern: null },
          value: "",
        },
      ],
    },
  },
  passwords: {},
  domains: {},
};

/** Filled in as far as somebody comes before they think of the account that they have. */
const written: OrderWritten = {
  ...blank,
  notes: "Please call before you set it up.",
  isAgreed: true,
  products: { hosting: { questions: [] } },
  passwords: {
    hosting: {
      questions: [
        {
          _tag: "Secret",
          key: FieldKey.make("panel_password"),
          required: "always",
          shape: { _tag: "Password", pattern: null },
          value: Redacted.make("nobody keeps this"),
          isStored: false,
        },
      ],
    },
  },
};

/** For whom the domains are. */
const registrant = registrantAt({ name: "Otto", email: "" }, blankAddress(null));

it("leaves what a customer has as it is where nothing else was chosen", () => {
  const theirs: OrderWritten = { ...blank, way: null };
  assert.deepStrictEqual(goingOn(theirs, begunOf(blank, blank, null)), theirs);
  assert.strictEqual(goingOn(theirs, begunOf({ ...blank, way: "stripe" }, blank, null)).way, "stripe");
});

layer(Layer.merge(PassOn.layer, TakeOver.layer).pipe(Layer.provideMerge(KeyValueStore.layerMemory)), {
  buildPerTest: true,
})("An order that was begun", (test) => {
  test.effect("goes on once, without anything that may be a secret", () =>
    Effect.gen(function* () {
      yield* PassOn.make({ begun: begunOf(written, blank, registrant) }).effect;
      const begun = yield* TakeOver.make({}).effect;
      assert.deepStrictEqual(goingOn(blank, begun), {
        ...blank,
        notes: written.notes,
        isAgreed: true,
      });
      assert.deepStrictEqual(begun?.registrant, registrant);
      assert.strictEqual(yield* TakeOver.make({}).effect, null);
    }),
  );

  test.effect("is nothing if the browser has something else there", () =>
    Effect.gen(function* () {
      const store = yield* KeyValueStore.KeyValueStore;
      yield* store.set("wsctl-order-begun", "nothing that anyone can read");
      assert.strictEqual(yield* TakeOver.make({}).effect, null);
      assert.isFalse(yield* store.has("wsctl-order-begun"));
    }),
  );
});
