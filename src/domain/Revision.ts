/** What somebody has changed in a text, line by line. */
import { Array, Option, String } from "effect";

export interface Change {
  readonly _tag: "Kept" | "Removed" | "Added";
  readonly line: string;
}

const being =
  (_tag: Change["_tag"]) =>
  (line: string): Change => ({ _tag, line });

const alike = (one: ReadonlyArray<string>, other: ReadonlyArray<string>): number =>
  Array.takeWhile(Array.zip(one, other), ([line, its]) => line === its).length;

/** Of so many pairs of lines it is worth it to find out which are the same. Beyond that, everything is another text. */
const mostPairs = 4_000_000;

/** What has become of lines of which the first and the last are not the same. */
const between = (former: ReadonlyArray<string>, next: ReadonlyArray<string>): ReadonlyArray<Change> => {
  if (former.length * next.length > mostPairs)
    return [...Array.map(former, being("Removed")), ...Array.map(next, being("Added"))];
  // How many lines two texts have in common from a line of the one and a line of the other on.
  const common = Array.scanRight(former, new Uint16Array(next.length + 1), (below, line) => {
    const row = new Uint16Array(next.length + 1);
    for (let at = next.length - 1; at >= 0; at--)
      row[at] = next[at] === line ? (below[at + 1] ?? 0) + 1 : Math.max(below[at] ?? 0, row[at + 1] ?? 0);
    return row;
  });
  return Array.unfold({ from: 0, to: 0 }, ({ from, to }) => {
    const [line, its] = [former[from], next[to]];
    if (line !== undefined && line === its) return Option.some([being("Kept")(line), { from: from + 1, to: to + 1 }]);
    if (line !== undefined && (its === undefined || (common[from + 1]?.[to] ?? 0) >= (common[from]?.[to + 1] ?? 0)))
      return Option.some([being("Removed")(line), { from: from + 1, to }]);
    return Option.map(Option.fromUndefinedOr(its), (added) => [being("Added")(added), { from, to: to + 1 }]);
  });
};

/**
 * All lines of both texts: those that both have, and what is only in the one or in the other.
 *
 * **Example** (What has become of a list)
 *
 * ```ts
 * import { deepStrictEqual } from "node:assert/strict";
 *
 * import { changesIn } from "#domain/Revision";
 *
 * deepStrictEqual(changesIn("Milk\nBread", "Milk\nButter"), [
 *   { _tag: "Kept", line: "Milk" },
 *   { _tag: "Removed", line: "Bread" },
 *   { _tag: "Added", line: "Butter" },
 * ]);
 * ```
 */
export const changesIn = (before: string, after: string): ReadonlyArray<Change> => {
  const [former, next] = [String.split("\n")(before), String.split("\n")(after)];
  const first = alike(former, next);
  const [formerRest, nextRest] = [Array.drop(former, first), Array.drop(next, first)];
  const last = alike(Array.reverse(formerRest), Array.reverse(nextRest));
  return [
    ...Array.map(Array.take(former, first), being("Kept")),
    ...between(Array.dropRight(formerRest, last), Array.dropRight(nextRest, last)),
    ...Array.map(Array.takeRight(formerRest, last), being("Kept")),
  ];
};
