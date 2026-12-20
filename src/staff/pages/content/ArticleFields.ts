/** What an article is made of, for a new one as well as for one that is there. */
import { Array, Function } from "effect";

import type * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { ArticleInput, CategoryRecord } from "#domain/Content";
import type { PictureView } from "#domain/Pictures";
import { Readers } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { searchFields } from "../../SearchFields.ts";
import { picturesIn } from "./PictureForm.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export const readersIn = ({ messages: { vocabulary } }: Wording) =>
  Array.map(Readers.literals, (value) => ({ value, label: vocabulary.readers[value] }));

export const articleFields = <M>(
  fields: Fields.Fields<M, typeof ArticleInput.Encoded>,
  { texts, words }: { readonly texts: StaffTexts; readonly words: Wording },
  {
    back,
    categories,
    pictures,
  }: {
    readonly categories: ReadonlyArray<typeof CategoryRecord.Type>;
    readonly pictures: ReadonlyArray<PictureView>;
    readonly back: string;
  },
) => {
  const { announcements, articles: own, categories: sections } = texts.content;
  return fields.form(
    fields.translated(fields.cell("title"), { label: announcements.title }),
    fields.select(fields.cell("categoryId"), {
      label: own.category,
      options: choicesOf(placesOf(words, categories)),
    }),
    fields.translated(fields.cell("body"), {
      label: own.body,
      hint: own.bodyHint,
      rows: 12,
      markdown: picturesIn(texts, words, pictures),
    }),
    searchFields(fields, texts.catalog, fields.cell("searchTexts")),
    fields.select(fields.cell("readers"), { label: own.readers, options: readersIn(words) }),
    fields.series(
      fields.cell("tags"),
      { show: Function.identity, read: Function.identity },
      { label: own.tags, hint: own.tagsHint },
    ),
    fields.integer(fields.cell("position"), { label: sections.position, hint: sections.positionHint }),
    fields.finish(words.messages.common.save, back),
  );
};
