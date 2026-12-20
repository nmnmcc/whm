/** The texts of the pages for customers, in the language of the reader. */
import { Schema } from "effect";
import { Component } from "effect/ui";

import { catalog } from "#components/Words";
import type { Language } from "#domain/Language";
import type { CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";
import { inOwnWords } from "#localization/OwnWords";

export const Texts = Component.define({
  name: "Texts",
  props: Schema.Struct({ texts: catalog<CustomerTexts>() }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props.texts,
}).make({ init: () => null, update: ($) => $.model });

export interface Catalog {
  readonly shared: SharedMessages;
  readonly texts: CustomerTexts;
}

/** A browser loads only the catalog of the language it shows. */
export const load: Readonly<Record<Language, () => Promise<Catalog>>> = {
  en: () => import("#localization/catalogs/en/customer/index"),
  "zh-Hans": () => import("#localization/catalogs/zh-Hans/customer/index"),
  "zh-Hant": () => import("#localization/catalogs/zh-Hant/customer/index"),
  ja: () => import("#localization/catalogs/ja/customer/index"),
  de: () => import("#localization/catalogs/de/customer/index"),
  fr: () => import("#localization/catalogs/fr/customer/index"),
  "pt-BR": () => import("#localization/catalogs/pt-BR/customer/index"),
};

/** The texts as the operator says them. */
export const reworded = (
  { reading: { language }, words }: Pick<CustomerVisit, "reading" | "words">,
  { shared, texts }: Catalog,
): Catalog => ({
  shared: inOwnWords(language, words, shared),
  texts: inOwnWords(language, words, texts, "pages"),
});
