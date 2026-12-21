/** What wsctl's own registrars ask for some registries, in every language. Only the server needs it. */
import type { Language } from "#domain/Language";

import { registryFields as de } from "./catalogs/de/registryFields.ts";
import { registryFields as en, type RegistryFieldWords } from "./catalogs/en/registryFields.ts";
import { registryFields as fr } from "./catalogs/fr/registryFields.ts";
import { registryFields as ja } from "./catalogs/ja/registryFields.ts";
import { registryFields as ptBR } from "./catalogs/pt-BR/registryFields.ts";
import { registryFields as zhHans } from "./catalogs/zh-Hans/registryFields.ts";
import { registryFields as zhHant } from "./catalogs/zh-Hant/registryFields.ts";

export const registryFields: Readonly<Record<Language, RegistryFieldWords>> = {
  en,
  "zh-Hans": zhHans,
  "zh-Hant": zhHant,
  ja,
  de,
  fr,
  "pt-BR": ptBR,
};
