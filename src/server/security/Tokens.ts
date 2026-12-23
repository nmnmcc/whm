/**
 * Random secrets that people or programs present later, such as the one of a
 * session. Only digests are stored, so that nobody can use what a copy of the
 * database holds.
 */
import { Array, Effect, pipe, Redacted, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";

import { keyShape } from "#domain/Staff";

const encoder = new TextEncoder();

export const digestOf = (token: Redacted.Redacted): Effect.Effect<Uint8Array, never, Digest.Digest> =>
  Digest.Digest.use((digest) => digest.digest(Digest.sha256, encoder.encode(Redacted.value(token)))).pipe(Effect.orDie);

/** A token of 256 random bits and its digest. */
export const make = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;
  const token = Redacted.make(Base64Url.encode(yield* random.randomBytes(32)));
  return { token, digest: yield* digestOf(token) };
});

/** One bit after the other, as this is for a few characters. */
const crc32 = (text: string): number =>
  ~Array.reduce(encoder.encode(text), ~0, (sum, byte) =>
    Array.reduce(Array.range(1, 8), sum ^ byte, (rest) => (rest >>> 1) ^ (rest & 1 ? 0xedb88320 : 0)),
  ) >>> 0;

const base62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** The checksum at the end of a key. Six digits have room for any. */
const checksumOf = (random: string): string => {
  const sum = crc32(random);
  return pipe(
    [5, 4, 3, 2, 1, 0],
    Array.map((place) => Math.floor(sum / 62 ** place) % 62),
    Array.map((digit) => String.slice(digit, digit + 1)(base62)),
    Array.join(""),
  );
};

/** What every key begins with. */
const mark = "wsctl_";

/** A key of the API and its digest. It looks as `keyShape` describes it. */
export const makeKey = Effect.gen(function* () {
  const random = Redacted.value((yield* make).token);
  const token = Redacted.make(`${mark}${random}${checksumOf(random)}`);
  return { token, digest: yield* digestOf(token) };
});

/** Whether something is a key, and all of it. That it is one that somebody made only the database knows. */
export const isWholeKey = (token: Redacted.Redacted): boolean => {
  const key = Redacted.value(token);
  return keyShape.test(key) && String.takeRight(6)(key) === checksumOf(String.slice(mark.length, -6)(key));
};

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
