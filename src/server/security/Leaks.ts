/**
 * Passwords that leaked elsewhere, which are the first that anyone tries.
 *
 * wsctl comes with the most common ones as a filter of Bloom, so that it needs
 * no network: `leaked.bin` has a few bits for each of them, and one in a
 * hundred thousand other passwords is taken for leaked by mistake. The
 * operator can have it ask the service Have I Been Pwned as well, which knows
 * many more.
 */
import { Array, Context, Effect, FileSystem, Layer, Path, pipe, Redacted, String } from "effect";
import { Digest } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import { leakedPasswords } from "#domain/Outgoing";

import { exchange, Http, isSuccess } from "../modules/Http.ts";

const probes = 17;
const bitsForEach = 24;

const encoder = new TextEncoder();

/** The bits that stand for a password in a filter of so many. Whether letters are capitals makes no difference. */
const bitsOf = Effect.fnUntraced(function* (password: string, count: number) {
  const digest = yield* Digest.Digest.use(({ digest: of }) =>
    of(Digest.sha256, encoder.encode(String.toLowerCase(password))),
  );
  const view = new DataView(digest.buffer, digest.byteOffset);
  const first = view.getUint32(0);
  const step = view.getUint32(4);
  return Array.makeBy(probes, (index) => (first + index * step) % count);
}, Effect.orDie);

/** Makes the filter of a list. */
export const filterOf = Effect.fn("Leaks.filterOf")(function* (passwords: ReadonlyArray<string>) {
  const filter = new Uint8Array(Math.ceil((passwords.length * bitsForEach) / 8));
  yield* Effect.forEach(
    passwords,
    (password) =>
      Effect.map(
        bitsOf(password, filter.length * 8),
        Array.forEach((bit) => {
          filter[bit >> 3] = (filter[bit >> 3] ?? 0) | (1 << (bit & 7));
        }),
      ),
    { discard: true },
  );
  return filter;
});

const isIn = (filter: Uint8Array, password: string) =>
  Effect.map(
    bitsOf(password, filter.length * 8),
    Array.every((bit) => ((filter[bit >> 3] ?? 0) & (1 << (bit & 7))) !== 0),
  );

/**
 * Asks the service for all digests that begin as this one does, of which there
 * are hundreds. It learns the first 20 bits and nothing else, and answers with
 * made-up ones among them, so that not even the length of the answer tells.
 */
const ask = Effect.fn("Leaks.ask")(function* (password: string) {
  const { verifying } = yield* Http;
  const digest = yield* Digest.Digest.use((service) => service.digest(Digest.sha1, encoder.encode(password)));
  const hex = String.toUpperCase(Hex.encode(digest));
  const answer = yield* exchange(
    verifying,
    HttpClientRequest.get(`${leakedPasswords}/range/${String.takeLeft(5)(hex)}`).pipe(
      HttpClientRequest.setHeader("Add-Padding", "true"),
    ),
  );
  const rest = String.slice(5)(hex);
  return (
    isSuccess(answer) &&
    pipe(
      String.split("\n")(answer.text),
      // Those that are made up were seen no times.
      Array.some((line) => String.startsWith(`${rest}:`)(line) && !/:0\s*$/.test(line)),
    )
  );
});

export class Leaks extends Context.Service<
  Leaks,
  {
    /** Whether a password is one of those that wsctl comes with. */
    readonly isKnown: (password: Redacted.Redacted) => Effect.Effect<boolean>;
    /** Whether the service knows it. It does not, if it does not answer at once: nobody is kept waiting by it. */
    readonly isReported: (password: Redacted.Redacted) => Effect.Effect<boolean>;
  }
>()("wsctl/server/security/Leaks") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const services = yield* Effect.context<Digest.Digest | Http>();
      const filter = yield* files.readFile(yield* path.fromFileUrl(new URL("./leaked.bin", import.meta.url)));
      return Leaks.of({
        isKnown: (password) => Effect.provideContext(isIn(filter, Redacted.value(password)), services),
        isReported: (password) =>
          ask(Redacted.value(password)).pipe(
            Effect.timeout("3 seconds"),
            Effect.catch(() => Effect.as(Effect.logWarning("Have I Been Pwned does not answer"), false)),
            Effect.provideContext(services),
          ),
      });
    }),
  ).pipe(Layer.orDie);
}
