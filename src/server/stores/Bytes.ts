/** Pieces of a file. */
import { Array, Number, pipe } from "effect";

export const sizeOf = (pieces: ReadonlyArray<Uint8Array>): number =>
  pipe(
    pieces,
    Array.map(({ length }) => length),
    Number.sumAll,
  );

/** The pieces as one. */
export const joined = (pieces: ReadonlyArray<Uint8Array>): Uint8Array => {
  const whole = new Uint8Array(sizeOf(pieces));
  Array.reduce(pieces, 0, (at, piece) => {
    whole.set(piece, at);
    return at + piece.length;
  });
  return whole;
};
