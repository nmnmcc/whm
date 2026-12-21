/** The languages that a name in other letters than a to z can be in, by their names in the language of the reader. */
import { Array, Struct } from "effect";

import { NameLanguage } from "#domain/Text";

import type { Wording } from "../Words.ts";

export const nameLanguages = ({ format }: Wording) =>
  Array.sortWith(
    Array.map(NameLanguage.literals, (value) => ({ value, label: format.language(value) })),
    Struct.get("label"),
    format.order,
  );
