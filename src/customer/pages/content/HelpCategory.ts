/** A category of the help with all that is in it, beside the other ones. */
import { Array, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Find } from "#components/Find";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Head, Part } from "#components/Record";
import { Rows } from "#components/Table";
import { Unfold } from "#components/Unfold";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import {
  allWithin,
  ArticleLink,
  Changed,
  articlesOf,
  FileLink,
  filesOf,
  nameWithin,
  ReadSections,
  SectionPath,
  sizeOf,
  Topics,
} from "./Sections.ts";

class ReadSection extends UiHttpApi.QueryService<ReadSection>()("customer/ReadSection", {
  ...queries,
  group: "content",
  endpoint: "section",
}) {}

export const HelpCategory = Html.component({
  name: "HelpCategory",
  props: Schema.Struct({ route: CustomerRoute.subset(["HelpCategory"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    found: {
      query: ReadSection,
      args: ({ props: { route }, reads: { words } }) => ({ params: route.params, query: { language: words.language } }),
    },
    sections: { query: ReadSections, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { format } = words;
      const { help: own } = texts.content;
      const sections = Option.getOrElse(AsyncResult.value(h.queries.sections), Array.empty);

      return LoadedPage(h, words, h.queries.found, ({ path, section }) => {
        const outermost = Option.getOrElse(Array.head(path), () => section);
        const topics = Topics(h, h.reads, sections, outermost.id);
        const files = filesOf(section);
        return Page(h, {
          props: { title: section.name.text },
          view: (page) =>
            h.section.class("stack stack-l").children(
              SectionPath(h, h.reads, h.props.route, path),
              Head(h, {
                title: page.title(h.h1.attr("lang", foreign(words, section.name))),
                about: own.sum(format.count(articlesOf(section).length), format.count(files.length)),
              }),
              h.div.class("topics").children(
                h.nav.class("pane-list only-wide").attr("aria-label", own.topics).children(h.div(topics)),
                h.div.class("stack stack-l").children(
                  h.div.class("only-narrow").children(Unfold(h, own.topics, topics)),
                  Find(h, words, { address: CustomerRoute.Help.href(), label: own.search, sought: "" }),
                  Array.isReadonlyArrayEmpty([...articlesOf(section), ...files]) &&
                    h.p.class("empty").children(own.empty),
                  ...Array.flatMap(allWithin(section), ({ around, section: { articles, ...each } }) =>
                    Array.isReadonlyArrayNonEmpty(articles)
                      ? [
                          Part(
                            h,
                            {
                              title: Array.isReadonlyArrayEmpty(around)
                                ? own.kind.articles
                                : nameWithin(around, { articles, ...each }),
                            },
                            Rows(h, words, {
                              rows: articles,
                              key: ({ id }) => id,
                              columns: [
                                { name: own.kind.article, cell: (article) => ArticleLink(h, words, article) },
                                { name: own.changed, cell: ({ updatedAt }) => Changed(h, words, updatedAt) },
                                { name: own.views, isNumber: true, cell: ({ views }) => format.number(views) },
                              ],
                            }),
                          ),
                        ]
                      : [],
                  ),
                  Array.isReadonlyArrayNonEmpty(files) &&
                    Part(
                      h,
                      { title: own.kind.files },
                      Rows(h, words, {
                        rows: files,
                        key: ({ id }) => id,
                        columns: [
                          {
                            name: own.kind.file,
                            cell: (file) =>
                              h.div.children(
                                FileLink(h, h.reads, file),
                                file.body.text !== "" &&
                                  h.p
                                    .class("written faint small")
                                    .attr("lang", foreign(words, file.body))
                                    .children(file.body.text),
                              ),
                          },
                          { name: own.changed, cell: ({ updatedAt }) => Changed(h, words, updatedAt) },
                          { name: own.size, isNumber: true, cell: (file) => sizeOf(h.reads, file) },
                        ],
                      }),
                    ),
                ),
              ),
            ),
        });
      });
    },
  })
  .pipe(Component.provide([ReadSection.layer, ReadSections.layer]));
