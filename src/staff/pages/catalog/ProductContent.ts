/** What customers read of a product, one language at a time, beside how the store will show it. */
import { Array, Option, pipe, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Loaded } from "#components/Loaded";
import { Figures, Part } from "#components/Record";
import { type Mood, Status } from "#components/Show";
import { Within } from "#components/Views";
import { Words, type Wording } from "#components/Words";
import type { Language } from "#domain/Language";
import type { TranslationState, TranslationView } from "#domain/Translations";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { queries } from "../../Client.ts";
import { StaffRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { TextTabs } from "../setup/Drafts.ts";
import { ContentInputs, textCells } from "./ContentInputs.ts";
import {
  drafted,
  DraftForm,
  type Marks,
  PostponeProductPart,
  SaveProductDraft,
  UndoProductDraft,
  Waiting,
} from "./Drafts.ts";
import { frameLayers, frameQueries, ProductPage } from "./Frame.ts";
import { GetProductGroup } from "./Parts.ts";
import { StorePreview } from "./StorePreview.ts";

class ListTranslations extends UiHttpApi.QueryService<ListTranslations>()("staff/ListProductTranslations", {
  ...queries,
  group: "catalog",
  endpoint: "productTranslations",
}) {}

const moods = {
  original: "info",
  current: "good",
  outdated: "warn",
  incomplete: "warn",
  missing: "quiet",
} as const satisfies Readonly<Record<TranslationState, Mood>>;

/** How far the texts have come in a language, and whether the original was changed since. */
const Progress = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { catalog: { translations: own } }: StaffTexts,
  { admin, changedAt, state }: TranslationView,
  original: TranslationView,
) => {
  const at = (when: TranslationView["changedAt"]) => (when === null ? null : format.instant(when));
  return Figures(h, [
    [own.name, Status(h, moods[state], own.state[state])],
    [own.originalChanged, state === "original" ? null : at(original.changedAt)],
    [own.lastChanged, at(changedAt)],
    [own.changedBy, admin],
  ]);
};

export const ProductContent = Html.component({
  name: "ProductContent",
  props: Schema.Struct({ route: StaffRoute.subset(["ProductContent"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    ...frameQueries,
    translations: { query: ListTranslations, args: ({ props: { route } }) => ({ params: route.params }) },
    /** The group in which it stands now, with what it has there. */
    group: {
      query: GetProductGroup,
      args: ({ queries: { product } }) =>
        pipe(
          AsyncResult.value(product),
          Option.flatMapNullishOr(({ place }) => place),
          Option.match({ onNone: () => undefined, onSome: ({ groupId: id }) => ({ params: { id } }) }),
        ),
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, visit, words } = h.reads;
      const { params, search } = h.props.route;
      const own = texts.catalog.products;
      const at = (next: typeof search) => StaffRoute.ProductContent.href({ params, search: { ...search, ...next } });
      return ProductPage(h, h.reads, h.queries, "ProductContent", ({ draft, groups, product }) => {
        const { id, place, status } = product;
        const marks: Marks<never> = (parts) => Waiting(h, words, texts, id, draft, parts);
        return Loaded(h, words, h.queries.translations, (translations) => {
          const original = Array.findFirst(translations, ({ state }) => state === "original");
          const language: Language =
            search.language ?? Option.match(original, { onNone: () => words.house, onSome: Struct.get("language") });
          const shown = Array.findFirst(translations, (one) => one.language === language);
          return DraftForm(h, {
            key: id,
            props: {
              subject: { id, tab: "ProductContent" },
              initial: drafted(product, draft),
              // Nobody but staff sees a draft, so that nothing of it waits.
              ...(status === "draft" ? {} : { success: own.waits }),
            },
            view: (form) => {
              const fields = Fields.of(h, words, form);
              const { description, name } = form.whole.value;
              return fields.beside(
                h.div
                  .class("over")
                  .children(
                    TextTabs(
                      h,
                      words,
                      texts,
                      form,
                      { language, cells: textCells(fields), open: (next) => ({ href: at({ language: next }) }) },
                      Option.isSome(original) &&
                        Option.isSome(shown) &&
                        Progress(h, words, texts, shown.value, original.value),
                    ),
                  ),
                h.div.class("form form-sheet form-pairs").children(
                  ...ContentInputs(
                    h,
                    words,
                    texts,
                    form,
                    product,
                    {
                      language,
                      original: Option.match(original, { onNone: () => language, onSome: Struct.get("language") }),
                      groups,
                      group: Option.getOrNull(AsyncResult.value(h.queries.group)),
                    },
                    marks,
                  ),
                  fields.save(),
                ),
                place !== null &&
                  Part(
                    h,
                    { title: own.preview },
                    visit.site.currencies.length > 1 &&
                      Within(
                        h,
                        own.preview,
                        Array.map(visit.site.currencies, ({ code }, index) => ({
                          label: code,
                          isCurrent: search.currency === undefined ? index === 0 : code === search.currency,
                          href: at({ currency: code }),
                        })),
                      ),
                    StorePreview(h, {
                      props: { id, language, currency: search.currency ?? null, name, description },
                    }),
                  ),
              );
            },
          });
        });
      });
    },
  })
  .pipe(
    Component.provide([
      ...frameLayers,
      GetProductGroup.layer,
      ListTranslations.layer,
      SaveProductDraft.layer,
      UndoProductDraft.layer,
      PostponeProductPart.layer,
    ]),
  );
