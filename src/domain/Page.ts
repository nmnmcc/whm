/**
 * Lists in parts, the newest entries first. A part begins after an entry of
 * the one before, so that nothing is told twice or left out when the list
 * grows meanwhile.
 */
import { Schema } from "effect";

/** How many entries a part has. */
export const size = 50;

export const Page = <S extends Schema.Constraint>(entry: S) =>
  Schema.Struct({ entries: Schema.Array(entry), isLast: Schema.Boolean });

export interface Page<A> {
  readonly entries: ReadonlyArray<A>;
  readonly isLast: boolean;
}

/** Makes a part of what a query has found that asked for one entry more than fits. */
export const pageOf = <A>(found: ReadonlyArray<A>): Page<A> => ({
  entries: found.slice(0, size),
  isLast: found.length <= size,
});
