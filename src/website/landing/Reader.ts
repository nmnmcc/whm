/** Who reads the first page, and how everything on it is written for them. */
import { DateTime } from "effect";

import type { Language } from "#domain/Language";
import * as Format from "#localization/Format";

import type { Markup, Shown, To } from "../Sheet.ts";
import { type Texts, texts } from "../Texts.ts";

export interface Reader {
  readonly language: Language;
  readonly words: Texts;
  readonly format: Format.Format;
}

/** A part of the first page. */
export type Section = (h: Markup, to: To, reader: Reader) => Shown;

export const readerOf = (language: Language): Reader => ({
  language,
  words: texts[language],
  format: Format.make({ language, region: null, timeZone: DateTime.zoneMakeOffset(0) }),
});
