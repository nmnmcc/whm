/** One section of the help. */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Failure } from "#components/Failure";
import { LoadedPage } from "#components/Loaded";
import { Page } from "#components/Page";
import { foreign } from "#components/Prose";
import { Words } from "#components/Words";
import type { Section } from "#domain/Content";
import { NotFound } from "#domain/Errors";
import type { CategoryId } from "#domain/Ids";

import { CustomerRoute } from "../../routes.ts";
import { Texts } from "../../Texts.ts";
import { findSection, Path, type Place, ReadSections, Tree } from "./Sections.ts";

const placeOf =
  (id: CategoryId) =>
  (sections: ReadonlyArray<Section>): AsyncResult.AsyncResult<Place, Failure> =>
    Option.match(findSection(sections, id), {
      onNone: () => AsyncResult.fail(new NotFound()),
      onSome: (place) => AsyncResult.success(place),
    });

export const HelpCategory = Html.component({
  name: "HelpCategory",
  props: Schema.Struct({ route: CustomerRoute.subset(["HelpCategory"]) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { words: Words, texts: Texts },
  queries: {
    sections: { query: ReadSections, args: ({ reads: { words } }) => ({ query: { language: words.language } }) },
  },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { texts, words } = h.reads;
      const found = AsyncResult.flatMap(h.queries.sections, placeOf(h.props.route.params.id));
      return LoadedPage(h, words, found, ({ path, section }) =>
        Page(h, {
          props: { title: section.name.text },
          view: (page) =>
            h.section
              .class("stack")
              .children(
                Path(h, words, texts, path),
                page.title(h.h1.attr("lang", foreign(words, section.name))),
                Tree(h, words, section),
              ),
        }),
      );
    },
  })
  .pipe(Component.provide(ReadSections.layer));
