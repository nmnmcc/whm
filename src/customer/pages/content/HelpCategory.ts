/** One section of the help. */
import { Schema } from "effect";
import { Component, UiHttpApi } from "effect/ui";
import { Html } from "effect/ui/html";

import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Words } from "#components/Words";

import { queries } from "../../Client.ts";
import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { Visit } from "../../Visit.ts";
import { SectionPath, Tree } from "./Sections.ts";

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
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      return LoadedPage(h, words, h.queries.found, ({ path, section }) =>
        Page(h, {
          props: { title: section.name.text },
          view: (page) =>
            h.section
              .class("stack")
              .children(
                SectionPath(h, words, texts, path),
                page.title(h.h1.attr("lang", foreign(words, section.name))),
                Tree(h, h.reads, section),
              ),
        }),
      );
    },
  })
  .pipe(Component.provide(ReadSection.layer));
