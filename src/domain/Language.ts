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
