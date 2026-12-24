/** What an article is made of, for a new one as well as for one that is there. */
import { Array, Function } from "effect";

import type * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { Ready } from "#components/Writing";
import type { ArticleInput, CategoryRecord } from "#domain/Content";
import { type DownloadRecord, pathOf } from "#domain/Downloads";
import { mailSettings } from "#domain/Markdown";
import type { PictureView } from "#domain/Pictures";
import { addressIn, type SiteView } from "#domain/Site";
import { Readers } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { searchFields } from "../../SearchFields.ts";
import { picturesIn } from "./PictureForm.ts";
import { choicesOf, placesOf } from "./Sections.ts";

export const readersIn = ({ messages: { vocabulary } }: Wording) =>
  Array.map(Readers.literals, (value) => ({ value, label: vocabulary.readers[value] }));

interface Reads {
  readonly texts: StaffTexts;
  readonly visit: { readonly site: SiteView };
  readonly words: Wording;
}

interface Offered {
  readonly pictures: ReadonlyArray<PictureView>;
  readonly downloads: ReadonlyArray<DownloadRecord>;
}

/** What can be put into an article: pictures, links to files, and the settings for mail. */
const readyIn = ({ texts, visit: { site }, words }: Reads, { downloads, pictures }: Offered): ReadonlyArray<Ready> => [
  ...picturesIn(texts, words, pictures),
  {
    title: texts.titles.Downloads,
    texts: Array.map(downloads, ({ id, title }) => {
      const name = words.translate(title);
      return { id, name, text: `[${name}](${addressIn(site, pathOf(id))})` };
    }),
  },
  {
    title: texts.content.articles.forReaders,
    texts: [{ id: mailSettings, name: texts.content.articles.mailSettings, text: `\n\n${mailSettings}\n\n` }],
  },
];

export const articleFields = <M>(
  fields: Fields.Fields<M, typeof ArticleInput.Encoded>,
  reads: Reads,
  {
    back,
    categories,
    ...offered
  }: Offered & {
    readonly categories: ReadonlyArray<typeof CategoryRecord.Type>;
    readonly back: string;
  },
) => {
  const { texts, words } = reads;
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
      markdown: readyIn(reads, offered),
    }),
    searchFields(fields, texts.catalog, fields.cell("searchTexts")),
    fields.select(fields.cell("readers"), { label: own.readers, options: readersIn(words) }),
    fields.series(
      fields.cell("tags"),
      { show: Function.identity, read: Function.identity },
      { label: own.tags, hint: own.tagsHint },
    ),
    fields.integer(fields.cell("position"), { label: sections.position }),
    fields.finish(words.messages.common.save, back),
  );
};
