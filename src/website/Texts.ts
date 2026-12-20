/** What the first page says, in every language. The manual speaks English only. */
import type { Language } from "#domain/Language";
import type { Count } from "#localization/Plural";

import { texts as de } from "./catalogs/de.ts";
import { texts as en } from "./catalogs/en.ts";
import { texts as fr } from "./catalogs/fr.ts";
import { texts as ja } from "./catalogs/ja.ts";
import { texts as ptBR } from "./catalogs/pt-BR.ts";
import { texts as zhHans } from "./catalogs/zh-Hans.ts";
import { texts as zhHant } from "./catalogs/zh-Hant.ts";
import type { Labels } from "./Frame.ts";

/** Something with its name, and a sentence about it. */
export interface Named {
  readonly name: string;
  readonly about: string;
}

export interface Texts {
  readonly labels: Labels;
  readonly title: string;
  readonly description: string;
  readonly opening: {
    readonly title: string;
    readonly about: string;
    readonly tryIt: string;
    readonly read: string;
    readonly promise: string;
  };
  /** What wsctl did in a night, as a printer would have written it down. */
  readonly night: {
    readonly title: (day: string) => string;
    readonly invoices: string;
    readonly payments: string;
    readonly reminders: string;
    readonly suspended: string;
    readonly reactivated: string;
    readonly domains: string;
    readonly orders: string;
    readonly tickets: string;
    readonly byHand: string;
    readonly note: string;
  };
  readonly demo: { readonly title: string; readonly about: string; readonly open: string; readonly note: string };
  readonly parts: {
    readonly title: string;
    readonly billing: Named;
    readonly store: Named;
    readonly servers: Named;
    readonly domains: Named;
    readonly payments: Named;
    readonly support: Named;
    readonly staff: Named;
    readonly api: Named;
  };
  readonly books: {
    readonly title: string;
    readonly about: string;
    readonly refused: string;
    readonly sum: string;
    readonly final: string;
    readonly refund: string;
    readonly twice: string;
    readonly balance: string;
    readonly gap: string;
    readonly end: string;
  };
  readonly speed: {
    readonly title: string;
    readonly about: (customers: string, invoices: string) => string;
    readonly first: string;
    readonly again: string;
    readonly day: string;
    readonly pages: (count: Count) => string;
    readonly how: string;
  };
  readonly languages: {
    readonly title: string;
    readonly about: string;
    readonly due: (sum: string, day: string) => string;
  };
  readonly freedom: { readonly title: string; readonly about: string };
  readonly start: {
    readonly title: string;
    readonly about: string;
    readonly young: string;
    readonly install: string;
    readonly source: string;
  };
  readonly missing: { readonly title: string; readonly about: string };
}

export const texts: Record<Language, Texts> = { en, "zh-Hans": zhHans, "zh-Hant": zhHant, ja, de, fr, "pt-BR": ptBR };
