/** How a text that is ready comes into one that somebody is writing. */
import { String } from "effect";

/** What is selected of a text. The cursor is a selection of nothing. */
export interface Selection {
  readonly start: number;
  readonly end: number;
}

/** Puts a text in the place of what is selected, or below all that is there if nobody has been in the field yet. */
export const inserted = (
  text: string,
  addition: string,
  selection: Selection | null,
): { readonly text: string; readonly end: number } => {
  const gap = selection === null && text !== "" ? "\n\n" : "";
  const before = `${String.slice(0, selection?.start)(text)}${gap}${addition}`;
  return { text: `${before}${String.slice(selection?.end ?? text.length)(text)}`, end: before.length };
};
