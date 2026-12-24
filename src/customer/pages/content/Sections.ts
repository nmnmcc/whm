/** The help by its categories, and the ways through it. */
import { Array, type DateTime } from "effect";
import { UiHttpApi } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Lines } from "#components/Lines";
import { Path } from "#components/Place";
import { foreign } from "#components/Prose";
import { Day } from "#components/Show";
import type { Wording } from "#components/Words";
import type { ArticleEntry, ArticleView, Section } from "#domain/Content";
import type { DownloadEntry } from "#domain/Downloads";
import type { CategoryId } from "#domain/Ids";
import { addressIn, type CustomerVisit } from "#domain/Site";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { addresses, queries } from "../../Client.ts";
import * as Navigation from "../../Navigation.ts";
import { CustomerRoute } from "../../routes.ts";

export class ReadSections extends UiHttpApi.QueryService<ReadSections>()("customer/ReadSections", {
  ...queries,
  group: "content",
  endpoint: "sections",
}) {}

/** What the pages of the help know of whoever reads them. */
interface Reads {
  readonly texts: CustomerTexts;
  readonly visit: CustomerVisit;
  readonly words: Wording;
}

type Step = (typeof ArticleView.Type)["path"][number];

/** Where a page of the help stands: below the menu, if there is one, and within the categories around it. */
export const SectionPath = <M>(
  h: Html.H<M>,
  { texts, visit: { session, site }, words }: Reads,
  route: CustomerRoute,
  path: ReadonlyArray<Step>,
) =>
  Path(h, words, [
    ...(session === null
      ? [{ label: texts.titles.Help, href: CustomerRoute.Help.href() }]
      : Navigation.above(words, texts, Navigation.placesFor(session, site, route), route)),
    ...Array.map(path, ({ id, name }) => ({
      label: name.text,
      href: CustomerRoute.HelpCategory.href({ params: { id } }),
      lang: foreign(words, name),
    })),
  ]);

/** A category and those within it, the outer ones first, each with the names that lead to it from there. */
export const allWithin = (
  section: Section,
  around: ReadonlyArray<Section> = [],
): Array.NonEmptyReadonlyArray<{ readonly section: Section; readonly around: ReadonlyArray<Section> }> => [
  { section, around },
  ...Array.flatMap(section.sections, (each) => allWithin(each, [...around, section])),
];

export const articlesOf = (section: Section): ReadonlyArray<ArticleEntry> =>
  Array.flatMap(allWithin(section), ({ section: { articles } }) => articles);
export const filesOf = (section: Section): ReadonlyArray<DownloadEntry> =>
  Array.flatMap(allWithin(section), ({ section: { downloads } }) => downloads);

/** How much there is to read and to have in a category. */
export const amountIn = (section: Section): number => articlesOf(section).length + filesOf(section).length;

export const ArticleLink = <M>(h: Html.H<M>, words: Wording, { id, title }: Pick<ArticleEntry, "id" | "title">) =>
  h.a.attrs({ href: CustomerRoute.Article.href({ params: { id } }), lang: foreign(words, title) }).children(title.text);

/** On which day something was changed. Nobody needs the minute of it here. */
export const Changed = <M>(h: Html.H<M>, words: Wording, at: DateTime.Utc) => Day(h, words, words.format.dayOf(at));

export const FileLink = <M>(h: Html.H<M>, { visit, words }: Reads, { id, title }: DownloadEntry) =>
  h.a
    .attrs({
      href: addressIn(visit.site, addresses.content.download({ params: { id } })),
      rel: "external",
      lang: foreign(words, title),
    })
    .children(title.text);

/** What comes when one follows the link to a file. */
export const sizeOf = ({ texts, words }: Reads, { file }: DownloadEntry): string =>
  file === null ? texts.content.help.elsewhere : words.format.fileSize(file.size);

/** The outermost categories, with how much is in each. */
export const Topics = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  sections: ReadonlyArray<Section>,
  current?: CategoryId,
) =>
  Lines(
    h,
    texts.content.help.topics,
    Array.map(sections, (section) => ({
      key: section.id,
      name: section.name.text,
      lang: foreign(words, section.name),
      href: CustomerRoute.HelpCategory.href({ params: { id: section.id } }),
      isCurrent: section.id === current,
      end: h.span.class("faint small").children(words.format.number(amountIn(section))),
    })),
  );

/** The name of a category below the one whose page it stands on. */
export const nameWithin = (around: ReadonlyArray<Section>, section: Section): string =>
  Array.join(
    Array.map([...Array.drop(around, 1), section], ({ name }) => name.text),
    " / ",
  );
