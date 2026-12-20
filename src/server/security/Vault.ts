/**
 * Seals secrets that must be read again, such as the password of a server.
 * What is sealed for one purpose does not open for another.
 *
 * `WHM_SECRET_KEY` holds keys of 32 bytes in Base64, separated by commas. The
 * first one seals and all of them open, so that keys can be replaced.
 */
import { Array, Config, Context, Effect, Equivalence, Layer, type Option, Redacted, Schema } from "effect";
import { Aead, Digest, SecureRandom } from "effect/crypto";

/** What a secret is for. It is part of what is sealed. */
export type Purpose =
  | "authCode"
  | "captcha"
  | "consent"
  | "elsewhere"
  | "passkey"
  | "phonePin"
  | "plugin"
  | "provider"
  | "puzzle"
  | "server"
  | "service"
  | "signing"
  | "totp"
  | "unsubscribe";

const Key = Schema.Uint8ArrayFromBase64.check(
  Schema.makeFilter(({ length }) => length === 32, { expected: "32 bytes in Base64" }),
);

const nameLength = 4;
const nonceLength = 12;

const sameBytes = Array.makeEquivalence(Equivalence.strictEqual<number>());
const isName = (name: Uint8Array, sealed: Uint8Array): boolean =>
  sameBytes(Array.fromIterable(name), Array.fromIterable(sealed.subarray(0, nameLength)));

class KeyMissing extends Schema.TaggedError<KeyMissing, { readonly brand: unique symbol }>()("KeyMissing", {}) {
  override readonly message = "A secret was sealed with a key that WHM_SECRET_KEY does not have any more.";
}

export class Vault extends Context.Service<
  Vault,
  {
    readonly seal: (purpose: Purpose, secret: Redacted.Redacted) => Effect.Effect<Uint8Array>;
    readonly open: (purpose: Purpose, sealed: Uint8Array) => Effect.Effect<Redacted.Redacted>;
    /** Opens what comes from outside, where anyone can make something up. */
    readonly tryOpen: (purpose: Purpose, sealed: Uint8Array) => Effect.Effect<Option.Option<Redacted.Redacted>>;
  }
>()("whm/server/security/Vault") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const aead = yield* Aead.Aead;
      const digest = yield* Digest.Digest;
      const random = yield* SecureRandom.SecureRandom;
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      // A key is known by the beginning of its digest.
      const keys = yield* Effect.forEach(yield* Config.Array(Key, "WHM_SECRET_KEY"), (bytes) =>
        Effect.all({
          key: Aead.key(Aead.aes256Gcm, bytes),
          name: Effect.map(digest.digest(Digest.sha256, bytes), (hash) => hash.slice(0, nameLength)),
        }),
      );
      const current = yield* Effect.fromOption(Array.head(keys));

      const open = Effect.fn("Vault.open")(function* (purpose: Purpose, sealed: Uint8Array) {
        const { key } = yield* Effect.mapError(
          Effect.fromOption(Array.findFirst(keys, ({ name }) => isName(name, sealed))),
          () => new KeyMissing(),
        );
        const nonce = sealed.slice(nameLength, nameLength + nonceLength);
        const secret = sealed.slice(nameLength + nonceLength);
        const plain = yield* aead.decrypt(key, secret, { nonce, aad: encoder.encode(purpose) });
        return Redacted.make(decoder.decode(plain));
      });

      return Vault.of({
        seal: Effect.fn("Vault.seal")(function* (purpose, secret) {
          const nonce = yield* random.randomBytes(nonceLength);
          const plain = encoder.encode(Redacted.value(secret));
          const sealed = yield* aead.encrypt(current.key, plain, { nonce, aad: encoder.encode(purpose) });
          return Uint8Array.from([...current.name, ...nonce, ...sealed]);
        }, Effect.orDie),
        open: (purpose, sealed) => Effect.orDie(open(purpose, sealed)),
        tryOpen: (purpose, sealed) => Effect.option(open(purpose, sealed)),
      });
    }),
  );
}
