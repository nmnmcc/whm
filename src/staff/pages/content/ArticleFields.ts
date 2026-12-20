/** What an article is made of, for a new one as well as for one that is there. */

import type * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { ArticleInput, CategoryRecord } from "#domain/Content";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { searchFields } from "../../SearchFields.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export const articleFields = <M>(
  fields: Fields.Fields<M, typeof ArticleInput.Encoded>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  categories: ReadonlyArray<typeof CategoryRecord.Type>,
  back: string,
) => {
  const { announcements, articles: own } = texts.content;
  return fields.form(
    fields.translated(fields.cell("title"), { label: announcements.title }),
    fields.select(fields.cell("categoryId"), {
      label: own.category,
      options: choicesOf(placesOf(words, categories)),
    }),
    fields.translated(fields.cell("body"), { label: own.body, hint: own.bodyHint, rows: 12 }),
    searchFields(fields, texts.catalog, fields.cell("searchTexts")),
    fields.checkbox(fields.cell("hidden"), { label: own.hidden, hint: own.hiddenHint }),
    fields.finish(words.messages.common.save, back),
  );
};
