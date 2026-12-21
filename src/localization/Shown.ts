/** The values of custom fields as their readers see them. */
import { Struct } from "effect";

import { type Choice, Shown } from "#domain/CustomFields";

import type { Messages } from "./Messages.ts";
import type { Words } from "./Words.ts";

/** What people read of a choice: its text, or its value if it has none. */
export const choiceLabel = ({ translate }: Pick<Words<unknown>, "translate">, { text, value }: Choice): string =>
  Struct.keys(text).length > 0 ? translate(text) : value;

export const shownText = (words: Words<Pick<Messages, "document">>, shown: Shown): string =>
  Shown.match(shown, {
    Written: ({ text }) => text,
    Chosen: (choice) => choiceLabel(words, choice),
    Country: ({ country }) => words.format.country(country),
    Ticked: () => words.messages.document.ticked,
  });
