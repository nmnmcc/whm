/**
 * Seals secrets that must be read again, such as the password of a server, and
 * makes marks by which wsctl knows its own words again. What is sealed or marked
 * for one purpose is worth nothing for another.
 *
 * `WSCTL_SECRET_KEY` holds keys of 32 bytes in Base64, separated by commas. The
 * first one seals and all of them open, so that keys can be replaced.
 */
import { Array, Context, Effect, Equivalence, Layer, type Option, Redacted, Schema } from "effect";
import { Aead, Digest, Mac, SecureRandom } from "effect/crypto";

import * as Variables from "../Variables.ts";
import { isSame } from "./Sameness.ts";

/** What a secret is for. It is part of what is sealed. */
export type Purpose =
  | "answer"
  | "application"
  | "authCode"
  | "backup"
  | "calendar"
  | "call"
  | "captcha"
  | "consent"
  | "elsewhere"
  | "field"
  | "hook"
  | "forwarding"
  | "installation"
  | "keeping"
  | "known"
  | "follower"
  | "stockWait"
  | "job"
  | "mail"
  | "order"
  | "passkey"
  | "payment"
  | "phonePin"
  | "plugin"
  | "provider"
  | "puzzle"
  | "recoveryCodes"
  | "server"
  | "service"
  | "store"
  | "signing"
  | "totp"
  | "ticket"
  | "unsubscribe";

const nameLength = 4;
const nonceLength = 12;
/** Nobody guesses a mark of so many bytes, and it is short enough for the headers of a mail. */
const markLength = 16;

const sameBytes = Array.makeEquivalence(Equivalence.strictEqual<number>());
const isName = (name: Uint8Array, sealed: Uint8Array): boolean =>
  sameBytes(Array.fromIterable(name), Array.fromIterable(sealed.subarray(0, nameLength)));

class KeyMissing extends Schema.TaggedError<KeyMissing, { readonly brand: unique symbol }>()("KeyMissing", {}) {
  override readonly message = "A secret was sealed with a key that WSCTL_SECRET_KEY does not have any more.";
}

export class Vault extends Context.Service<
  Vault,
  {
    readonly seal: (purpose: Purpose, secret: Redacted.Redacted) => Effect.Effect<Uint8Array>;
    readonly open: (purpose: Purpose, sealed: Uint8Array) => Effect.Effect<Redacted.Redacted>;
    /** Opens what comes from outside, where anyone can make something up. */
    readonly tryOpen: (purpose: Purpose, sealed: Uint8Array) => Effect.Effect<Option.Option<Redacted.Redacted>>;
    /** Shows that a text is wsctl's own, as nobody else can make its mark. The same text gets the same one again. */
    readonly mark: (purpose: Purpose, text: string) => Effect.Effect<Uint8Array>;
    readonly isMark: (purpose: Purpose, text: string, mark: Uint8Array) => Effect.Effect<boolean>;
  }
>()("wsctl/server/security/Vault") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const aead = yield* Aead.Aead;
      const digest = yield* Digest.Digest;
      const mac = yield* Mac.Mac;
      const random = yield* SecureRandom.SecureRandom;
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();

      // A key is known by the beginning of its digest.
      const keys = yield* Effect.forEach(yield* Variables.secretKeys.config, (bytes) =>
        Effect.all({
          key: Aead.key(Aead.aes256Gcm, bytes),
          name: Effect.map(digest.digest(Digest.sha256, bytes), (hash) => hash.slice(0, nameLength)),
          // No key serves two algorithms, so the one for marks is made from the other.
          marking: Mac.key(Mac.hmacSha256, bytes).pipe(
            Effect.flatMap((key) => mac.sign(key, encoder.encode("marks"))),
            Effect.flatMap((derived) => Mac.key(Mac.hmacSha256, derived)),
          ),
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

      const markWith = (key: Mac.Key, purpose: Purpose, text: string) =>
        Effect.map(mac.sign(key, encoder.encode(`${purpose}\n${text}`)), (tag) => tag.slice(0, markLength));

      return Vault.of({
        seal: Effect.fn("Vault.seal")(function* (purpose, secret) {
          const nonce = yield* random.randomBytes(nonceLength);
          const plain = encoder.encode(Redacted.value(secret));
          const sealed = yield* aead.encrypt(current.key, plain, { nonce, aad: encoder.encode(purpose) });
          return Uint8Array.from([...current.name, ...nonce, ...sealed]);
        }, Effect.orDie),
        open: (purpose, sealed) => Effect.orDie(open(purpose, sealed)),
        tryOpen: (purpose, sealed) => Effect.option(open(purpose, sealed)),
        mark: (purpose, text) => Effect.orDie(markWith(current.marking, purpose, text)),
        isMark: (purpose, text, mark) =>
          Effect.orDie(
            Effect.map(
              Effect.forEach(keys, ({ marking }) => markWith(marking, purpose, text)),
              Array.some((own) => isSame(own, mark)),
            ),
          ),
      });
    }),
  );
}
