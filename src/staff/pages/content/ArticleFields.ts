/** What the pages about articles share: how the state of one is said, who reads it, and what can be put into its text. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type Mood, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import type { Ready } from "#components/Writing";
import type { ArticleState, Publication } from "#domain/Content";
import { type DownloadRecord, pathOf } from "#domain/Downloads";
import { mailSettings } from "#domain/Markdown";
import type { PictureView } from "#domain/Pictures";
import { addressIn, type SiteView } from "#domain/Site";
import { Readers } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { picturesIn } from "./PictureForm.ts";

export const readersIn = ({ messages: { vocabulary } }: Wording) =>
  Array.map(Readers.literals, (value) => ({ value, label: vocabulary.readers[value] }));

export const publicationStates = ({ catalog, content }: StaffTexts): Readonly<Record<Publication, string>> => ({
  draft: content.announcements.draft,
  planned: content.announcements.planned,
  published: catalog.products.published,
});

export const articleStates = (texts: StaffTexts): Readonly<Record<ArticleState, string>> => ({
  ...publicationStates(texts),
  outdated: texts.content.articles.outdated,
});

const moods = { draft: "quiet", planned: "warn", published: "good" } as const satisfies Record<Publication, Mood>;

export const Published = <M>(h: Html.H<M>, texts: StaffTexts, state: Publication) =>
  Status(h, moods[state], publicationStates(texts)[state]);

/** What can be put into an article: pictures, links to files, and the settings for mail. */
export const readyIn = (
  {
    texts,
    visit: { site },
    words,
  }: { readonly texts: StaffTexts; readonly visit: { readonly site: SiteView }; readonly words: Wording },
  {
    downloads,
    pictures,
  }: { readonly pictures: ReadonlyArray<PictureView>; readonly downloads: ReadonlyArray<DownloadRecord> },
): ReadonlyArray<Ready> => [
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
