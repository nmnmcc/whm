/** The help as a tree, and the ways through it. */
import { Array, Option } from "effect";
import { UiHttpApi, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { foreign } from "#components/Prose";
import type { Wording } from "#components/Words";
import type { ArticleEntry, ArticleView, Section } from "#domain/Content";
import type { CategoryId } from "#domain/Ids";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";

export class ReadSections extends UiHttpApi.QueryService<ReadSections>()("customer/ReadSections", {
  ...queries,
  group: "content",
  endpoint: "sections",
}) {}

type Step = (typeof ArticleView.Type)["path"][number];

export interface Place {
  readonly section: Section;
  /** The sections that lead to it, the outermost first. */
  readonly path: ReadonlyArray<Step>;
}

export const findSection = (sections: ReadonlyArray<Section>, id: CategoryId): Option.Option<Place> =>
  Array.findFirst(sections, (section) =>
    section.id === id
      ? Option.some({ section, path: [] })
      : Option.map(findSection(section.sections, id), (found) => ({ ...found, path: [section, ...found.path] })),
  );

/** Where the reader is, as links to whatever is around it. */
export const Path = <M>(h: Html.H<M>, words: Wording, { content, titles }: CustomerTexts, path: ReadonlyArray<Step>) =>
  h.nav
    .attr("aria-label", content.help.path)
    .children(
      h.ol
        .class("path")
        .children(
          h.li.key("help").children(h.a.attr("href", CustomerRoute.Help.href()).children(titles.Help)),
          ...Array.map(path, (step) => h.li.key(step.id).children(SectionLink(h, words, step))),
        ),
    );

export const ArticleLink = <M>(h: Html.H<M>, words: Wording, { id, title }: ArticleEntry) =>
  h.a.attrs({ href: CustomerRoute.Article.href({ params: { id } }), lang: foreign(words, title) }).children(title.text);

export const SectionLink = <M>(h: Html.H<M>, words: Wording, { id, name }: Step) =>
  h.a
    .attrs({ href: CustomerRoute.HelpCategory.href({ params: { id } }), lang: foreign(words, name) })
    .children(name.text);

/** What is in a section: its articles, and then the sections within it with all that is in them. */
export const Tree = <M>(h: Html.H<M>, words: Wording, { articles, sections }: Section): View.Content<M> =>
  h.ul
    .class("tree")
    .children(
      ...Array.map(articles, (article) => h.li.key(article.id).children(ArticleLink(h, words, article))),
      ...Array.map(sections, (section) =>
        h.li.key(section.id).children(h.strong(SectionLink(h, words, section)), Tree(h, words, section)),
      ),
    );
