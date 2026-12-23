/** The help as a tree, and the ways through it. */
import { Array } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Path } from "#components/Place";
import { foreign } from "#components/Prose";
import type { Wording } from "#components/Words";
import type { ArticleEntry, ArticleView, Section } from "#domain/Content";
import type { DownloadEntry } from "#domain/Downloads";
import { addressIn, type CustomerVisit } from "#domain/Site";
import type { Tag } from "#domain/Text";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { addresses, queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";

export class ReadSections extends UiHttpApi.QueryService<ReadSections>()("customer/ReadSections", {
  ...queries,
  group: "content",
  endpoint: "sections",
}) {}

type Step = (typeof ArticleView.Type)["path"][number];

/** Where the reader is, as links to whatever is around it. */
export const SectionPath = <M>(h: Html.H<M>, words: Wording, { titles }: CustomerTexts, path: ReadonlyArray<Step>) =>
  Path(h, words, [
    { label: titles.Help, href: CustomerRoute.Help.href() },
    ...Array.map(path, ({ id, name }) => ({
      label: name.text,
      href: CustomerRoute.HelpCategory.href({ params: { id } }),
      lang: foreign(words, name),
    })),
  ]);

export const ArticleLink = <M>(h: Html.H<M>, words: Wording, { id, title }: ArticleEntry) =>
  h.a.attrs({ href: CustomerRoute.Article.href({ params: { id } }), lang: foreign(words, title) }).children(title.text);

/** A tag, which leads to the articles that have it. */
export const TagLink = <M>(h: Html.H<M>, tag: Tag) =>
  h.a.attr("href", CustomerRoute.Help.href({ search: { tag } })).children(tag);

export const SectionLink = <M>(h: Html.H<M>, words: Wording, { id, name }: Step) =>
  h.a
    .attrs({ href: CustomerRoute.HelpCategory.href({ params: { id } }), lang: foreign(words, name) })
    .children(name.text);

/** What the pages of the help know of whoever reads them. */
interface Reads {
  readonly texts: CustomerTexts;
  readonly visit: CustomerVisit;
  readonly words: Wording;
}

export const ArticleEntries = <M>(h: Html.H<M>, words: Wording, articles: ReadonlyArray<ArticleEntry>) =>
  Array.map(articles, (article) => h.li.key(article.id).children(ArticleLink(h, words, article)));

/** A file, what it is for, and what comes when one follows the link. */
export const DownloadEntries = <M>(
  h: Html.H<M>,
  { texts, visit, words }: Reads,
  downloads: ReadonlyArray<DownloadEntry>,
) =>
  Array.map(downloads, ({ body, file, id, title }) =>
    h.li.key(id).children(
      h.a
        .attrs({
          href: addressIn(visit.site, addresses.content.download({ params: { id } })),
          rel: "external",
          lang: foreign(words, title),
        })
        .children(title.text),
      h.span
        .class("faint small")
        .children(
          ` · ${file === null ? texts.content.help.elsewhere : `${file.name}, ${words.format.fileSize(file.size)}`}`,
        ),
      body.text !== "" && h.p.class("written").attr("lang", foreign(words, body)).children(body.text),
    ),
  );

/** What is in a section: its articles and files, and then the sections within it with all that is in them. */
export const Tree = <M>(h: Html.H<M>, reads: Reads, { articles, downloads, sections }: Section): View.Content<M> =>
  h.ul
    .class("tree")
    .children(
      ...ArticleEntries(h, reads.words, articles),
      ...DownloadEntries(h, reads, downloads),
      ...Array.map(sections, (section) =>
        h.li.key(section.id).children(h.strong(SectionLink(h, reads.words, section)), Tree(h, reads, section)),
      ),
    );
