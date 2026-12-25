/** Two texts beside each other, line by line, and the text that has some of its lines from one and some from the other. */
import { Array, String } from "effect";

/** Lines that are the same in both texts, or what each of them has in the same place. */
export interface Passage {
  readonly isSame: boolean;
  readonly ours: ReadonlyArray<string>;
  readonly theirs: ReadonlyArray<string>;
}

/** So many lines in a row that both texts have, and where they begin in each. */
interface Run {
  readonly ours: number;
  readonly theirs: number;
  readonly length: number;
}

/** The longest of them, and the first of those that are as long. Without a common line it has none. */
const longestRun = (ours: ReadonlyArray<string>, theirs: ReadonlyArray<string>): Run => {
  /** For each line of theirs, how many lines up to it are the same as those up to the current one of ours. */
  const begun: { readonly row: ReadonlyArray<number>; readonly best: Run } = {
    row: [],
    best: { ours: 0, theirs: 0, length: 0 },
  };
  return Array.reduce(ours, begun, ({ best, row }, line, at) => {
    const next = Array.map(theirs, (other, beside) => (line === other ? (row[beside - 1] ?? 0) + 1 : 0));
    const length = Array.reduce(next, 0, (most, one) => Math.max(most, one));
    return {
      row: next,
      best: length > best.length ? { ours: at + 1 - length, theirs: next.indexOf(length) + 1 - length, length } : best,
    };
  }).best;
};

/** The same for texts that are taken apart already, such as into paragraphs. */
export const compared = (ours: ReadonlyArray<string>, theirs: ReadonlyArray<string>): ReadonlyArray<Passage> => {
  const run = longestRun(ours, theirs);
  if (run.length === 0) return ours.length + theirs.length === 0 ? [] : [{ isSame: false, ours, theirs }];
  const same = Array.take(Array.drop(ours, run.ours), run.length);
  return [
    ...compared(Array.take(ours, run.ours), Array.take(theirs, run.theirs)),
    { isSame: true, ours: same, theirs: same },
    ...compared(Array.drop(ours, run.ours + run.length), Array.drop(theirs, run.theirs + run.length)),
  ];
};

/** What is the same in two texts and what is not, from the first line to the last. */
export const passagesOf = (ours: string, theirs: string): ReadonlyArray<Passage> =>
  compared(String.split("\n")(ours), String.split("\n")(theirs));

/** Our text with those of their passages that are chosen, by their place among all. */
export const merged = (passages: ReadonlyArray<Passage>, chosen: ReadonlyArray<number>): string =>
  Array.join(
    Array.flatMap(passages, ({ ours, theirs }, place) => (Array.contains(chosen, place) ? theirs : ours)),
    "\n",
  );
