/** The sign of a company that has not given one: its first letter in its colour, so that nobody has to draw it. */
import { Array, Option, String } from "effect";

import type { Color } from "#domain/Look";
import { black, white } from "#style/Colors";

import { escaped } from "../Markup.ts";

/** A letter may have several characters, such as one with an accent. */
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The sign of something with that name. */
export const drawn = (name: string, color: Color = black, onColor: Color = white): string => {
  const letter = Option.match(Array.head(Array.fromIterable(letters.segment(name))), {
    onNone: () => "",
    onSome: ({ segment }) => escaped(String.toUpperCase(segment)),
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${color}"/>` +
    `<text x="32" y="33" fill="${onColor}" font-family="system-ui, sans-serif" font-size="40" font-weight="700" ` +
    `text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`
  );
};
