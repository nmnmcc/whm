/** Other names for whoever finds the one that they wanted taken. */
import { Array, Option, Order, pipe, Schema, String, Struct } from "effect";

import { type Extension, HostName } from "./Text.ts";

/** Words of a language that go well before or after a name. */
export interface Ideas {
  readonly before: ReadonlyArray<string>;
  readonly after: ReadonlyArray<string>;
}

const variantsOf = (label: string, { after, before }: Ideas): ReadonlyArray<string> => {
  const words = Array.filter(String.split(label, "-"), String.isNonEmpty);
  // A name in another script is not written in letters that a word could be added to.
  if (String.startsWith("xn--")(label) || Array.isReadonlyArrayEmpty(words)) return [];
  const together = Array.join(words, "");
  const longest = Math.max(before.length, after.length);
  return pipe(
    Array.makeBy(longest, (index) => [
      ...Option.toArray(Option.map(Array.get(after, index), (word) => `${label}${words.length > 1 ? "-" : ""}${word}`)),
      ...Option.toArray(
        Option.map(Array.get(before, index), (word) => `${word}${words.length > 1 ? "-" : ""}${label}`),
      ),
    ]),
    Array.flatten,
    (made) => (together === label ? made : [together, ...made]),
  );
};

/**
 * Names that come near to one below some extensions. The first ones differ in
 * their words as well as in their extensions.
 *
 * **Example** (What there could be instead of a name)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { namesNear } from "#domain/DomainIdeas";
 * import { Extension } from "#domain/Text";
 *
 * const extensions = [Extension.make(".com"), Extension.make(".org")];
 * const names = namesNear("cafe", extensions, { before: ["my"], after: ["online"] });
 *
 * deepStrictEqual(names, ["cafeonline.com", "cafeonline.org", "mycafe.com", "mycafe.org"]);
 * ```
 */
export const namesNear = (label: string, extensions: ReadonlyArray<Extension>, ideas: Ideas): ReadonlyArray<HostName> =>
  pipe(
    variantsOf(label, ideas),
    Array.flatMap((variant, index) =>
      Array.map(extensions, (extension, further) => ({ name: `${variant}${extension}`, distance: index + further })),
    ),
    Array.sortBy(Order.mapInput(Order.Number, Struct.get("distance"))),
    Array.map(({ name }) => Schema.decodeOption(HostName)(name)),
    Array.getSomes,
  );
