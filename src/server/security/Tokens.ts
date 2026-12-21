/**
 * Random secrets that people or programs present later, such as the one of a
 * session. Only digests are stored, so that nobody can use what a copy of the
 * database holds.
 */
import { Array, Effect, Redacted, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

const encoder = new TextEncoder();

export const digestOf = (token: Redacted.Redacted): Effect.Effect<Uint8Array, never, Digest.Digest> =>
  Digest.Digest.use((digest) => digest.digest(Digest.sha256, encoder.encode(Redacted.value(token)))).pipe(Effect.orDie);

/** A token of 256 random bits and its digest. */
export const make = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;
  const token = Redacted.make(Base64Url.encode(yield* random.randomBytes(32)));
  return { token, digest: yield* digestOf(token) };
});

/** Characters chosen at random from an alphabet. */
export const text = (length: number, alphabet: string): Effect.Effect<string, never, SecureRandom.SecureRandom> =>
  SecureRandom.SecureRandom.use((random) =>
    Effect.forEach(Array.range(1, length), () =>
      Effect.map(random.intBetween(0, alphabet.length, { halfOpen: true }), (index) =>
        String.slice(index, index + 1)(alphabet),
      ),
    ),
  ).pipe(Effect.map(Array.join("")));

export const letters = "abcdefghijkmnopqrstuvwxyz";
const capitals = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const digits = "23456789";
/** For names that people read and type. Like all of these, it has no character that is easily mistaken for another. */
export const lettersAndDigits = letters + digits;
const symbols = "!@#%^*-_=+";

/**
 * A password for an account at a panel, of the length that the operator wants
 * and at least 12 characters. It has two characters of each kind that panels
 * ask for, signs only if the operator wants them, and none that is easily
 * mistaken for another.
 */
export const panelPassword = Effect.fnUntraced(function* (length: number, withSigns: boolean) {
  const random = yield* SecureRandom.SecureRandom;
  const kinds = [letters, capitals, digits, ...(withSigns ? [symbols] : [])];
  const parts = yield* Effect.all([
    text(length - 2 * kinds.length, letters + capitals + digits),
    ...Array.map(kinds, (kind) => text(2, kind)),
  ]);
  const characters = yield* random.shuffle(Array.flatMap(parts, Array.fromIterable));
  return Redacted.make(Array.join(characters, ""));
});
