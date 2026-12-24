/** Counts and digests a file while it passes, so that what was written can be compared with what is read. */
import { Array, Effect, Ref, Stream } from "effect";
import { Digest } from "effect/crypto";

import { joined, sizeOf } from "./Bytes.ts";

/** A file is digested in pieces of this size, whatever pieces it comes in, and so never held as a whole. */
const pieceSize = 1024 * 1024;

interface Passed {
  readonly size: number;
  /** What has passed since the last whole piece. */
  readonly held: ReadonlyArray<Uint8Array>;
  /** The digest of the one before and of the last whole piece. */
  readonly digest: Uint8Array;
}

/** What tells one file from another. */
export interface Total {
  readonly size: number;
  readonly digest: string;
}

/** The whole pieces of some bytes, and what is left of them. */
const cut = (bytes: Uint8Array) => {
  const whole = Math.floor(bytes.length / pieceSize);
  return {
    pieces: Array.makeBy(whole, (index) => bytes.subarray(index * pieceSize, (index + 1) * pieceSize)),
    rest: bytes.subarray(whole * pieceSize),
  };
};

export const make = Effect.gen(function* () {
  const { digest, digestHex } = yield* Digest.Digest;
  const passed = yield* Ref.make<Passed>({ size: 0, held: [], digest: new Uint8Array() });

  const note = Effect.fnUntraced(function* (bytes: Uint8Array) {
    const before = yield* Ref.get(passed);
    const held = [...before.held, bytes];
    const size = before.size + bytes.length;
    if (sizeOf(held) < pieceSize) return yield* Ref.set(passed, { ...before, size, held });
    const { pieces, rest } = cut(joined(held));
    const next = yield* Effect.reduce(
      pieces,
      () => before.digest,
      (chain, piece) => digest(Digest.sha256, joined([chain, piece])),
    );
    return yield* Ref.set(passed, { size, held: [rest], digest: next });
  });

  return {
    /** The same file, which is counted as it passes. */
    through: <E, R>(content: Stream.Stream<Uint8Array, E, R>) => Stream.tap(content, note),
    /** How much has passed so far. */
    size: Effect.map(Ref.get(passed), ({ size }) => size),
    total: Effect.flatMap(Ref.get(passed), ({ digest: chain, held, size }) =>
      Effect.map(digestHex(Digest.sha256, joined([chain, ...held])), (whole): Total => ({ size, digest: whole })),
    ),
  };
});
