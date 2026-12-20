/** The help: something to look for, and everything that there is. */
import { Array, Schema, String } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { Loaded } from "#components/Loaded";
import { Page } from "#components/Page";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { ArticleLink, ReadSections, SectionLink, Tree } from "./Sections.ts";

export class FindArticles extends UiHttpApi.QueryService<FindArticles>()("customer/FindArticles", {
  ...queries,
  group: "content",
  endpoint: "search",
}) {}

const wantedOf = (search: string | undefined): string => String.trim(search ?? "");

export const Help = Html.component({
  name: "Help",
  props: Schema.Struct({ route: CustomerRoute.subset(["Help"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    sections: { query: ReadSections, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
    found: {
      query: FindArticles,
      args: ({ props: { route }, reads: { words } }) => {
        const search = wantedOf(route.search.search);
        return search === "" ? undefined : { query: { search, language: words.language } };
      },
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
      const wanted = wantedOf(h.props.route.search.search);

      return Page(h, {
        props: { title: texts.titles.Help, isPrivate: wanted !== "" },
        view: (page) =>
          h.section.class("stack-l stack").children(
            page.title(h.h1),
            h.form
              .class("filter")
              .attrs({ method: "get", action: CustomerRoute.Help.href(), role: "search" })
              .children(
                h.label
                  .class("field")
                  .children(
                    h.span(own.search),
                    h.input.attrs({ type: "search", name: "search", value: wanted, maxlength: "100" }),
                  ),
                h.button.class("button button-primary").attr("type", "submit").children(common.search),
              ),
            wanted === ""
              ? Loaded(h, words, h.queries.sections, (sections) =>
                  Array.isReadonlyArrayEmpty(sections)
                    ? h.p.class("empty").children(own.empty)
                    : h.div.class("tiles tiles-l").children(
                        ...Array.map(sections, (section) =>
                          h.section
                            .key(section.id)
                            .class("card stack")
                            .children(h.h2(SectionLink(h, words, section)), Tree(h, words, section)),
                        ),
                      ),
                )
              : h.section.class("stack").children(
                  h.h2(own.found(wanted)),
                  Loaded(h, words, h.queries.found, (articles) =>
                    Array.isReadonlyArrayEmpty(articles)
                      ? h.p(own.nothing)
                      : h.ul
                          .class("tree")
                          .children(
                            ...Array.map(articles, (article) =>
                              h.li.key(article.id).children(ArticleLink(h, words, article)),
                            ),
                          ),
                  ),
                  h.p(h.a.attr("href", CustomerRoute.Help.href()).children(own.all)),
                ),
            h.p
              .class("row")
              .children(own.ask, h.a.attr("href", CustomerRoute.NewTicket.href()).children(texts.titles.NewTicket)),
          ),
      });
    },
  })
  .pipe(Component.provide([ReadSections.layer, FindArticles.layer]));
