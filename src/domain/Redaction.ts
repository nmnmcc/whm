/** Words that are blacked out in a ticket for good, such as a password that somebody wrote there. */
import { Array, Option, Order, pipe, Schema, String } from "effect";

import { Excerpt } from "./Text.ts";

/** What stands in place of the words. It is as long for all of them, as the length of a password tells something of it. */
export const block = "██████";

export const Redaction = Schema.Struct({
  /** They vanish wherever they stand in the ticket, letter for letter. */
  words: Schema.Array(Excerpt).check(Schema.isNonEmpty(), Schema.isMaxLength(100), Schema.isUnique()),
});
export type Redaction = typeof Redaction.Type;

/** What was selected in a text, line by line, as a mail that quotes it has something else between the lines. */
export const wordsIn = (selected: string): ReadonlyArray<string> =>
  pipe(
    String.split(selected, /[\n\r\u2028\u2029█]+/u),
    Array.map(String.trim),
    Array.filter(String.isNonEmpty),
    Array.dedupe,
  );

interface Place {
  readonly start: number;
  readonly end: number;
}

/** Every place where a word stands, also where it begins within itself. */
const placesOfOne = (text: string, word: string): ReadonlyArray<Place> =>
  Array.unfold(0, (from) =>
    Option.map(String.indexOf(word)(String.slice(from)(text)), (found) => {
      const start = from + found;
      return [{ start, end: start + word.length }, start + 1] as const;
    }),
  );

/** Where some words stand in a text. Places that touch each other are one, so that nothing between them is left over. */
export const placesOf = (text: string, words: ReadonlyArray<string>): ReadonlyArray<Place> =>
  pipe(
    words,
    Array.flatMap((word) => placesOfOne(text, word)),
    Array.sortWith(({ start }) => start, Order.Number),
    Array.reduce(Array.empty<Place>(), (found, place) =>
      pipe(
        Array.last(found),
        Option.filter(({ end }) => place.start <= end),
        Option.match({
          onNone: () => Array.append(found, place),
          onSome: ({ end, start }) => Array.append(Array.dropRight(found, 1), { start, end: Math.max(end, place.end) }),
        }),
      ),
    ),
  );

/** A text without some words. */
export const redacted = (text: string, words: ReadonlyArray<string>): string => {
  const places = placesOf(text, words);
  const from = [0, ...Array.map(places, ({ end }) => end)];
  const to = [...Array.map(places, ({ start }) => start), text.length];
  return pipe(
    Array.zip(from, to),
    Array.map(([start, end]) => String.slice(start, end)(text)),
    Array.join(block),
  );
};
