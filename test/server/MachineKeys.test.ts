import { assert, layer } from "@effect/vitest";
import { Effect, HashMap, Ref, type Schema, Struct } from "effect";

import type { CartProduct } from "#domain/Cart";
import type { CustomerId, ProductId } from "#domain/Ids";
import { Database } from "#server/database/Database";
import { inquiry, known, ofAccount } from "#server/Operation";
import * as Services from "#server/Services";
import * as Store from "#server/Store";

import { answerOf } from "../support/desk.ts";
import { edKey } from "../support/keys.ts";
import * as World from "../support/world.ts";

const accountOf = (username: string) =>
  World.Outside.use(({ accounts }) => Effect.map(Ref.get(accounts), (all) => HashMap.getUnsafe(all, username)));

/** Orders a product with what is said of it, pays it, and has it set up. */
const ordered = (id: CustomerId, productId: ProductId, said: Partial<CartProduct>) =>
  World.running(id, productId, { products: [{ ...World.cartProduct(productId), ...said }] });

/** A product of machines at the panel where one runs already, made with these settings. */
const machine = (settings: Schema.JsonObject = {}) => {
  const { name: module, settings: usual } = World.container;
  const moduleSettings = Struct.assign(usual, settings);
  return World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server", module, moduleSettings } });
};

layer(World.layer, { buildPerTest: true })("The key of a machine", (test) => {
  test.effect("is named with the order, goes to its panel beside a password, and stands with the service", () =>
    Effect.gen(function* () {
      yield* World.runningMachine;
      const { id } = yield* World.addCustomer();
      const service = yield* ordered(id, yield* machine(), { sshKey: edKey });
      const account = yield* accountOf(service.username);
      assert.strictEqual(account.sshKey, edKey);
      assert.isAbove(account.password.length, 10);
      const view = yield* inquiry(ofAccount(id)(Services.view(service.id)));
      assert.strictEqual(view.sshKey?.key, edKey);
      const other = yield* ordered(id, yield* machine(), {});
      assert.isNull((yield* accountOf(other.username)).sshKey);
    }),
  );

  test.effect("is asked for only where a machine can be made with one, and refused elsewhere", () =>
    Effect.gen(function* () {
      const { id } = yield* World.addCustomer();
      const asks = Effect.fnUntraced(function* (productId: ProductId) {
        const { read } = yield* Database;
        const { slug } = yield* known(read.query.products.findFirst({ where: { id: productId } }));
        return yield* inquiry(Store.product(yield* Effect.fromNullishOr(slug), { customerId: null, language: "en" }));
      });
      const template = yield* machine({ guest: "qemu", clone: 9000 });
      const byHand = yield* World.addProduct({ prices: { monthly: 1000 }, values: { kind: "server", module: null } });
      const hosting = yield* World.addProduct({ prices: { monthly: 1000 } });
      const asked = yield* Effect.forEach([yield* machine(), byHand, template, hosting], (productId) =>
        Effect.map(asks(productId), Struct.get("takesKey")),
      );
      assert.deepStrictEqual(asked, [true, true, false, false]);
      assert.strictEqual(yield* answerOf(ordered(id, template, { sshKey: edKey })), "field_unknown");
      assert.strictEqual(yield* answerOf(ordered(id, hosting, { sshKey: edKey })), "field_unknown");
    }),
  );
});
