/** The help: something to look for, and everything that there is. */
import { Button } from "@nmnmcc/material/Button";
import { TextField } from "@nmnmcc/material/TextField";
import { Array, Option, Schema, String } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";
import type { HelpFilter } from "#domain/Content";
import type { Tag } from "#domain/Text";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { ArticleEntries, DownloadEntries, ReadSections, SectionLink, TagLink, Tree } from "./Sections.ts";

export class FindArticles extends UiHttpApi.QueryService<FindArticles>()("customer/FindArticles", {
  ...queries,
  group: "content",
  endpoint: "search",
}) {}
class ListTags extends UiHttpApi.QueryService<ListTags>()("customer/ListTags", {
  ...queries,
  group: "content",
  endpoint: "tags",
}) {}

class ReadMost extends UiHttpApi.QueryService<ReadMost>()("customer/ReadMost", {
  ...queries,
  group: "content",
  endpoint: "mostRead",
}) {}

/** What the address asks for. Words of their own go before a tag. */
const wantedOf = ({
  search = "",
  tag,
}: {
  readonly search?: string | undefined;
  readonly tag?: Tag;
}): HelpFilter | undefined =>
  String.trim(search) !== "" ? { search: String.trim(search) } : tag === undefined ? undefined : { tag };

export const Help = Html.component({
  name: "Help",
  props: Schema.Struct({ route: CustomerRoute.subset(["Help"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts, visit: Visit },
  queries: {
    sections: { query: ReadSections, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
    found: {
      query: FindArticles,
      args: ({ props: { route }, reads: { words } }) => {
        const wanted = wantedOf(route.search);
        return wanted === undefined ? undefined : { query: { ...wanted, language: words.language } };
      },
    },
    tags: { query: ListTags, args: () => ({}) },
    mostRead: {
      query: ReadMost,
      args: ({ props: { route }, reads: { words } }) =>
        wantedOf(route.search) === undefined ? { query: { language: words.language } } : undefined,
    },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const { common } = words.messages;
      const { help: own } = texts.content;
      const wanted = wantedOf(h.props.route.search);
      const tags = Option.getOrElse(AsyncResult.value(h.queries.tags), Array.empty);
      const mostRead = Option.getOrElse(AsyncResult.value(h.queries.mostRead), Array.empty);

      return Page(h, {
        props: { title: texts.titles.Help, isPrivate: wanted?.search !== undefined },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            h.form
              .class("filter filter-wide")
              .attrs({ method: "get", action: CustomerRoute.Help.href(), role: "search" })
              .children(
                TextField(h, {
                  key: "search",
                  name: "search",
                  type: "search",
                  label: own.search,
                  value: wanted?.search ?? "",
                  style: "outlined",
                  maxLength: 100,
                  counter: false,
                  leading: "search",
                }),
                Button(h, { label: common.search, type: "submit" }),
              ),
            wanted === undefined &&
              Array.isReadonlyArrayNonEmpty(mostRead) &&
              h.section
                .class("stack")
                .children(h.h2(own.mostRead), h.ul.class("tree").children(...ArticleEntries(h, words, mostRead))),
            wanted === undefined
              ? Loaded(h, words, h.queries.sections, (sections) =>
                  Array.isReadonlyArrayEmpty(sections)
                    ? h.p.class("empty").children(own.empty)
                    : h.div.class("tiles tiles-l").children(
                        ...Array.map(sections, (section) =>
                          h.section
                            .key(section.id)
                            .class("card stack")
                            .children(h.h2(SectionLink(h, words, section)), Tree(h, h.reads, section)),
                        ),
                      ),
                )
              : h.section.class("stack").children(
                  h.h2(wanted.tag === undefined ? own.found(wanted.search ?? "") : own.tagged(wanted.tag)),
                  Loaded(h, words, h.queries.found, ({ articles, downloads }) =>
                    h.div
                      .class("stack")
                      .children(
                        Array.isReadonlyArrayEmpty(articles) &&
                          Array.isReadonlyArrayEmpty(downloads) &&
                          h.p(own.nothing),
                        h.ul.class("tree").children(...ArticleEntries(h, words, articles)),
                        Array.isReadonlyArrayNonEmpty(downloads) &&
                          h.section
                            .class("stack")
                            .children(
                              h.h3(own.files),
                              h.ul.class("tree").children(...DownloadEntries(h, h.reads, downloads)),
                            ),
                      ),
                  ),
                  h.p(h.a.attr("href", CustomerRoute.Help.href()).children(own.all)),
                ),
            Array.isReadonlyArrayNonEmpty(tags) &&
              h.section
                .class("stack")
                .children(
                  h.h2(own.tags),
                  h.ul
                    .class("row choices")
                    .children(
                      ...Array.map(tags, ({ articles, tag }) =>
                        h.li
                          .key(tag)
                          .children(
                            TagLink(h, tag),
                            h.span.class("faint small").children(` ${words.format.number(articles)}`),
                          ),
                      ),
                    ),
                ),
            h.p
              .class("row")
              .children(own.ask, h.a.attr("href", CustomerRoute.NewTicket.href()).children(texts.titles.NewTicket)),
          ),
      });
    },
  })
  .pipe(Component.provide([ReadSections.layer, FindArticles.layer, ListTags.layer, ReadMost.layer]));
