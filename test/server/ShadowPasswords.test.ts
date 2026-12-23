import { assert, layer } from "@effect/vitest";
import { Effect, Layer, Redacted, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";

import { hash, hashWith } from "#server/security/ShadowPasswords";

const chance = Layer.merge(Digest.layerWebCrypto, SecureRandom.layerWebCrypto);

layer(chance)("The hash of a password for a machine", (test) => {
  // The first is an example of the specification, the others come from crypt(3) of libxcrypt.
  test.effect.each([
    [
      "Hello world!",
      "saltstring",
      "svn8UoSVapNtMuq1ukKS4tPQd8iKwSMHWjl/O817G3uBnIFNjnQJuesI68u4OTLiBFdcbYEdFCoEOfaS35inz1",
    ],
    ["", "ab", "xnh5Qsr2NdbFw1PgdZie7nLON3gv.S.23iQDBqAzkdoXPtDnVSpludXkM5UWybQO3OI7hBj9wHg9Ow6sUWD60/"],
    [
      "s3cret&=X0",
      "0123456789abcdef",
      "pW2LvH.0c3h0U4GAWfh7qHdF3Kry93grJDsdS8ctGHMOkA9PklbdVuQw2V9.Qisz.dvAZVr3x6Mah5ko4Vvk11",
    ],
    [
      "Grüße und ein langes Kennwort, das mehr als vierundsechzig Bytes hat, 日本語",
      "./AZaz09",
      "wWz3xWsWU4o0TQY4qCz0.LoRxnXqPh6FObexdVyClzb43uSYgxnUv3ObxdW2j9J7jxZs12QHQrKCg.MlLP2gQ/",
    ],
  ] as const)("is what crypt(3) makes of %j", ([password, salt, expected]) =>
    Effect.gen(function* () {
      assert.strictEqual(yield* hashWith(Redacted.make(password), salt), `$6$${salt}$${expected}`);
    }),
  );

  test.effect("has a salt of its own each time", () =>
    Effect.gen(function* () {
      const password = Redacted.make("s3cret&=X0");
      const [one, other] = [yield* hash(password), yield* hash(password)];
      assert.match(one, /^\$6\$[./0-9A-Za-z]{16}\$[./0-9A-Za-z]{86}$/);
      assert.notStrictEqual(one, other);
      const [, , salt = ""] = String.split("$")(one);
      assert.strictEqual(yield* hashWith(password, salt), one);
    }),
  );
});
