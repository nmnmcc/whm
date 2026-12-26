/**
 * The languages wsctl speaks. They are named by language and script. A region is
 * part of a name only where the written language itself differs by region.
 */
import { Schema } from "effect";

export const Language = Schema.Literals(["en", "zh-Hans", "zh-Hant", "ja", "de", "fr", "pt-BR"]);
export type Language = typeof Language.Type;

/** Each language by its own name, which is how people look for theirs. */
export const endonyms: Record<Language, string> = {
  en: "English",
  "zh-Hans": "简体中文",
  "zh-Hant": "繁體中文",
  ja: "日本語",
  de: "Deutsch",
  fr: "Français",
  "pt-BR": "Português (Brasil)",
};

/** A sign for each where there is room for no more, such as in a row of all of them. */
export const monograms: Record<Language, string> = {
  en: "EN",
  "zh-Hans": "简",
  "zh-Hant": "繁",
  ja: "日",
  de: "DE",
  fr: "FR",
  "pt-BR": "PT",
};

const colons: Record<Language, string> = {
  en: ": ",
  "zh-Hans": "：",
  "zh-Hant": "：",
  ja: "：",
  de: ": ",
  fr: "\u202f: ",
  "pt-BR": ": ",
};

/** Puts a name in front of a value, with the colon of a language. */
export const naming =
  (language: Language) =>
  (name: string, value: string): string =>
    `${name}${colons[language]}${value}`;
