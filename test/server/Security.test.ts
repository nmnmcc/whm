import { NodeCrypto, NodeServices } from "@effect/platform-node";
import { assert, describe, it, layer } from "@effect/vitest";
import { ConfigProvider, Context, Effect, Equal, Layer, Option, Redacted, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Leaks } from "#server/security/Leaks";
import { isUsable, Passwords } from "#server/security/Passwords";
import * as Tokens from "#server/security/Tokens";
import * as Totp from "#server/security/Totp";
import { Vault } from "#server/security/Vault";

import { simulate } from "../support/http.ts";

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

describe("Leaked passwords", () => {
  const leaks = Effect.fnUntraced(function* (body: string, status = 200) {
    const { http, received } = yield* simulate(() => ({ status, body }));
    const services = yield* Layer.build(Leaks.layer.pipe(Layer.provide([http, NodeCrypto.layer, NodeServices.layer])));
    return { ...Context.get(services, Leaks), received };
  });

  it.effect("are known without a network, however they are written", () =>
    Effect.gen(function* () {
      const { isKnown, received } = yield* leaks("");
      assert.isTrue(yield* isKnown(Redacted.make("qwertyuiop1234567890")));
      assert.isTrue(yield* isKnown(Redacted.make("QwertyUiop1234567890")));
      assert.isFalse(yield* isKnown(Redacted.make("correct horse battery staple")));
      assert.isEmpty(yield* received);
    }).pipe(Effect.scoped),
  );

  it.effect("are asked for by the beginning of a digest that many share", () =>
    Effect.gen(function* () {
      // The digest is 21BD1 2DC183F740EE76F27B78EB39C8AD972A757.
      const { isReported, received } = yield* leaks(
        "0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n2DC183F740EE76F27B78EB39C8AD972A757:86453\r\n",
      );
      assert.isTrue(yield* isReported(Redacted.make("P@ssw0rd")));
      const [request] = yield* received;
      assert.strictEqual(request?.url.href, "https://api.pwnedpasswords.com/range/21BD1");
      assert.strictEqual(request?.body, "");
      assert.isTrue(request?.isVerified);
    }).pipe(Effect.scoped),
  );

  it.effect("are not taken from a line that was made up, nor from a service that fails", () =>
    Effect.gen(function* () {
      const password = Redacted.make("P@ssw0rd");
      const madeUp = yield* leaks("2DC183F740EE76F27B78EB39C8AD972A757:0\r\n");
      assert.isFalse(yield* madeUp.isReported(password));
      const broken = yield* leaks("2DC183F740EE76F27B78EB39C8AD972A757:86453", 503);
      assert.isFalse(yield* broken.isReported(password));
    }).pipe(Effect.scoped),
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

  // The first is of the tests of crypt_blowfish, the second of the manual of PHP, the third of the reference of Argon2.
  test.effect.each([
    ["U*U", "$2a$05$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW"],
    ["rasmuslerdorf", "$2y$10$.vGA1O9wmRjrwAVXD98HNOgsNpDczlqm3Jq7KnEd1rVAGv3Fykk1a"],
    ["password", "$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc"],
  ] as const)("know a password that another system hashed, %j", ([password, hash]) =>
    Effect.gen(function* () {
      const passwords = yield* Passwords;
      assert.isTrue(yield* isUsable(hash));
      assert.isTrue(yield* passwords.verify(Redacted.make(password), Option.some(hash)));
      assert.isFalse(yield* passwords.verify(Redacted.make("wrong"), Option.some(hash)));
      assert.isTrue(yield* passwords.isOutdated(hash));
    }),
  );

  test.effect.each([
    // An old way without a cost, one that would keep a server busy for hours, one cut off, and one for a machine.
    "5f4dcc3b5aa765d61d8327deb882cf99:abcde",
    "$2y$31$.vGA1O9wmRjrwAVXD98HNOgsNpDczlqm3Jq7KnEd1rVAGv3Fykk1a",
    "$2y$10$.vGA1O9wmRjrwAVXD98HNOgsNpDczlqm3Jq7KnEd1rVAG",
    "$6$saltstring$svn8UoSVapNtMuq1ukKS4tPQd8iKwSMHWjl/O817G3uBnIFNjnQJuesI68u4OTLiBFdcbYEdFCoEOfaS35inz1",
    "$argon2id$v=19$m=67108864,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc",
    "$argon2id$v=19$m=65536,t=2,p=1$c29t$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc",
    "",
  ])("do not take over %j", (hash) => Effect.map(isUsable(hash), (usable) => assert.isFalse(usable)));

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
