import { assert, layer } from "@effect/vitest";
import { Effect, Redacted } from "effect";

import { HostName } from "#domain/Text";
import { known } from "#server/Operation";
import { Vault } from "#server/security/Vault";

import * as World from "../support/world.ts";

/** The name and the password that a new account at a panel gets. */
const madeFor = Effect.fnUntraced(function* (domain: string) {
  const { id } = yield* World.addCustomer();
  const product = yield* World.addProduct({ prices: { monthly: 1000 } });
  const service = yield* World.running(id, product, {
    products: [{ ...World.cartProduct(product), domain: HostName.make(domain) }],
  });
  const sealed = yield* known(Effect.succeed(service.password ?? undefined));
  const password = yield* (yield* Vault).open("service", sealed);
  return { username: service.username, password: Redacted.value(password) };
});

layer(World.layer, { buildPerTest: true })("Accounts at panels", (test) => {
  test.effect("are named after their domain, or at random if the operator wants", () =>
    Effect.gen(function* () {
      assert.match((yield* madeFor("shop.example")).username, /^shop[a-z2-9]{4}$/);
      assert.match((yield* madeFor("testing.example")).username, /^utes[a-z2-9]{4}$/);
      yield* World.setRules({ accountNames: "random" });
      const { username } = yield* madeFor("shop.example");
      assert.match(username, /^[a-z][a-z2-9]{7}$/);
      assert.notInclude(username, "shop");
    }),
  );

  test.effect("get passwords as long as the operator wants, with signs or without", () =>
    Effect.gen(function* () {
      assert.match((yield* madeFor("first.example")).password, /^(?=.*[!@#%^*\-_=+])[A-Za-z2-9!@#%^*\-_=+]{20}$/);
      yield* World.setRules({ panelPasswordLength: 32, panelPasswordSigns: false });
      const { password } = yield* madeFor("second.example");
      assert.match(password, /^(?=.*[a-z])(?=.*[A-Z])(?=.*[2-9])[A-Za-z2-9]{32}$/);
    }),
  );
});
