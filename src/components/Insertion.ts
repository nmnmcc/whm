/** What buttons do to a text that somebody is writing: insert another one, and set the marks of Markdown. */
import { Array, pipe, String } from "effect";

/** What is selected of a text. The cursor is a selection of nothing. */
export interface Selection {
  readonly start: number;
  readonly end: number;
}

/** A text after a change, and what is selected of it then. */
export interface Inserted extends Selection {
  readonly text: string;
}

/** Puts a text in the place of what is selected, or below all that is there if nobody has been in the field yet. */
export const inserted = (text: string, addition: string, selection: Selection | null): Inserted => {
  const gap = selection === null && text !== "" ? "\n\n" : "";
  const before = `${String.slice(0, selection?.start)(text)}${gap}${addition}`;
  return {
    text: `${before}${String.slice(selection?.end ?? text.length)(text)}`,
    start: before.length,
    end: before.length,
  };
};

const within = (text: string, selection: Selection | null) => {
  const { end, start } = selection ?? { start: text.length, end: text.length };
  return {
    before: String.slice(0, start)(text),
    chosen: String.slice(start, end)(text),
    after: String.slice(end)(text),
  };
};

/** Puts something before and behind what is selected, which stays selected. */
export const around =
  (opening: string, closing = opening) =>
  (text: string, selection: Selection | null): Inserted => {
    const { after, before, chosen } = within(text, selection);
    const start = before.length + opening.length;
    return { text: `${before}${opening}${chosen}${closing}${after}`, start, end: start + chosen.length };
  };

/** Begins each line of a text with something. */
const inLines = (text: string, beginning: string): string =>
  pipe(
    String.split("\n")(text),
    Array.map((line) => String.trimEnd(`${beginning}${line}`)),
    Array.join("\n"),
  );

/** Begins each line that is selected with something. The whole is a paragraph of its own. */
export const before =
  (beginning: string) =>
  (text: string, selection: Selection | null): Inserted => {
    const { after, before: above, chosen } = within(text, selection);
    const gap = above === "" || String.endsWith("\n\n")(above) ? "" : String.endsWith("\n")(above) ? "\n" : "\n\n";
    const upTo = `${above}${gap}${chosen === "" ? beginning : inLines(chosen, beginning)}`;
    const rest = after === "" || String.startsWith("\n")(after) ? after : `\n\n${after}`;
    return { text: `${upTo}${rest}`, start: upTo.length, end: upTo.length };
  };

/** Shows what is selected as it is, in a line or in a block of its own. */
export const asCode = (text: string, selection: Selection | null): Inserted =>
  String.includes("\n")(within(text, selection).chosen)
    ? around("```\n", "\n```")(text, selection)
    : around("`")(text, selection);

/** What somebody has said, to be answered below. */
export const quoted = (message: string): string => `${inLines(String.trim(message), "> ")}\n\n`;
