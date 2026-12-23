/** What the first page says, in every language. The manual speaks English only. */
import type { Language } from "#domain/Language";

import { texts as de } from "./catalogs/de.ts";
import { texts as en } from "./catalogs/en.ts";
import { texts as fr } from "./catalogs/fr.ts";
import { texts as ja } from "./catalogs/ja.ts";
import { texts as ptBR } from "./catalogs/pt-BR.ts";
import { texts as zhHans } from "./catalogs/zh-Hans.ts";
import { texts as zhHant } from "./catalogs/zh-Hant.ts";

/** A concept, and a fact that everyone can check. */
interface Idea {
  readonly name: string;
  readonly about: string;
}

export interface Texts {
  /** What the page is called where it is not itself, such as in a list of results, and what is said of it there. */
  readonly title: string;
  readonly description: string;
  /** The one concept of the page, in two lines. */
  readonly heading: string;
  /** What kind of software it is. */
  readonly kind: string;
  /** What the business is made of, and what the system does. Where a line has to end, it ends between two parts. */
  readonly thought: ReadonlyArray<ReadonlyArray<string>>;
  readonly ideas: Readonly<Record<"record" | "time" | "rule" | "ownership", Idea>>;
  /** Where one can go from here, and what a screen reader calls these ways. */
  readonly docs: string;
  readonly demo: string;
  readonly source: string;
  readonly menu: string;
  readonly status: (version: string) => string;
  /** Said at an address where nothing is. */
  readonly missing: string;
}

export const texts: Record<Language, Texts> = { en, "zh-Hans": zhHans, "zh-Hant": zhHant, ja, de, fr, "pt-BR": ptBR };
