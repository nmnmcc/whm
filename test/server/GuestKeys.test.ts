import { NodeCrypto } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Redacted } from "effect";

import { TicketId } from "#domain/Ids";
import * as GuestKeys from "#server/GuestKeys";
import { Vault } from "#server/security/Vault";

const oldKey = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
const newKey = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

const config = (keys: string) => ConfigProvider.layer(ConfigProvider.fromEnv({ env: { WSCTL_SECRET_KEY: keys } }));

const vault = (keys: string) =>
  Layer.build(Vault.layer.pipe(Layer.provide(NodeCrypto.layer), Layer.provide(config(keys))));

const id = TicketId.make("01948a3e-0000-7000-8000-000000000000");

layer(Layer.empty, { excludeTestServices: true })("The keys of guest tickets", (test) => {
  test.effect("still opens a link after the key rotates, while the old key is kept", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const before = yield* vault(oldKey);
        const key = yield* GuestKeys.forTicket(id).pipe(Effect.provideContext(before));
        const after = yield* vault(`${newKey},${oldKey}`);
        assert.isTrue(yield* GuestKeys.matches(id, key).pipe(Effect.provideContext(after)));
        assert.isFalse(yield* GuestKeys.matches(id, Redacted.make("not a key")).pipe(Effect.provideContext(after)));
      }),
    ),
  );
});
