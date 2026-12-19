/** The texts of the pages for staff, in the language of the reader. */
import { Schema } from "effect";
import { Component } from "effect/ui";

import { catalog } from "#components/Words";
import type { Language } from "#domain/Language";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import type { SharedMessages } from "#localization/Messages";

export const Texts = Component.define({
  name: "Texts",
  props: Schema.Struct({ texts: catalog<StaffTexts>() }),
  model: Schema.Null,
  message: Schema.Never,
  shares: ({ props }) => props.texts,
}).make({ init: () => null, update: ($) => $.model });

export interface Catalog {
  readonly shared: SharedMessages;
  readonly texts: StaffTexts;
}

/** A browser loads only the catalog of the language it shows. */
export const load: Readonly<Record<Language, () => Promise<Catalog>>> = {
  en: () => import("#localization/catalogs/en/staff/index"),
  "zh-Hans": () => import("#localization/catalogs/zh-Hans/staff/index"),
  "zh-Hant": () => import("#localization/catalogs/zh-Hant/staff/index"),
  ja: () => import("#localization/catalogs/ja/staff/index"),
  de: () => import("#localization/catalogs/de/staff/index"),
  fr: () => import("#localization/catalogs/fr/staff/index"),
  "pt-BR": () => import("#localization/catalogs/pt-BR/staff/index"),
};
