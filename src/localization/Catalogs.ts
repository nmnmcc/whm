/** Every catalog at once, for the server. A browser loads only the one it shows. */
import { Record } from "effect";

import type { Language } from "#domain/Language";

import { messages as de } from "./catalogs/de/index.ts";
import { messages as en } from "./catalogs/en/index.ts";
import { messages as fr } from "./catalogs/fr/index.ts";
import { messages as ja } from "./catalogs/ja/index.ts";
import { messages as ptBR } from "./catalogs/pt-BR/index.ts";
import { messages as zhHans } from "./catalogs/zh-Hans/index.ts";
import { messages as zhHant } from "./catalogs/zh-Hant/index.ts";
import type { Messages } from "./Messages.ts";

export const catalogs: Readonly<Record<Language, Messages>> = {
  en,
  "zh-Hans": zhHans,
  "zh-Hant": zhHant,
  ja,
  de,
  fr,
  "pt-BR": ptBR,
};

/** A text of the catalogs as something that the operator could have written in every language. */
export const inEachLanguage = (text: (messages: Messages) => string) => Record.map(catalogs, text);
