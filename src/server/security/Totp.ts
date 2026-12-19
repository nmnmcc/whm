/** Codes of an authenticator (RFC 6238), valid for half a minute before and after their own. */
import { Array, Clock, Effect, pipe, Redacted, String } from "effect";
import { Mac, SecureRandom } from "effect/crypto";

const alphabet = Array.fromIterable("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567");
const step = 30_000;

/** Regroups the bits of numbers of `from` bits into numbers of `to` bits. */
const regroup = (numbers: Iterable<number>, from: number, to: number): ReadonlyArray<number> =>
  pipe(
    Array.fromIterable(numbers),
    Array.flatMap((number) => Array.fromIterable(String.padStart(from, "0")(number.toString(2)))),
    Array.chunksOf(to),
    Array.filter((chunk) => chunk.length === to),
    Array.map((chunk) => Number.parseInt(Array.join(chunk, ""), 2)),
  );

const toBase32 = (bytes: Uint8Array): string =>
  Array.join(Array.getSomes(Array.map(regroup(bytes, 8, 5), (index) => Array.get(alphabet, index))), "");

const fromBase32 = (text: string): Uint8Array =>
  Uint8Array.from(
    regroup(
      Array.map(Array.fromIterable(text), (character) => alphabet.indexOf(character)),
      5,
      8,
    ),
  );

/** A new secret of 160 bits in Base32, as authenticators take it. */
export const makeSecret: Effect.Effect<Redacted.Redacted, never, SecureRandom.SecureRandom> = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;
  return Redacted.make(toBase32(yield* random.randomBytes(20)));
});

/** What the QR code for an authenticator says. */
export const uri = (secret: Redacted.Redacted, issuer: string, account: string): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${Redacted.value(secret)}&issuer=${encodeURIComponent(issuer)}`;

const codeAt = (secret: Redacted.Redacted, counter: number) =>
  Effect.gen(function* () {
    const mac = yield* Mac.Mac;
    const message = new DataView(new ArrayBuffer(8));
    message.setBigUint64(0, BigInt(counter));
    const key = yield* Mac.key(Mac.hmacSha1, fromBase32(Redacted.value(secret)));
    const hash = yield* mac.sign(key, new Uint8Array(message.buffer));
    const view = new DataView(hash.buffer, hash.byteOffset, hash.byteLength);
    const offset = view.getUint8(hash.byteLength - 1) & 0xf;
    return String.padStart(6, "0")(`${(view.getUint32(offset) & 0x7fffffff) % 1_000_000}`);
  }).pipe(Effect.orDie);

/** The code of a secret at the current time. */
export const code = (secret: Redacted.Redacted) =>
  Effect.flatMap(Clock.currentTimeMillis, (now) => codeAt(secret, Math.floor(now / step)));

/** Whether `given` is a code of the secret now. */
export const isValid = (secret: Redacted.Redacted, given: Redacted.Redacted): Effect.Effect<boolean, never, Mac.Mac> =>
  Effect.gen(function* () {
    const counter = Math.floor((yield* Clock.currentTimeMillis) / step);
    const codes = yield* Effect.forEach([counter - 1, counter, counter + 1], (each) => codeAt(secret, each));
    const encoder = new TextEncoder();
    const wanted = encoder.encode(Redacted.value(given));
    return Array.some(codes, (each) => Mac.timingSafeEqual(encoder.encode(each), wanted));
  });
