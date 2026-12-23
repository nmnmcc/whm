/**
 * Hashes a password as Linux keeps it in `/etc/shadow`, for whoever sets one on
 * a machine without telling it. The way is SHA-512-crypt, which
 * https://www.akkadia.org/drepper/SHA-crypt.txt specifies: there are better
 * ones, but this is the one that every distribution reads.
 */
import { Array, Effect, Redacted, String } from "effect";
import { Digest, SecureRandom } from "effect/crypto";

const digits = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** The digit for the lowest six bits of a number. */
const digitOf = (value: number): string => String.slice(value & 63, (value & 63) + 1)(digits);

/** The bytes of a digest are written in threes from its three thirds, which take turns in who is first. */
const written = (digest: Uint8Array): string => {
  const byte = (index: number) => digest.at(index) ?? 0;
  const threes = Array.makeBy(21, (index) => {
    const value = Array.reduce([0, 1, 2], 0, (sum, place) => (sum << 8) | byte(index + 21 * ((index + place) % 3)));
    return Array.join(
      Array.map([0, 6, 12, 18], (shift) => digitOf(value >> shift)),
      "",
    );
  });
  return `${Array.join(threes, "")}${digitOf(byte(63))}${digitOf(byte(63) >> 6)}`;
};

const encoder = new TextEncoder();

/** Bytes over and over again, up to a length. */
const filling = (bytes: Uint8Array, length: number): Uint8Array =>
  Uint8Array.from({ length }, (_, index) => bytes.at(index % bytes.length) ?? 0);

/** Hashes a password with a salt of at most sixteen of the digits. */
export const hashWith = Effect.fnUntraced(function* (password: Redacted.Redacted, salt: string) {
  const digest = yield* Digest.Digest;
  const hashed = (parts: ReadonlyArray<Uint8Array>) =>
    digest.digest(Digest.sha512, Uint8Array.from(Array.flatMap(parts, (part) => Array.fromIterable(part))));
  const secret = encoder.encode(Redacted.value(password));
  const salted = encoder.encode(salt);
  const { length } = secret;

  const inner = yield* hashed([secret, salted, secret]);
  const bits = length === 0 ? [] : Array.reverse(String.split("")(length.toString(2)));
  const start = yield* hashed([
    secret,
    salted,
    filling(inner, length),
    ...Array.map(bits, (bit) => (bit === "1" ? inner : secret)),
  ]);
  const secrets = filling(yield* hashed([filling(secret, length * length)]), length);
  const salts = filling(yield* hashed([filling(salted, salted.length * (16 + (start.at(0) ?? 0)))]), salted.length);

  // The number of rounds is what is meant when a hash names none.
  const end = yield* Effect.reduce(
    Array.range(0, 4999),
    () => start,
    (before, round) => {
      const isOdd = round % 2 === 1;
      return hashed([
        isOdd ? secrets : before,
        ...(round % 3 === 0 ? [] : [salts]),
        ...(round % 7 === 0 ? [] : [secrets]),
        isOdd ? before : secrets,
      ]);
    },
  );
  return `$6$${salt}$${written(end)}`;
});

/** Hashes a password with a salt of its own. */
export const hash = Effect.fn("ShadowPasswords.hash")(function* (password: Redacted.Redacted) {
  const random = yield* SecureRandom.SecureRandom.use(({ randomBytes }) => randomBytes(16));
  return yield* hashWith(password, Array.join(Array.map(Array.fromIterable(random), digitOf), ""));
});
