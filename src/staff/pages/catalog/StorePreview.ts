/** A product as the store will show it once all that waits is published, in the words of the store itself. */
import { Record, Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Prose } from "#components/Prose";
import { wordingOf, Words } from "#components/Words";
import { Compared } from "#customer/pages/store/Shelf";
import { type Catalog, load, reworded } from "#customer/Texts";
import { ProductId } from "#domain/Ids";
import { Language } from "#domain/Language";
import { ProductPreview } from "#domain/Store";
import { CurrencyCode } from "#domain/Text";
import { TranslatedNotes } from "#domain/Translated";

import { queries } from "../../Client.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";

class GetProductPreview extends UiHttpApi.QueryService<GetProductPreview>()("staff/GetProductPreview", {
  ...queries,
  group: "catalog",
  endpoint: "productPreview",
}) {}

/** What is written in the form beside it, saved or not. */
const typed = { name: TranslatedNotes, description: TranslatedNotes };

/** The product in the store of a language, with what the pages for customers say in it. */
const storeIn = (language: Language, catalog: Catalog) =>
  Html.component({
    name: "StoreCard",
    props: Schema.Struct({ ...typed, preview: Schema.toType(ProductPreview) }),
    model: Schema.Null,
    message: Schema.Never,
    reads: { words: Words, texts: Texts, visit: Visit },
  }).make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { description, name, preview } = h.props;
      const reading = { ...visit.reading, language };
      const said = reworded({ reading, words: preview.words }, catalog);
      const wording = wordingOf({ site: visit.site, reading, openedAt: words.openedAt, messages: said.shared });
      const { currency, extras, group } = preview;
      const [product] = group.products;
      if (product === undefined) return h.p.class("faint").children(texts.catalog.products.notInCurrency);
      const found = (text: typeof name) => wording.find(text) ?? { text: "", language };
      const told = found(description).text;
      return h.div
        .class("stack")
        .attrs({ inert: "", lang: language })
        .children(
          Compared(h, wording, said.texts.store, {
            currency,
            cycle: undefined,
            extras,
            group: { ...group, products: [{ ...product, name: found(name) }] },
          }),
          told !== "" && Prose(h, told),
        );
    },
  });

/** A browser loads what the store says in a language once it is looked at. */
const stores = Record.map(load, (read, language) =>
  Component.lazy(`StoreCard ${language}`, () => read().then((catalog) => storeIn(language, catalog))),
);

export const StorePreview = Html.component({
  name: "StorePreview",
  props: Schema.Struct({
    ...typed,
    id: ProductId,
    language: Language,
    /** The default one of the operator if there is none. */
    currency: Schema.NullOr(CurrencyCode),
  }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words },
  queries: {
    preview: {
      query: GetProductPreview,
      args: ({ props: { currency, id, language } }) => ({
        params: { id },
        query: { language, ...(currency === null ? {} : { currency }) },
      }),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { description, language, name } = h.props;
      return Loaded(h, h.reads.words, h.queries.preview, (preview) =>
        stores[language](h, { key: language, props: { preview, name, description } }),
      );
    },
  })
  .pipe(Component.provide(GetProductPreview.layer));
