/** The only markup in a text of the operator: an address of a page in it is a link. */
import { Array, String } from "effect";

/** An address does not reach to the full stop of its sentence, or to the bracket around it. */
const address = /https?:\/\/[\w\-.~:/?#@!$&()*+,;=%]*[\w/=&#-]/g;

export const addressesIn = (text: string): ReadonlyArray<string> =>
  Array.map(Array.fromIterable(String.matchAll(address)(text)), ([url]) => url);

/**
 * The text in the order of its parts, of which every other one is an address, beginning with one that is none.
 *
 * **Example** (A link at the end of a sentence)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { split } from "#domain/Links";
 *
 * deepStrictEqual(split("Read https://example.com/terms. Thank you!"), [
 *   "Read ",
 *   "https://example.com/terms",
 *   ". Thank you!",
 * ]);
 * ```
 */
export const split = (text: string): ReadonlyArray<string> => String.split(text, new RegExp(`(${address.source})`));
