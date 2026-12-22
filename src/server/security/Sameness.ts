/**
 * Whether a secret that somebody shows is the one that wsctl knows. That takes
 * as long for a guess that is nearly right as for any other, so that nobody
 * learns from the time how much of it was right.
 */
import { Array, Effect, Redacted } from "effect";
import { Mac } from "effect/crypto";
import { Hex } from "effect/encoding";

const encoder = new TextEncoder();

/** A secret, or what is made of one, such as its digest. */
type Secret = Redacted.Redacted | Uint8Array;

const bytesOf = (secret: Secret): Uint8Array =>
  Redacted.isRedacted(secret) ? encoder.encode(Redacted.value(secret)) : secret;

export const isSame = (one: Secret, other: Secret): boolean => Mac.timingSafeEqual(bytesOf(one), bytesOf(other));

/** Whether one of these signatures was made of a message by somebody who knows the secret, as those of web hooks are. */
export const isSigned = Effect.fn("Sameness.isSigned")(function* (
  secret: Redacted.Redacted,
  message: string,
  signatures: ReadonlyArray<string>,
) {
  const mac = yield* Mac.Mac;
  const key = yield* Mac.key(Mac.hmacSha256, bytesOf(secret));
  const right = yield* mac.sign(key, encoder.encode(message));
  return Array.some(Array.getSuccesses(Array.map(signatures, Hex.decode)), (each) => isSame(each, right));
}, Effect.orDie);
