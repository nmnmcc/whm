import { NodeCrypto } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import { ConfigProvider, Effect, Equal, Layer, Option, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Passwords } from "#server/security/Passwords";
import * as Tokens from "#server/security/Tokens";
import * as Totp from "#server/security/Totp";
import { Vault } from "#server/security/Vault";

const oldKey = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
const newKey = "ZmVkY2JhOTg3NjU0MzIxMGZlZGNiYTk4NzY1NDMyMTA=";

const WellFormed = Schema.String.check(Schema.makeFilter((text) => text.isWellFormed()));

const vault = (keys: string) =>
  Vault.layer.pipe(
    Layer.provide([
      NodeCrypto.layer,
      ConfigProvider.layer(ConfigProvider.fromEnv({ env: { WSCTL_SECRET_KEY: keys } })),
    ]),
  );

const build = (keys: string) => Effect.map(Layer.build(vault(keys)), (context) => Vault.pipe(Effect.provide(context)));

describe("Vault", () => {
  it.effect.prop("opens what it sealed", [WellFormed], ([secret]) =>
    Effect.gen(function* () {
      const { open, seal } = yield* yield* build(oldKey);
      const opened = yield* open("totp", yield* seal("totp", Redacted.make(secret)));
      assert.strictEqual(Redacted.value(opened), secret);
    }).pipe(Effect.scoped),
  );

  it.effect("does not open what was sealed for another purpose", () =>
    Effect.gen(function* () {
      const { open, seal } = yield* yield* build(oldKey);
      const exit = yield* Effect.exit(open("server", yield* seal("totp", Redacted.make("secret"))));
      assert.strictEqual(exit._tag, "Failure");
    }),
  );

  it.effect("opens with a key that was replaced", () =>
    Effect.gen(function* () {
      const before = yield* yield* build(oldKey);
      const after = yield* yield* build(`${newKey},${oldKey}`);
      const sealed = yield* before.seal("totp", Redacted.make("secret"));
      assert.strictEqual(Redacted.value(yield* after.open("totp", sealed)), "secret");
      assert.isFalse(Equal.equals(sealed, yield* after.seal("totp", Redacted.make("secret"))));
    }),
  );

  it.effect("knows its own marks again, for what they were made and as long as it has the key", () =>
    Effect.gen(function* () {
      const before = yield* yield* build(oldKey);
      const after = yield* yield* build(`${newKey},${oldKey}`);
      const others = yield* yield* build(newKey);
      const mark = yield* before.mark("answer", "a text");
      assert.deepStrictEqual(mark, yield* before.mark("answer", "a text"));
      assert.isTrue(yield* after.isMark("answer", "a text", mark));
      assert.isFalse(yield* after.isMark("answer", "another text", mark));
      assert.isFalse(yield* after.isMark("unsubscribe", "a text", mark));
      assert.isFalse(yield* after.isMark("answer", "a text", mark.slice(1)));
      assert.isFalse(yield* after.isMark("answer", "a text", new Uint8Array()));
      assert.isFalse(yield* others.isMark("answer", "a text", mark));
    }),
  );
});

layer(Passwords.layer.pipe(Layer.provideMerge(NodeCrypto.layer)))("Credentials", (test) => {
  test.effect("know the password that was hashed, and no other", () =>
    Effect.gen(function* () {
      const passwords = yield* Passwords;
      const hash = yield* passwords.hash(Redacted.make("correct horse battery"));
      assert.isTrue(yield* passwords.verify(Redacted.make("correct horse battery"), Option.some(hash)));
      assert.isFalse(yield* passwords.verify(Redacted.make("wrong"), Option.some(hash)));
      assert.isFalse(yield* passwords.verify(Redacted.make("nobody has this password"), Option.none()));
      assert.isFalse(yield* passwords.isOutdated(hash));
      assert.match(hash, /^\$argon2id\$/);
    }),
  );

  // The values of RFC 6238, appendix B, cut to six digits.
  test.effect("agree with the standard on one-time codes", () =>
    Effect.gen(function* () {
      const secret = Redacted.make("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
      yield* TestClock.setTime(1_111_111_109_000);
      assert.strictEqual(yield* Totp.code(secret), "081804");
      yield* TestClock.setTime(1_234_567_890_000);
      assert.strictEqual(yield* Totp.code(secret), "005924");
      assert.isTrue(yield* Totp.isValid(secret, Redacted.make("005924")));
      yield* TestClock.adjust("30 seconds");
      assert.isTrue(yield* Totp.isValid(secret, Redacted.make("005924")));
      yield* TestClock.adjust("30 seconds");
      assert.isFalse(yield* Totp.isValid(secret, Redacted.make("005924")));
    }),
  );

  test.effect("make secrets that an authenticator takes", () =>
    Effect.gen(function* () {
      const secret = yield* Totp.makeSecret;
      assert.match(Redacted.value(secret), /^[A-Z2-7]{32}$/);
      assert.isTrue(yield* Totp.isValid(secret, Redacted.make(yield* Totp.code(secret))));
    }),
  );

  test.effect("store no token, only its digest", () =>
    Effect.gen(function* () {
      const { digest, token } = yield* Tokens.make;
      assert.strictEqual(Redacted.value(token).length, 43);
      assert.deepStrictEqual(yield* Tokens.digestOf(token), digest);
    }),
  );
});
